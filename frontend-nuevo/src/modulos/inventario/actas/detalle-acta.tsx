import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  Ellipsis,
  FileText,
  PenLine,
  RotateCcw,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useDeshacer } from '@/compartido/deshacer'
import { hoyLocal } from '@/compartido/formulario'
import { Campo } from '@/compartido/panel'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import {
  puntosDelChecklist,
  MOTIVOS_DEVOLUCION,
  TIPO_DE_ACTA,
} from '@/modulos/inventario/equipos/modelo'
import { TarjetaDelInforme } from '@/modulos/inventario/informe-tecnico/tarjeta'
import { CAUSAS, faltaElMonto } from './averia'
import { PagoPorAveria } from './campos-averia'
import { CorregirActa } from './corregir-acta'
import { FirmarActa } from './firmar-acta'
import {
  API_ACTAS,
  ESTADOS,
  accionesDeTi,
  consultaActa,
  equipoDelActa,
  personaDelActa,
  type DetalleActa,
  type InformeDelActa,
} from './modelo'

const ESTADOS_FISICOS: Record<string, string> = {
  BUENO: 'Bueno',
  REGULAR: 'Regular',
  DAÑADO: 'Dañado',
}

/** Una acción del acta: el servidor responde el acta actualizada */
type Hacer = (pedido: () => Promise<DetalleActa>, aviso: string) => Promise<boolean>

/** Lo que se pide con un motivo escrito antes de hacerlo */
type Pedido =
  | 'rechazar'
  | 'cerrar-sin-firma'
  | 'anular'
  | 'anular-venta'
  | 'pedir-firma'
  | 'no-aceptar-papel'
  | 'eliminar'
  | 'rechazar-informe'

const PEDIDOS: Record<
  Pedido,
  { titulo: string; descripcion: string; boton: string; peligroso?: boolean; minimo?: number }
> = {
  rechazar: {
    titulo: 'No es lo que recibí',
    descripcion: 'Cuéntale a TI qué no coincide. Te enviarán el acta corregida para firmar.',
    boton: 'Enviar a TI',
    minimo: 10,
  },
  'cerrar-sin-firma': {
    titulo: 'Cerrar sin firma',
    descripcion:
      'Nadie la va a firmar (se fue de la empresa o se generó por error). Se puede reabrir después.',
    boton: 'Cerrar sin firma',
  },
  anular: {
    titulo: 'Anular el acta firmada',
    descripcion: 'Tiene valor legal: no se borra, queda visible con su PDF y tu motivo.',
    boton: 'Anular',
    peligroso: true,
  },
  'anular-venta': {
    titulo: 'Anular la venta',
    descripcion: 'El equipo vuelve a estar disponible.',
    boton: 'Anular venta',
    peligroso: true,
  },
  'pedir-firma': {
    titulo: 'Pedir que firme de nuevo',
    descripcion: 'Por ejemplo, si la firma salió vacía. Le llega un aviso con tu motivo.',
    boton: 'Pedir firmar de nuevo',
  },
  'no-aceptar-papel': {
    titulo: 'No aceptar el acta en papel',
    descripcion: 'Vuelve a esperar la firma y la persona recibe tu motivo.',
    boton: 'Pedir firmar de nuevo',
  },
  eliminar: {
    titulo: 'Eliminar el acta',
    descripcion: 'Desaparece de la lista. Solo se eliminan las que aún no se firman.',
    boton: 'Eliminar',
    peligroso: true,
  },
  'rechazar-informe': {
    titulo: 'No estoy de acuerdo con el informe',
    descripcion: 'Cuéntale a TI qué no coincide. Te lo enviarán corregido.',
    boton: 'Enviar a TI',
    minimo: 10,
  },
}

/**
 * Un acta, al lado de la bandeja o de la ficha del equipo: en qué quedó, qué se entregó o devolvió, las firmas y las
 * fotos. Abajo, lo que le toca a quien la mira: la persona la firma; TI la recuerda, revisa o corrige.
 */
