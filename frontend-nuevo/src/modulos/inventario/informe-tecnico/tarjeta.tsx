import { useState } from 'react'
import { FileText, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import type { DocumentoAbierto } from '@/compartido/visor-documento'
import { api } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import type { InformeDelActa } from '@/modulos/inventario/actas/modelo'
import { PanelDeInforme } from './formulario'
import { accionesDelInforme, apiInforme, apiSinInforme } from './modelo'
import { useSeguirSinInforme } from './seguir-sin'

const AMBAR = 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
const VERDE = 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
const ROJO = 'bg-destructive/10 text-destructive'
const GRIS = 'bg-muted text-muted-foreground'

/** Cómo está el informe: su etiqueta y qué significa para el acta */
function situacion(
  { informe, falta, esUsuario }: InformeDelActa,
  actaFirmada: boolean,
  gestiona: boolean,
) {
  if (!informe) {
    return falta
      ? {
          etiqueta: 'Por hacer',
          tono: AMBAR,
          texto: actaFirmada
            ? 'El acta ya se firmó, pero el informe aún falta.'
            : 'La persona no puede firmar el acta hasta que TI haga el informe.',
        }
      : { etiqueta: 'Sin informe', tono: GRIS, texto: 'TI decidió seguir sin él.' }
  }
  switch (informe.validacion) {
    case 'PENDIENTE':
      return {
        etiqueta: 'Por firmar',
        tono: AMBAR,
        texto: actaFirmada
          ? 'La persona aún no firma el informe.'
          : 'La persona lo lee y lo firma; después firma el acta.',
      }
    case 'RECHAZADO':
      return {
        etiqueta: 'No está de acuerdo',
        tono: ROJO,
        texto: `${informe.motivoRechazo ? `“${informe.motivoRechazo}” ` : ''}${gestiona ? 'Corrígelo y le llega de nuevo para firmar.' : 'TI lo corregirá y lo enviará de nuevo para firmar.'}`,
      }
    case 'VALIDADO':
      return {
        etiqueta: 'Firmado',
        tono: VERDE,
        texto: esUsuario ? 'Ya firmaste el informe.' : 'La persona ya firmó el informe.',
      }
    default:
      return {
        etiqueta: 'PDF subido',
        tono: VERDE,
        texto: 'Un PDF subido no necesita la firma de la persona.',
      }
  }
}

/** El informe técnico dentro del acta de una devolución por avería: en qué va y todo lo que TI hace con él */
export function TarjetaDelInforme({
  actaId,
  estadoDelActa,
  asignacionId,
  etiqueta,
  informe: v,
  alVerDocumento,
}: {
  actaId: number
  estadoDelActa: string
  asignacionId: number
  etiqueta: string
  informe: InformeDelActa
  alVerDocumento: (d: DocumentoAbierto) => void
}) {
  const { puede } = useSesion()
  const [abierto, setAbierto] = useState(false)
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardar('actas', 'equipos', 'asignaciones')
  const sin = useSeguirSinInforme(asignacionId, etiqueta)
  const gestiona = puede('inventario.asignaciones.devolver') && puede('inventario.asignaciones.ver')
  const permite = accionesDelInforme(estadoDelActa, v)
  const firmada = estadoDelActa === 'APROBADO' || estadoDelActa === 'EN_REVISION'
  const { etiqueta: estado, tono, texto } = situacion(v, firmada, gestiona)
  const ocupado = guardando || sin.guardando

  const quitar = async () => {
    const si = await confirmar({
      titulo: 'Quitar el informe técnico',
      mensaje:
        'Se borra el informe y, si la persona ya lo firmó, también su firma. No se puede deshacer.',
      textoConfirmar: 'Quitar informe',
      peligroso: true,
    })
    if (si) await guardar(() => api.delete(apiInforme(asignacionId)), 'Informe técnico quitado.')
  }

  return (
    <section aria-label="Informe técnico" className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Informe técnico</h3>
        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', tono)}>
          {estado}
        </span>
        {v.informe && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {[fecha(v.informe.fecha), v.informe.encargado].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
      {estadoDelActa !== 'ANULADO' && <Pasos v={v} actaFirmada={firmada} />}
      <p className="text-sm text-pretty text-muted-foreground">{texto}</p>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {gestiona && permite.hacer && (
          <Button
            size="sm"
            variant={v.falta ? 'default' : 'outline'}
            onClick={() => setAbierto(true)}
          >
            <Pencil aria-hidden />
            Hacer el informe
          </Button>
        )}
        {gestiona && permite.corregir && v.informe?.validacion === 'RECHAZADO' && (
          <Button size="sm" onClick={() => setAbierto(true)}>
            <Pencil aria-hidden />
            Corregir y reenviar
          </Button>
        )}
        {v.informe && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              alVerDocumento({
                ruta: `/api/inventario/actas/${actaId}/informe-tecnico/pdf`,
                titulo: `Informe técnico de ${etiqueta}`,
              })
            }
          >
            <FileText aria-hidden />
            Ver informe
          </Button>
        )}
        {gestiona && permite.corregir && v.informe?.validacion !== 'RECHAZADO' && (
          <Button size="sm" variant="outline" onClick={() => setAbierto(true)}>
            <Pencil aria-hidden />
            {v.informe?.origen === 'SUBIDO' ? 'Reemplazar' : 'Corregir'}
          </Button>
        )}
        {gestiona && permite.seguirSin && (
          <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => void sin.seguirSin()}>
            Seguir sin informe
          </Button>
        )}
        {gestiona && permite.volverAEsperar && (
          <Button
            size="sm"
            variant="ghost"
            disabled={ocupado}
            onClick={() =>
              void guardar(
                () => api.delete(apiSinInforme(asignacionId)),
                'El acta vuelve a esperar el informe.',
              )
            }
          >
            <RotateCcw aria-hidden />
            Volver a esperarlo
          </Button>
        )}
        {gestiona && permite.quitar && (
          <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => void quitar()}>
            <Trash2 aria-hidden />
            Quitar
          </Button>
        )}
      </div>
      <PanelDeInforme
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        asignacionId={asignacionId}
        etiqueta={etiqueta}
      />
      {dialogo}
      {sin.dialogo}
    </section>
  )
}

