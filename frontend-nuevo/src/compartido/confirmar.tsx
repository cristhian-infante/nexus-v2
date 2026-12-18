import { useCallback, useRef, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface Pregunta {
  titulo: string
  mensaje: string
  textoConfirmar: string
  peligroso?: boolean
}

/**
 * Pedir confirmación antes de algo que no se deshace: `const [confirmar, dialogo] = useConfirmar()`, poner
 * `{dialogo}` en la pantalla y `if (await confirmar({...})) { … }`.
 */
export function useConfirmar(): [(pregunta: Pregunta) => Promise<boolean>, React.ReactNode] {
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const responder = useRef<(si: boolean) => void>(() => {})

  const confirmar = useCallback(
    (nueva: Pregunta) =>
      new Promise<boolean>((resolver) => {
        responder.current = resolver
        setPregunta(nueva)
      }),
    [],
  )

  const cerrar = (si: boolean) => {
    responder.current(si)
    setPregunta(null)
  }

  const dialogo = (
    <AlertDialog open={!!pregunta} onOpenChange={(abierto) => !abierto && cerrar(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pregunta?.titulo}</AlertDialogTitle>
          <AlertDialogDescription>{pregunta?.mensaje}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => cerrar(false)}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant={pregunta?.peligroso ? 'destructive' : 'default'}
            onClick={() => cerrar(true)}
          >
            {pregunta?.textoConfirmar}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return [confirmar, dialogo]
}