export function DetalleDeActa({
  id,
  conCierre = false,
  conGuia = false,
  alAbrirOtra,
}: {
  id: number
  /** El panel tiene su propio botón de cerrar arriba a la derecha */
  conCierre?: boolean
  /** Si le toca firmar, abre la firma con la guía para comprobar su equipo */
  conGuia?: boolean
  /** Abrir otra versión del acta (la anterior o la corregida) en el mismo panel */
  alAbrirOtra?: (id: number) => void
}) {
  const queryClient = useQueryClient()
  const detalle = useQuery({ ...consultaActa(id), refetchInterval: 30_000 })
  const a = detalle.data
  const informe = useQuery({
    queryKey: ['actas', 'informe', id],
    queryFn: () => api.get<InformeDelActa>(`${API_ACTAS}/${id}/informe-tecnico`),
    enabled: a?.tipo === 'DEVOLUCION',
    retry: false,
  })
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)

  const refrescarListas = () => {
    void queryClient.invalidateQueries({ queryKey: ['actas', 'bandeja'] })
    void queryClient.invalidateQueries({ queryKey: ['actas', 'conteos'] })
    void queryClient.invalidateQueries({ queryKey: ['equipos'] })
  }
  const hacer: Hacer = async (pedido, aviso) => {
    try {
      const nuevo = await pedido()
      queryClient.setQueryData(consultaActa(id).queryKey, nuevo)
      void queryClient.invalidateQueries({ queryKey: ['actas', 'informe', id] })
      refrescarListas()
      toast.success(aviso)
      return true
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
      return false
    }
  }

  if (detalle.isError) {
    const error = ErrorApi.desde(detalle.error)
    return (
      <div className="grid flex-1 place-items-center p-6 text-center" role="alert">
        <div className="flex flex-col items-center gap-2">
          <AlertCircle className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm text-pretty">
            {error.estado === 403
              ? 'No tienes permiso para ver esta acta.'
              : error.estado === 404
                ? 'Esta acta ya no existe.'
                : error.message}
          </p>
        </div>
      </div>
    )
  }
  if (!a) {
    return (
      <div className="flex flex-col gap-3 p-4" aria-label="Cargando acta">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Cabecera a={a} conCierre={conCierre} />
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        <Avisos
          a={a}
          informe={informe.data ?? null}
          alVerDocumento={setDocumento}
          alAbrirOtra={alAbrirOtra}
          alCambiarInforme={(nuevo) => {
            queryClient.setQueryData(['actas', 'informe', id], nuevo)
            refrescarListas()
          }}
        />
        <Contenido a={a} alVerDocumento={setDocumento} />
      </div>
      <Acciones
        a={a}
        informe={informe.data ?? null}
        conGuia={conGuia}
        hacer={hacer}
        alVerDocumento={setDocumento}
        alAbrirOtra={alAbrirOtra}
        alRefrescar={() => {
          void queryClient.invalidateQueries({ queryKey: consultaActa(id).queryKey })
          void queryClient.invalidateQueries({ queryKey: ['actas', 'informe', id] })
          refrescarListas()
        }}
      />
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
    </div>
  )
}

