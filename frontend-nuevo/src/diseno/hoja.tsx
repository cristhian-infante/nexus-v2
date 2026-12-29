import type { ReactNode } from 'react'
import { Dialog } from 'radix-ui'
import { conDedo } from '@/compartido/con-dedo'

/** El buscador: se abre grande y al centro, con el resto de la pantalla atenuado */
export function Hoja({
  abierta,
  alCerrar,
  titulo,
  children,
}: {
  abierta: boolean
  alCerrar: () => void
  /** Para el lector de pantalla */
  titulo: string
  children: ReactNode
}) {
  return (
    <Dialog.Root open={abierta} onOpenChange={(a) => !a && alCerrar()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#08163a]/42 duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <Dialog.Content
          data-buscador
          aria-describedby={undefined}
          onOpenAutoFocus={(evento) => {
            if (!conDedo()) return
            // Que el foco vaya al panel: en el campo sacaría el teclado
            evento.preventDefault()
            ;(evento.currentTarget as HTMLElement).focus()
          }}
          className="flotante fixed inset-x-3 top-17 z-50 mx-auto max-w-170 overflow-hidden text-popover-foreground outline-none data-closed:animate-[buscador-cierra_0.15s_ease-in_forwards] data-open:animate-[buscador-abre_0.3s_cubic-bezier(0.2,0.9,0.25,1)] md:top-[14vh]"
        >
          <Dialog.Title className="sr-only">{titulo}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
