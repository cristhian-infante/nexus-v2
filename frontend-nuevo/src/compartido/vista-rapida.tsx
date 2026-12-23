import type { ComponentType } from 'react'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useIsMobile } from '@/hooks/use-mobile'

/**
 * Ver sin salir (docs/guia-nueva-version.md § 2): una entidad relacionada se abre en un panel lateral con su propia
 * URL (?ver=equipo:OSFLAP0124). El botón atrás del navegador lo cierra y el enlace se puede compartir. Cada tipo de
 * entidad registra su componente de vista rápida (uno solo para todo el sistema).
 */
export interface PropsVista {
  id: string
}

const vistas = new Map<string, ComponentType<PropsVista>>()

export function registrarVista(tipo: string, componente: ComponentType<PropsVista>): void {
  vistas.set(tipo, componente)
}

/** El valor de ?ver para abrir una entidad: verEntidad('equipo', 'OSFLAP0124') */
export const verEntidad = (tipo: string, id: string) => `${tipo}:${id}`

/** Abrir y cerrar el panel desde cualquier pantalla */
export function useVistaRapida() {
  const navigate = useNavigate()
  const router = useRouter()
  return {
    abrir: (tipo: string, id: string, opciones?: { escaneado?: boolean }) =>
      navigate({
        to: '.',
        search: (previo) => ({ ...previo, ver: verEntidad(tipo, id) }),
        state: (previo) => ({ ...previo, vistaAbiertaAqui: true, escaneado: opciones?.escaneado }),
      }),
    /** Cerrar = atrás si se abrió desde esta pantalla (no queda en el historial); si se entró con el enlace, quitar ?ver */
    cerrar: () => {
      const estado = router.history.location.state as { vistaAbiertaAqui?: boolean }
      if (estado.vistaAbiertaAqui) {
        router.history.back()
      } else {
        navigate({ to: '.', search: (previo) => ({ ...previo, ver: undefined }), replace: true })
      }
    },
  }
}

/** El panel: lo pone el armazón una sola vez y muestra la vista del tipo pedido en ?ver */
export function PanelVistaRapida() {
  const { ver } = useSearch({ strict: false }) as { ver?: string }
  const { cerrar } = useVistaRapida()
  const movil = useIsMobile()
  const [tipo, ...resto] = (ver ?? '').split(':')
  const Vista = vistas.get(tipo)

  return (
    <Sheet open={!!ver && !!Vista} onOpenChange={(abierto) => !abierto && cerrar()}>
      <SheetContent
        side={movil ? 'bottom' : 'right'}
        className={movil ? 'h-[85dvh] rounded-t-2xl' : 'w-full sm:max-w-md'}
      >
        {Vista && <Vista id={resto.join(':')} />}
      </SheetContent>
    </Sheet>
  )
}