function Cabecera({ a, conCierre }: { a: DetalleActa; conCierre: boolean }) {
  const estado = ESTADOS[a.estado]
  const persona = personaDelActa(a)
  return (
    <header className={cn('border-b px-4 py-3', conCierre && 'pr-14')}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-mono text-sm font-semibold">{a.codigo}</h2>
        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', estado.tono)}>
          {a.firmadaEnPapel && a.estado === 'APROBADO' ? 'Firmada en papel' : estado.titulo}
        </span>
        {a.version > 1 && (
          <span className="text-xs text-muted-foreground tabular-nums">versión {a.version}</span>
        )}
      </div>
      <p className="mt-1 text-base font-semibold text-balance">
        {TIPO_DE_ACTA[a.tipo]}
        {persona ? ` · ${persona}` : ''}
      </p>
      <p className="text-sm text-muted-foreground">
        {[equipoDelActa(a), a.creadaEn && `Generada el ${fecha(a.creadaEn)}`]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </header>
  )
}

/** Lo que hay que saber antes que nada: por qué se rechazó o anuló, el informe técnico, las otras versiones */
function Avisos({
  a,
  informe,
  alVerDocumento,
  alAbrirOtra,
  alCambiarInforme,
}: {
  a: DetalleActa
  informe: InformeDelActa | null
  alVerDocumento: (d: DocumentoAbierto) => void
  alAbrirOtra?: (id: number) => void
  alCambiarInforme: (nuevo: InformeDelActa) => void
}) {
  const { puede } = useSesion()
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [firmandoInforme, setFirmandoInforme] = useState(false)
  const pendiente = a.estado === 'PENDIENTE'
  // TI también puede agregarlo con el acta ya firmada: igual lo firma
  const informePorValidar =
    a.estado !== 'ANULADO' &&
    a.esBeneficiario &&
    informe?.esUsuario &&
    informe.informe?.validacion === 'PENDIENTE'
  // A la persona, su informe cuando ya no le toca firmarlo; a TI, siempre
  const verInforme =
    puede('inventario.asignaciones.devolver') || (!!informe?.informe && !informePorValidar)
  const corregida = (a.posteriores ?? []).at(-1)

  return (
    <>
      {a.estado === 'RECHAZADO' && a.motivoRechazo && (
        <Aviso tono="rojo">
          {a.rechazadoPor ? `${a.rechazadoPor} la rechazó` : 'Rechazada'}
          {a.fechaRechazo ? ` el ${fecha(a.fechaRechazo)}` : ''}: “{a.motivoRechazo}”
        </Aviso>
      )}
      {a.estado === 'ANULADO' && (
        <Aviso tono="gris">
          Anulada{a.anuladoPor ? ` por ${a.anuladoPor}` : ''}
          {a.fechaAnulacion ? ` el ${fecha(a.fechaAnulacion)}` : ''}
          {a.motivoAnulacion ? `: “${a.motivoAnulacion}”` : '.'}
        </Aviso>
      )}
      {a.estado === 'EN_REVISION' && !a.esBeneficiario && (
        <Aviso tono="violeta">
          La persona subió el acta firmada en papel. Revisa que sea esta acta y que esté firmada.
        </Aviso>
      )}
      {a.estado === 'EN_REVISION' && a.esBeneficiario && (
        <Aviso tono="violeta">Subiste el acta firmada en papel: TI la está revisando.</Aviso>
      )}
      {corregida && (
        <Aviso tono="gris">
          Se corrigió y reenvió como{' '}
          <BotonEnlace onClick={() => alAbrirOtra?.(corregida.id)}>{corregida.codigo}</BotonEnlace>.
        </Aviso>
      )}
      {a.anterior && (
        <p className="text-xs text-muted-foreground">
          Corrige a{' '}
          <BotonEnlace onClick={() => alAbrirOtra?.(a.anterior!.id)}>
            {a.anterior.codigo}
          </BotonEnlace>
          .
        </p>
      )}

      {pendiente && a.esBeneficiario && informe?.falta && (
        <Aviso tono="ambar">
          TI aún está preparando el informe técnico del equipo: podrás firmar el acta cuando te lo
          envíe.
        </Aviso>
      )}
      {informePorValidar && (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
            {pendiente ? 'Primero firma el informe técnico' : 'Firma el informe técnico'}
          </p>
          <p className="text-sm text-pretty text-amber-900/80 dark:text-amber-200/80">
            TI revisó el equipo que devolviste. Léelo y fírmalo
            {pendiente ? '; luego podrás firmar el acta.' : '.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                alVerDocumento({
                  ruta: `${API_ACTAS}/${a.id}/informe-tecnico/pdf`,
                  titulo: 'Informe técnico',
                })
              }
            >
              <FileText aria-hidden />
              Ver informe
            </Button>
            <Button size="sm" onClick={() => setFirmandoInforme(true)}>
              <PenLine aria-hidden />
              Firmar informe
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPedido('rechazar-informe')}>
              No estoy de acuerdo…
            </Button>
          </div>
        </div>
      )}
      {informe && (informe.falta || informe.sinInforme || informe.informe) && verInforme && (
        <TarjetaDelInforme
          actaId={a.id}
          estadoDelActa={a.estado}
          asignacionId={a.asignacionId}
          etiqueta={a.snapshot?.equipo?.etiqueta ?? 'el equipo'}
          informe={informe}
          alVerDocumento={alVerDocumento}
        />
      )}

      {firmandoInforme && (
        <FirmarActa
          acta={a}
          modo="informe"
          alCerrar={() => setFirmandoInforme(false)}
          alFirmar={(nuevo, aviso) => {
            alCambiarInforme(nuevo as InformeDelActa)
            toast.success(aviso)
          }}
        />
      )}
      {pedido && (
        <PedirMotivo
          pedido={pedido}
          alCerrar={() => setPedido(null)}
          alEnviar={async (motivo) => {
            try {
              const nuevo = await api.post<InformeDelActa>(
                `${API_ACTAS}/${a.id}/informe-tecnico/rechazar`,
                { motivo },
              )
              alCambiarInforme(nuevo)
              toast.success('Informe rechazado. TI lo corregirá y te llegará de nuevo.')
              return true
            } catch (e) {
              toast.error(ErrorApi.desde(e).message)
              return false
            }
          }}
        />
      )}
    </>
  )
}

