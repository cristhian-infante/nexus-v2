import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Campo } from '@/compartido/panel'
import { LienzoFirma } from '@/modulos/inventario/actas/lienzo-firma'
import { ErrorApi } from '@/nucleo/api'

/**
 * Firmar un documento con el lienzo y observaciones opcionales (informes de mantenimiento y de baja). `alFirmar`
 * hace el pedido; si falla, el error se muestra aquí.
 */
export function DialogoFirmar({
  titulo,
  descripcion,
  alFirmar,
  alCerrar,
}: {
  titulo: string
  descripcion: string
  alFirmar: (firma: string, observaciones: string | null) => Promise<unknown>
  alCerrar: () => void
}) {
  const [firma, setFirma] = useState<string | null>(null)
  const [observaciones, setObservaciones] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const firmar = async () => {
    if (!firma) {
      setError('Firma en el recuadro.')
      return
    }
    setEnviando(true)
    try {
      await alFirmar(firma, observaciones.trim() || null)
      alCerrar()
    } catch (e) {
      setError(ErrorApi.desde(e).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription className="text-pretty">{descripcion}</DialogDescription>
        </DialogHeader>
        <LienzoFirma
          invalido={!!error && !firma}
          alCambiar={(f) => {
            setFirma(f)
            setError(null)
          }}
        />
        <Campo etiqueta="Observaciones (opcional)" htmlFor="firma-observaciones">
          <Textarea
            id="firma-observaciones"
            rows={2}
            maxLength={1000}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </Campo>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button disabled={enviando} onClick={() => void firmar()}>
            {enviando ? 'Firmando…' : 'Firmar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Rechazar con un motivo de al menos 10 caracteres (lo lee quien debe corregir) */
export function DialogoRechazar({
  titulo,
  descripcion,
  alRechazar,
  alCerrar,
}: {
  titulo: string
  descripcion: string
  alRechazar: (motivo: string) => Promise<unknown>
  alCerrar: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const rechazar = async () => {
    if (motivo.trim().length < 10) {
      setError('Cuenta qué no está bien (al menos 10 caracteres).')
      return
    }
    setEnviando(true)
    try {
      await alRechazar(motivo.trim())
      alCerrar()
    } catch (e) {
      const err = ErrorApi.desde(e)
      setError(err.errores.motivo ?? err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription className="text-pretty">{descripcion}</DialogDescription>
        </DialogHeader>
        <Campo etiqueta="Qué no está bien" htmlFor="rechazo-motivo" error={error ?? undefined}>
          <Textarea
            id="rechazo-motivo"
            rows={3}
            maxLength={1000}
            value={motivo}
            aria-invalid={!!error || undefined}
            onChange={(e) => {
              setMotivo(e.target.value)
              setError(null)
            }}
          />
        </Campo>
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={enviando} onClick={() => void rechazar()}>
            {enviando ? 'Rechazando…' : 'Rechazar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
