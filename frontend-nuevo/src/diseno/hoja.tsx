import type { ReactNode } from 'react'
import { Dialog } from 'radix-ui'
import { cn } from '@/lib/utils'

/** La hoja que sube desde la barra de abajo (Todo, Mi perfil). La barra queda a la vista y se puede seguir usando. */
export function Hoja({
  abierta,
  alCerrar,
  titulo,
  className,
  children,
}: {
  abierta: boolean
  alCerrar: () => void
  /** Para el lector de pantalla */
  titulo: string
  className?: string
  children: ReactNode
}) {
  return (
    <Dialog.Root open={abierta} onOpenChange={(a) => !a && alCerrar()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-[#061226]/45 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <Dialog.Content
          aria-describedby={undefined}
          onPointerDownOutside={(evento) => {
            // La barra decide por su cuenta si cambia de hoja o la cierra
            if ((evento.target as Element).closest('[data-muelle]')) evento.preventDefault()
          }}
          className={cn(
            'fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 z-40 max-h-[calc(100dvh-6.5rem)] w-[min(54rem,calc(100vw-1.25rem))] -translate-x-1/2 overflow-y-auto rounded-3xl bg-popover p-4 text-popover-foreground outline-none sm:p-5',
            'data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-6 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-6 duration-200 motion-reduce:animate-none',
            className,
          )}
        >
          <Dialog.Title className="sr-only">{titulo}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