function Contenido({
  a,
  alVerDocumento,
}: {
  a: DetalleActa
  alVerDocumento: (d: DocumentoAbierto) => void
}) {
  const persona = personaDelActa(a)
  const checklist = puntosDelChecklist(a.checklist)
  const hechos = checklist.filter(({ clave }) => a.checklist?.[clave])
  const faltan = checklist.filter(({ clave }) => !a.checklist?.[clave])

  return (
    <>
      {a.tipo === 'ENTREGA' && checklist.length > 0 && (
        <Seccion titulo="Se entregó configurado con">
          {hechos.length > 0 ? (
            <ul className="grid gap-1 text-sm @sm:grid-cols-2">
              {hechos.map(({ clave, etiqueta }) => (
                <li key={clave} className="flex items-start gap-1.5">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden />
                  {etiqueta}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No se marcó ninguna configuración.</p>
          )}
          {faltan.length > 0 && (
            <p className="mt-2 text-xs text-pretty text-muted-foreground">
              Sin configurar: {faltan.map((punto) => punto.etiqueta).join(', ')}
            </p>
          )}
        </Seccion>
      )}
      {a.tipo === 'DEVOLUCION' && (
        <Seccion titulo="Cómo volvió">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Motivo</dt>
            <dd>
              {a.motivoDevolucion
                ? (MOTIVOS_DEVOLUCION[a.motivoDevolucion] ?? a.motivoDevolucion)
                : '—'}
            </dd>
            {a.causaAveria && (
              <>
                <dt className="text-muted-foreground">Causa</dt>
                <dd>{CAUSAS[a.causaAveria]}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Estado físico</dt>
            <dd>{a.estadoFisico ? (ESTADOS_FISICOS[a.estadoFisico] ?? a.estadoFisico) : '—'}</dd>
            <dt className="text-muted-foreground">Accesorios</dt>
            <dd>{(a.accesorios ?? []).filter(Boolean).join(', ') || 'Ninguno'}</dd>
          </dl>
          <PagoPorAveria acta={a} />
        </Seccion>
      )}
      {a.tipo === 'VENTA' && a.precioVenta !== null && (
        <Seccion titulo="Venta">
          <p className="text-sm tabular-nums">
            {a.monedaVenta === 'USD' ? 'US$' : 'S/'}{' '}
            {a.precioVenta.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
          </p>
        </Seccion>
      )}

      <Seccion titulo="Firmas">
        {a.firmas.length > 0 ? (
          <ul className="grid grid-cols-2 gap-2">
            {a.firmas.map((f) => (
              <li key={f.id} className="rounded-lg border p-2">
                {/* Fondo blanco siempre: la firma es tinta negra */}
                <div className="grid h-16 place-items-center rounded bg-white">
                  <img
                    src={urlApi(`${API_ACTAS}/${a.id}/firmas/${f.id}/imagen`)}
                    alt={`Firma de ${f.firmante ?? 'firmante'}`}
                    className="h-full w-full object-contain"
                  />
                </div>
                <p className="mt-1.5 truncate text-xs font-medium">{f.firmante ?? '—'}</p>
                {f.firmadoEn && (
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    {fechaHora(f.firmadoEn)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {a.firmadaEnPapel
              ? 'Firmada a mano: la firma está en el PDF escaneado.'
              : a.estado === 'PENDIENTE'
                ? `Falta la firma de ${a.esBeneficiario ? 'ti' : (persona ?? 'la persona')}.`
                : 'Sin firmas registradas.'}
          </p>
        )}
      </Seccion>

      {(a.observacionesAdmin || a.observacionesUsuario) && (
        <Seccion titulo="Observaciones">
          {a.observacionesAdmin && (
            <p className="text-sm text-pretty">
              <span className="text-muted-foreground">TI: </span>
              {a.observacionesAdmin}
            </p>
          )}
          {a.observacionesUsuario && (
            <p className="mt-1 text-sm text-pretty">
              <span className="text-muted-foreground">{persona ?? 'La persona'}: </span>
              {a.observacionesUsuario}
            </p>
          )}
        </Seccion>
      )}

      {a.evidencias.length > 0 && (
        <Seccion titulo="Fotos">
          <ul className="grid grid-cols-3 gap-2">
            {a.evidencias.map((foto) => {
              const ruta = `${API_ACTAS}/${a.id}/evidencias/${foto.id}/imagen`
              return (
                <li key={foto.id}>
                  <button
                    type="button"
                    className="block aspect-[4/3] w-full overflow-hidden rounded-md bg-muted outline-1 -outline-offset-1 outline-black/10"
                    onClick={() => alVerDocumento({ ruta, titulo: `Foto del acta ${a.codigo}` })}
                  >
                    <img
                      src={urlApi(ruta)}
                      alt={foto.notas ?? `Foto del acta ${a.codigo}`}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </button>
                </li>
              )
            })}
          </ul>
        </Seccion>
      )}

      <Seccion titulo="Seguimiento">
        <ol className="flex flex-col gap-1 border-l-2 pl-3 text-xs text-muted-foreground">
          {a.creadaEn && (
            <li>
              Generada el {fechaHora(a.creadaEn)}
              {a.creadaPor ? ` por ${a.creadaPor}` : ''}
            </li>
          )}
          {a.entregadoPor && <li>Entregó: {a.entregadoPor}</li>}
          {a.recibidoPor && <li>Recibió: {a.recibidoPor}</li>}
          {a.fechaAprobacion && (
            <li>
              {a.firmadaEnPapel ? 'Aprobada en papel' : 'Firmada'} el {fechaHora(a.fechaAprobacion)}
              {a.aprobadoPor ? ` · ${a.aprobadoPor}` : ''}
            </li>
          )}
        </ol>
      </Seccion>
    </>
  )
}

/** Abajo del panel: lo que le toca a quien mira (la persona firma; TI recuerda, revisa, corrige) */
function Acciones({
  a,
  informe,
  conGuia,
  hacer,
  alVerDocumento,
  alAbrirOtra,
  alRefrescar,
}: {
  a: DetalleActa
  informe: InformeDelActa | null
  conGuia: boolean
  hacer: Hacer
  alVerDocumento: (d: DocumentoAbierto) => void
  alAbrirOtra?: (id: number) => void
  alRefrescar: () => void
}) {
  const { puede } = useSesion()
  const deshacer = useDeshacer()
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [firmando, setFirmando] = useState(conGuia)
  const [enPapel, setEnPapel] = useState(false)
  const [corrigiendo, setCorrigiendo] = useState<'editar' | 'reenviar' | null>(null)
  const base = `${API_ACTAS}/${a.id}`
  const tipo = TIPO_DE_ACTA[a.tipo].toLowerCase()
  const persona = personaDelActa(a) ?? 'la persona'
  const gestiona = puede('inventario.actas.regenerar')
  const permite = accionesDeTi(a)

  const recordar = useMutation({
    mutationFn: () => api.post<{ via: 'USUARIO' | 'CORREO' }>(`${base}/recordar-firma`),
    onSuccess: (r) => {
      toast.success(
        r.via === 'USUARIO'
          ? `Le recordamos a ${persona} por correo y Teams. Mañana podrás volver a recordarle.`
          : `Le recordamos a ${persona} por correo. Mañana podrás volver a recordarle.`,
      )
      alRefrescar()
    },
    onError: (e) => toast.error(ErrorApi.desde(e).message),
  })

  const verPdf = puede('inventario.actas.descargar-pdf') && (
    <Button
      variant="outline"
      onClick={() => alVerDocumento({ ruta: `${base}/pdf`, titulo: `Acta de ${tipo} ${a.codigo}` })}
    >
      <FileText aria-hidden />
      Ver PDF
    </Button>
  )

  // Lo que va en "Más": solo lo que su estado permite y el permiso deja
  const mas: { texto: string; peligroso?: boolean; alElegir: () => void }[] = []
  // Para TI, subir el papel es lo menos común: va en "Más" (a la persona se le muestra a la vista)
  if (gestiona && permite.subirEnPapel && !a.esBeneficiario) {
    mas.push({ texto: 'Subir firmada en papel', alElegir: () => setEnPapel(true) })
  }
  if (gestiona && permite.editar) {
    mas.push({ texto: 'Editar el acta', alElegir: () => setCorrigiendo('editar') })
  }
  if (gestiona && permite.cerrarSinFirma) {
    mas.push({ texto: 'Cerrar sin firma…', alElegir: () => setPedido('cerrar-sin-firma') })
  }
  if (gestiona && permite.pedirFirmaDeNuevo) {
    mas.push({ texto: 'Pedir que firme de nuevo…', alElegir: () => setPedido('pedir-firma') })
  }
  if (puede('inventario.equipos.vender') && permite.anularVenta) {
    mas.push({
      texto: 'Anular la venta…',
      peligroso: true,
      alElegir: () => setPedido('anular-venta'),
    })
  }
  if (puede('inventario.actas.anular') && permite.anular) {
    mas.push({ texto: 'Anular acta…', peligroso: true, alElegir: () => setPedido('anular') })
  }
  if (puede('inventario.actas.eliminar') && permite.eliminar) {
    mas.push({ texto: 'Eliminar…', peligroso: true, alElegir: () => setPedido('eliminar') })
  }

  // La persona firma la suya (aunque también sea de TI)
  const leTocaFirmar = a.esBeneficiario && a.estado === 'PENDIENTE'
  const informeBloquea =
    !!informe?.falta ||
    (informe?.informe?.validacion !== undefined &&
      informe.informe.validacion !== null &&
      informe.informe.validacion !== 'VALIDADO')

  const sinMonto = a.estado === 'PENDIENTE' && faltaElMonto(a)

  let principal: React.ReactNode = null
  if (leTocaFirmar) {
    principal = (
      <>
        <Button
          className="flex-1"
          disabled={informeBloquea || sinMonto}
          onClick={() => setFirmando(true)}
        >
          <PenLine aria-hidden />
          Revisar y firmar
        </Button>
      </>
    )
  } else if (gestiona && sinMonto) {
    principal = (
      <Button className="flex-1" onClick={() => setCorrigiendo('editar')}>
        <PenLine aria-hidden />
        Poner el monto
      </Button>
    )
  } else if (gestiona && permite.recordar) {
    principal = (
      <Button
        className="flex-1"
        disabled={recordar.isPending || informeBloquea}
        onClick={() => recordar.mutate()}
      >
        <Bell aria-hidden />
        Recordar
      </Button>
    )
  } else if (gestiona && permite.revisarPapel) {
    principal = (
      <>
        <Button
          className="flex-1"
          onClick={() =>
            void hacer(
              () => api.post<DetalleActa>(`${base}/revision-papel`, { aceptar: true }),
              'Acta en papel aceptada: quedó firmada.',
            )
          }
        >
          <Check aria-hidden />
          Aprobar
        </Button>
        <Button variant="outline" onClick={() => setPedido('no-aceptar-papel')}>
          Pedir firmar de nuevo
        </Button>
      </>
    )
  } else if (gestiona && permite.corregirYReenviar) {
    principal = (
      <Button className="flex-1" onClick={() => setCorrigiendo('reenviar')}>
        <RotateCcw aria-hidden />
        Corregir y reenviar
      </Button>
    )
  } else if (gestiona && permite.reabrir) {
    principal = (
      <Button
        className="flex-1"
        onClick={() =>
          void hacer(
            () => api.post<DetalleActa>(`${base}/reabrir`),
            'Acta reabierta: vuelve a esperar la firma.',
          )
        }
      >
        <RotateCcw aria-hidden />
        Reabrir
      </Button>
    )
  }
  // Lo que la persona hace si no firma aquí: rechazarla o subirla firmada a mano (más discreto que firmar)
  const otrasDeLaPersona = leTocaFirmar && (
    <div className="flex flex-wrap gap-x-1">
      <Button variant="ghost" size="sm" onClick={() => setPedido('rechazar')}>
        No es lo que recibí…
      </Button>
      <Button
        variant={enPapel ? 'secondary' : 'ghost'}
        size="sm"
        aria-expanded={enPapel}
        onClick={() => setEnPapel((v) => !v)}
      >
        <Upload aria-hidden />
        Subir firmada en papel
      </Button>
    </div>
  )

  if (!principal && !verPdf && !mas.length) return null

  return (
    <footer className="flex flex-col gap-2 border-t p-3">
      {enPapel && (
        <SubirEnPapel
          actaId={a.id}
          alTerminar={(nuevo) => {
            setEnPapel(false)
            void hacer(
              () => Promise.resolve(nuevo),
              nuevo.estado === 'EN_REVISION'
                ? 'Acta subida: TI revisará que esté firmada.'
                : 'Acta firmada en papel registrada.',
            )
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {principal}
        {verPdf}
        {mas.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Más acciones del acta">
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {mas.map((m) => (
                <DropdownMenuItem
                  key={m.texto}
                  variant={m.peligroso ? 'destructive' : 'default'}
                  onSelect={m.alElegir}
                >
                  {m.texto}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {otrasDeLaPersona}
      {leTocaFirmar && informeBloquea && (
        <p className="text-xs text-muted-foreground">
          Podrás firmar cuando el informe técnico esté listo y firmado.
        </p>
      )}
      {leTocaFirmar && sinMonto && !informeBloquea && (
        <p className="text-xs text-muted-foreground">Podrás firmar cuando TI ponga el monto.</p>
      )}

      {firmando && leTocaFirmar && !informeBloquea && !sinMonto && (
        <FirmarActa
          acta={a}
          modo="acta"
          conGuia={conGuia}
          alNoCoincidir={() => {
            setFirmando(false)
            setPedido('rechazar')
          }}
          alCerrar={() => setFirmando(false)}
          alFirmar={(nuevo, aviso) =>
            void hacer(() => Promise.resolve(nuevo as DetalleActa), aviso)
          }
        />
      )}
      {corrigiendo && (
        <CorregirActa
          acta={a}
          modo={corrigiendo}
          informe={informe}
          alCerrar={() => setCorrigiendo(null)}
          alEditar={(nuevo) => void hacer(() => Promise.resolve(nuevo), 'Acta corregida.')}
          alReenviar={(nuevoId) => {
            alRefrescar()
            toast.success('Corregida y reenviada: la persona recibe la nueva versión para firmar.')
            alAbrirOtra?.(nuevoId)
          }}
        />
      )}
      {pedido && (
        <PedirMotivo
          pedido={pedido}
          alCerrar={() => setPedido(null)}
          alEnviar={async (motivo) => {
            if (pedido === 'eliminar') {
              try {
                await api.post(`${base}/eliminar`, { motivo })
                toast.success(`Acta ${a.codigo} eliminada.`, deshacer('actas', a.id))
                alRefrescar()
                return true
              } catch (e) {
                toast.error(ErrorApi.desde(e).message)
                return false
              }
            }
            const rutas: Record<
              Exclude<Pedido, 'eliminar' | 'rechazar-informe'>,
              [string, object, string]
            > = {
              rechazar: [
                `${base}/rechazar`,
                { motivo },
                'Le avisamos a TI. Te enviarán el acta corregida.',
              ],
              'cerrar-sin-firma': [
                `${base}/cerrar-sin-firma`,
                { motivo },
                'Acta cerrada sin firma. Se puede reabrir si hace falta.',
              ],
              anular: [`${base}/anular`, { motivo }, 'Acta anulada. Sigue visible con su PDF.'],
              'anular-venta': [
                `${base}/anular-venta`,
                { motivo },
                'Venta anulada. El equipo vuelve a estar disponible.',
              ],
              'pedir-firma': [
                `${base}/pedir-firma`,
                { motivo },
                `Le pedimos a ${persona} firmar de nuevo.`,
              ],
              'no-aceptar-papel': [
                `${base}/revision-papel`,
                { aceptar: false, motivo },
                `No se aceptó: ${persona} recibe tu motivo para firmar de nuevo.`,
              ],
            }
            if (pedido === 'rechazar-informe') return false
            const [ruta, cuerpo, aviso] = rutas[pedido]
            return hacer(() => api.post<DetalleActa>(ruta, cuerpo), aviso)
          }}
        />
      )}
    </footer>
  )
}

function PedirMotivo({
  pedido,
  alCerrar,
  alEnviar,
}: {
  pedido: Pedido
  alCerrar: () => void
  alEnviar: (motivo: string) => Promise<boolean>
}) {
  const p = PEDIDOS[pedido]
  const minimo = p.minimo ?? 5
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const enviar = async () => {
    const texto = motivo.trim()
    if (texto.length < minimo) {
      setError(texto ? `El motivo debe tener al menos ${minimo} caracteres.` : 'Escribe el motivo.')
      return
    }
    setEnviando(true)
    const ok = await alEnviar(texto)
    setEnviando(false)
    if (ok) alCerrar()
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && alCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{p.titulo}</DialogTitle>
          <DialogDescription>{p.descripcion}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="acta-motivo">Motivo</Label>
          <Textarea
            id="acta-motivo"
            rows={3}
            maxLength={1000}
            autoFocus
            value={motivo}
            aria-invalid={!!error || undefined}
            onChange={(e) => {
              setMotivo(e.target.value)
              setError(null)
            }}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Volver
          </Button>
          <Button
            variant={p.peligroso ? 'destructive' : 'default'}
            disabled={enviando}
            onClick={() => void enviar()}
          >
            {p.boton}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** El acta impresa y firmada a mano: su PDF escaneado y la fecha en que se firmó */
function SubirEnPapel({
  actaId,
  alTerminar,
}: {
  actaId: number
  alTerminar: (acta: DetalleActa) => void
}) {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [fechaFirma, setFechaFirma] = useState(hoyLocal())
  const [errores, setErrores] = useState<Record<string, string>>({})
  const subir = useMutation({
    mutationFn: () => {
      const datos = new FormData()
      if (archivo) datos.append('archivo', archivo)
      datos.append('fechaFirma', fechaFirma)
      return api.post<DetalleActa>(`${API_ACTAS}/${actaId}/firmada-en-papel`, datos)
    },
    onSuccess: alTerminar,
    onError: (error) => {
      const respuesta = ErrorApi.desde(error)
      setErrores(respuesta.errores)
      if (!Object.keys(respuesta.errores).length) toast.error(respuesta.message)
    },
  })

  return (
    <form
      className="flex flex-col gap-3 rounded-lg border p-3"
      onSubmit={(evento) => {
        evento.preventDefault()
        if (!archivo) {
          setErrores({ archivo: 'Elige el PDF escaneado.' })
          return
        }
        subir.mutate()
      }}
    >
      <Campo etiqueta="PDF escaneado" htmlFor="papel-archivo" error={errores.archivo}>
        <Input
          id="papel-archivo"
          type="file"
          accept="application/pdf"
          aria-invalid={!!errores.archivo || undefined}
          onChange={(evento) => {
            setArchivo(evento.target.files?.[0] ?? null)
            setErrores({})
          }}
        />
      </Campo>
      <Campo etiqueta="Fecha de la firma" htmlFor="papel-fecha" error={errores.fechaFirma}>
        <Input
          id="papel-fecha"
          type="date"
          max={hoyLocal()}
          value={fechaFirma}
          onChange={(evento) => setFechaFirma(evento.target.value)}
        />
      </Campo>
      {(errores.informe || errores.general) && (
        <p className="text-sm text-destructive">{errores.informe ?? errores.general}</p>
      )}
      <Button type="submit" disabled={subir.isPending}>
        {subir.isPending ? 'Subiendo…' : 'Registrar firmada en papel'}
      </Button>
    </form>
  )
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="@container">
      <h3 className="mb-2 text-xs font-medium text-muted-foreground">{titulo}</h3>
      {children}
    </section>
  )
}

function Aviso({
  tono,
  children,
}: {
  tono: 'rojo' | 'ambar' | 'violeta' | 'gris'
  children: React.ReactNode
}) {
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-lg px-3 py-2 text-sm text-pretty',
        tono === 'rojo' && 'bg-destructive/10 text-destructive',
        tono === 'ambar' && 'bg-amber-500/10 text-amber-900 dark:text-amber-200',
        tono === 'violeta' && 'bg-violet-500/10 text-violet-900 dark:text-violet-200',
        tono === 'gris' && 'bg-muted text-muted-foreground',
      )}
    >
      {tono !== 'gris' && <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />}
      <span>{children}</span>
    </p>
  )
}

function BotonEnlace({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="font-mono font-medium text-primary underline-offset-2 hover:underline"
    >
      {children}
    </button>
  )
}
