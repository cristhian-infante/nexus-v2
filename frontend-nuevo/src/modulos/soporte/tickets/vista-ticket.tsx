import { SheetDescription, SheetTitle } from '@/components/ui/sheet'
import type { PropsVista } from '@/compartido/vista-rapida'
import { DetalleDeTicket } from './detalle-ticket'

/** Vista rápida de un ticket (?ver=ticket:ID): el mismo ticket de la bandeja, sobre cualquier pantalla */
export function VistaTicket({ id }: PropsVista) {
  return (
    <>
      <SheetTitle className="sr-only">Ticket</SheetTitle>
      <SheetDescription className="sr-only">
        El ticket, su conversación y lo que se puede hacer con él.
      </SheetDescription>
      <DetalleDeTicket id={Number(id)} conCierre />
    </>
  )
}