/** Devuelto → informe → firma del informe → firma del acta: qué está hecho, qué toca y qué no aplica */
function Pasos({ v, actaFirmada }: { v: InformeDelActa; actaFirmada: boolean }) {
  const hecho = !!v.informe && v.informe.validacion !== 'RECHAZADO'
  const pasos: { titulo: string; hecho: boolean; omitido?: boolean }[] = [
    { titulo: 'Devuelto', hecho: true },
    { titulo: 'Informe de TI', hecho, omitido: v.sinInforme },
    {
      titulo: 'Firma del informe',
      hecho: v.informe?.validacion === 'VALIDADO',
      omitido: v.sinInforme || v.informe?.origen === 'SUBIDO',
    },
    { titulo: 'Firma del acta', hecho: actaFirmada },
  ]
  const toca = pasos.findIndex((p) => !p.hecho && !p.omitido)
  return (
    <ol className="grid grid-cols-4 gap-1.5">
      {pasos.map((p, i) => (
        <li
          key={p.titulo}
          aria-current={i === toca ? 'step' : undefined}
          className={cn(
            'border-t-[3px] pt-1 text-[11px] leading-tight text-muted-foreground',
            p.omitido ? 'border-border' : p.hecho ? 'border-emerald-500' : 'border-border',
            i === toca && 'border-primary font-medium text-foreground',
          )}
        >
          {p.titulo}
          {p.omitido && <span className="block">No aplica</span>}
          {p.hecho && !p.omitido && <span className="sr-only"> (hecho)</span>}
        </li>
      ))}
    </ol>
  )
}
