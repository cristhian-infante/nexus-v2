import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { api, ErrorApi } from '@/nucleo/api'
import { numeroLegible } from '@/paginas/inicio-modelo'
import {
  ETIQUETAS_CHECKLIST,
  MOTIVOS_DEVOLUCION,
  TIPO_DE_ACTA,
} from '@/modulos/inventario/equipos/modelo'
import { CAUSAS } from './averia'
import { PagoPorAveria } from './campos-averia'
import { ComprobarEquipo } from './comprobar-equipo'
import { LienzoFirma } from './lienzo-firma'
import {
  API_ACTAS,
  equipoParaLaPersona,
  type DetalleActa,
  type InformeDelActa,
  type SeccionTerminos,
} from './modelo'

/**
 * La persona firma su acta en dos pasos: primero revisa lo que recibe (o devuelve) y acepta los términos; luego dibuja
 * su firma. Con `informe`, firma el informe técnico de la devolución (un solo paso: la firma).
 */
export function FirmarActa({
  acta,
  modo,
  conGuia = false,
  alNoCoincidir,
  alCerrar,
  alFirmar,
}: {
  acta: DetalleActa
  modo: 'acta' | 'informe'
  /** Empieza con la guía para comprobar el equipo abierta */
  conGuia?: boolean
  /** No es lo que recibió: la rechaza con su motivo */
  alNoCoincidir?: () => void
  alCerrar: () => void
  /** Lo que respondió el servidor (el acta o el informe), para actualizar la pantalla */
  alFirmar: (respuesta: DetalleActa | InformeDelActa, aviso: string) => void
}) {
  const [paso, setPaso] = useState<1 | 2>(modo === 'informe' ? 2 : 1)
  const [acepta, setAcepta] = useState(false)
  const [observaciones, setObservaciones] = useState('')
  const [verTerminos, setVerTerminos] = useState(false)
  const [firma, setFirma] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const tipo = TIPO_DE_ACTA[acta.tipo].toLowerCase()
  const recibe = acta.tipo !== 'DEVOLUCION'
  const conEl = [
    ...(acta.snapshot?.equipo?.lineas ?? []).map((l) => `la línea ${numeroLegible(l.numero)}`),
    ...(acta.accesorios ?? []).filter(Boolean).map((x) => x.toLowerCase()),
  ]

  const terminos = useQuery({
    queryKey: ['actas', 'terminos', acta.id],
    queryFn: () => api.get<SeccionTerminos[]>(`${API_ACTAS}/${acta.id}/terminos`),
    enabled: modo === 'acta',
    staleTime: Infinity,
  })

  const siguiente = () => {
    if (!acepta) {
      setError('Marca que aceptas los términos para seguir.')
      return
    }
    setError(null)
    setPaso(2)
  }

  const firmar = async () => {
    if (!firma) {
      setError('Dibuja tu firma completa en el recuadro.')
      return
    }
    setEnviando(true)
    try {
      if (modo === 'informe') {
        const informe = await api.post<InformeDelActa>(
          `${API_ACTAS}/${acta.id}/informe-tecnico/validar`,
          { firma },
        )
        alFirmar(
          informe,
          acta.estado === 'PENDIENTE'
            ? 'Informe técnico firmado. Ya puedes firmar el acta.'
            : 'Informe técnico firmado.',
        )
      } else {
        const firmada = await api.post<DetalleActa>(`${API_ACTAS}/${acta.id}/aprobar`, {
          firma,
          observaciones: observaciones.trim() || null,
          aceptaTerminos: acepta,
        })
        alFirmar(firmada, `Acta ${acta.codigo} firmada. Te llega una copia por correo.`)
      }
      alCerrar()
    } catch (e) {
      const respuesta = ErrorApi.desde(e)
      setError(
        respuesta.errores.firma ??
          respuesta.errores.aceptaTerminos ??
          respuesta.errores.observaciones ??
          respuesta.message,
      )
    } finally {
      setEnviando(false)
    }
  }

  const marcados = Object.entries(acta.checklist ?? {})
    .filter(([, hecho]) => hecho)
    .map(([clave]) => ETIQUETAS_CHECKLIST[clave] ?? clave)

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && alCerrar()}>
      <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-baseline justify-between gap-3 pr-6">
            <DialogTitle>
              {modo === 'informe' ? 'Firmar el informe técnico' : `Firmar acta ${acta.codigo}`}
            </DialogTitle>
            {modo === 'acta' && (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                Paso {paso} de 2
              </span>
            )}
          </div>
          <DialogDescription>
            {modo === 'informe'
              ? 'Con tu firma confirmas que revisaste el informe de TI sobre el equipo que devolviste.'
              : paso === 1
                ? recibe
                  ? 'Comprueba que es el equipo que recibiste.'
                  : `Revisa el acta de ${tipo} antes de firmarla.`
                : 'Firma con el dedo o el mouse.'}
          </DialogDescription>
        </DialogHeader>

        {paso === 1 ? (
          <div className="flex flex-col gap-4">
            <section>
              {recibe ? (
                <ComprobarEquipo acta={acta} abierta={conGuia} />
              ) : (
                <>
                  <h3 className="mb-1 text-xs font-medium text-muted-foreground">Devuelves</h3>
                  <p className="text-sm font-medium">{equipoParaLaPersona(acta) ?? '—'}</p>
                </>
              )}
              {conEl.length > 0 && (
                <p className="text-sm text-muted-foreground">Con {conEl.join(', ')}</p>
              )}
              {acta.tipo === 'DEVOLUCION' && acta.motivoDevolucion && (
                <p className="text-sm text-muted-foreground">
                  Motivo: {MOTIVOS_DEVOLUCION[acta.motivoDevolucion] ?? acta.motivoDevolucion}
                  {acta.causaAveria && ` (${CAUSAS[acta.causaAveria].toLowerCase()})`}
                </p>
              )}
              <PagoPorAveria acta={acta} />
              {marcados.length > 0 && (
                <p className="mt-1 text-sm text-pretty text-muted-foreground">
                  Configurado con {marcados.slice(0, 4).join(', ')}
                  {marcados.length > 4 ? ` y ${marcados.length - 4} más` : ''}.
                </p>
              )}
            </section>

            <section>
              <button
                type="button"
                aria-expanded={verTerminos}
                onClick={() => setVerTerminos((v) => !v)}
                className="flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm font-medium hover:bg-muted/60"
              >
                Términos del acta
                <ChevronDown
                  className={
                    verTerminos
                      ? 'size-4 rotate-180 transition-transform'
                      : 'size-4 transition-transform'
                  }
                  aria-hidden
                />
              </button>
              {verTerminos && (
                <div className="mt-2 max-h-64 overflow-y-auto rounded-lg bg-muted/50 p-3 text-sm">
                  {terminos.isError ? (
                    <p className="text-destructive">{ErrorApi.desde(terminos.error).message}</p>
                  ) : !terminos.data ? (
                    <Skeleton className="h-24 w-full" />
                  ) : (
                    terminos.data.map((s) => (
                      <div key={s.titulo} className="mb-3 last:mb-0">
                        <p className="font-medium">{s.titulo}</p>
                        {s.parrafos.map((parrafo, i) => (
                          <p key={i} className="mt-1 text-pretty text-muted-foreground">
                            {parrafo}
                          </p>
                        ))}
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="firmar-observaciones">Observaciones (opcional)</Label>
              <Textarea
                id="firmar-observaciones"
                rows={2}
                maxLength={1000}
                placeholder="Algo que quieras dejar anotado en el acta"
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
              />
            </div>

            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={acepta}
                aria-invalid={(!!error && !acepta) || undefined}
                onChange={(e) => {
                  setAcepta(e.target.checked)
                  setError(null)
                }}
              />
              Leí y acepto los términos del acta
            </label>
          </div>
        ) : (
          <LienzoFirma
            invalido={!!error}
            alCambiar={(f) => {
              setFirma(f)
              setError(null)
            }}
          />
        )}

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <DialogFooter>
          {paso === 2 && modo === 'acta' ? (
            <Button variant="outline" onClick={() => (setPaso(1), setError(null))}>
              Atrás
            </Button>
          ) : paso === 1 && recibe && alNoCoincidir ? (
            <Button variant="outline" onClick={alNoCoincidir}>
              No coincide
            </Button>
          ) : (
            <Button variant="outline" onClick={alCerrar}>
              Ahora no
            </Button>
          )}
          {paso === 1 ? (
            <Button onClick={siguiente}>{recibe ? 'Coincide, firmar' : 'Siguiente'}</Button>
          ) : (
            <Button disabled={enviando} onClick={() => void firmar()}>
              <Check aria-hidden />
              {enviando ? 'Firmando…' : modo === 'informe' ? 'Firmar informe' : 'Firmar acta'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
