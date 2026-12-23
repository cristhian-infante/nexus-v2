import type { ReactNode } from 'react'
import { Dialog } from 'radix-ui'
import { cn } from '@/lib/utils'

/** La hoja que se abre bajo la barra (Buscar, Mi perfil); en el celular sube desde abajo. La barra se puede seguir usando. */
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
        <Dialog.Overlay className="fixed inset-0 z-30 bg-[#061226]/35 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <Dialog.Content
          aria-describedby={undefined}
          onPointerDownOutside={(evento) => {
            // La barra decide por su cuenta si cambia de hoja o la cierra
            if ((evento.target as Element).closest('[data-barra]')) evento.preventDefault()
          }}
          className={cn(
            'fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-40 max-h-[calc(100dvh-10.5rem)] w-[min(44rem,calc(100vw-1.25rem))] -translate-x-1/2 overflow-y-auto rounded-3xl border border-(--vidrio-borde) bg-popover p-4 text-popover-foreground shadow-2xl outline-none sm:p-5 md:top-22 md:bottom-auto md:max-h-[calc(100dvh-6.5rem)]',
            'data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-6 md:data-open:slide-in-from-top-3 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-6 md:data-closed:slide-out-to-top-3 duration-200 motion-reduce:animate-none',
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
