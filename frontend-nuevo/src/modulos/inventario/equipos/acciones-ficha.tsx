import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { usePublicarAcciones, type AccionDePantalla } from '@/nucleo/acciones-de-pantalla'
import { useSesion } from '@/nucleo/sesion'
import { calcularAcciones, useEliminarEquipo, type AccionDelEquipo, type Panel } from './acciones'
import { MenuDeAcciones, PanelDeAccion } from './acciones-equipo'
import type { PasoDeGarantia } from './garantia-en-curso'
import type { CasoGarantia, DetalleEquipo } from './modelo'

/**
 * Las acciones del equipo en la ficha: los botones de la cabecera, el menú ⋯, la barra fija del celular, el panel
 * lateral donde se hace cada una y las mismas acciones en el buscador (Ctrl+K).
 */
export function useAccionesDelEquipo({
  e,
  caso,
  alRegistrarSoporte,
}: {
  e: DetalleEquipo
  caso: CasoGarantia | null
  alRegistrarSoporte: () => void
}) {
  const { puede } = useSesion()
  const navigate = useNavigate()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [eliminar, dialogoEliminar] = useEliminarEquipo(
    () => void navigate({ to: '/inventario/equipos' }),
  )

  const { principales, grupos } = calcularAcciones(e, puede, setPanel, {
    registrarSoporte: alRegistrarSoporte,
    eliminar: () => void eliminar(e.etiqueta),
  })

  // Para el buscador: solo las que se pueden usar ahora
  const claveBuscador = [...principales, ...grupos.flatMap((g) => g.acciones)]
    .filter((a) => !a.motivo)
    .map((a) => a.id)
    .join(',')
  const accionesBuscador = useMemo<AccionDePantalla[]>(
    () =>
      [...principales, ...grupos.flatMap((g) => g.acciones)]
        .filter((a, i, todas) => !a.motivo && todas.findIndex((b) => b.titulo === a.titulo) === i)
        .map((a) => ({ id: a.id, titulo: a.titulo, icono: a.icono, ejecutar: a.ejecutar })),
    // Las acciones cambian cuando cambia cuáles se pueden usar
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [claveBuscador, e.etiqueta],
  )
  usePublicarAcciones(e.etiqueta, accionesBuscador)

  const [principal, ...secundarias] = principales

  const boton = (a: AccionDelEquipo, variante: 'default' | 'outline', clase?: string) => {
    const Icono = a.icono
    return (
      <Button key={a.id} variant={variante} className={clase} onClick={a.ejecutar}>
        <Icono aria-hidden />
        {a.titulo}
      </Button>
    )
  }

  /** En la cabecera (escritorio y tableta) */
  const botones = (
    <div className="hidden shrink-0 items-center gap-2 md:flex">
      {secundarias.map((a) => boton(a, 'outline'))}
      {principal && boton(principal, 'default')}
      {grupos.length > 0 && <MenuDeAcciones grupos={grupos} />}
    </div>
  )

  /** Fija abajo en el celular, sobre la barra de accesos */
  const barraMovil = (principal || grupos.length > 0) && (
    <>
      <div className="h-16 md:hidden" aria-hidden />
      <div className="fixed inset-x-0 bottom-[calc(2.75rem+1px+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t bg-background/95 p-2 backdrop-blur md:hidden">
        {secundarias.map((a) => boton(a, 'outline', 'flex-1'))}
        {principal && boton(principal, 'default', 'flex-1')}
        {grupos.length > 0 && (
          <MenuDeAcciones
            grupos={grupos}
            lado="top"
            className={principal ? 'shrink-0' : 'ml-auto shrink-0'}
          />
        )}
      </div>
    </>
  )

  const paneles = (
    <>
      <PanelDeAccion
        e={e}
        panel={panel}
        caso={caso}
        alCerrar={() => setPanel(null)}
        alEditar={(nueva) =>
          void navigate({
            to: '/inventario/equipos/$etiqueta',
            params: { etiqueta: nueva },
            replace: true,
          })
        }
      />
      {dialogoEliminar}
    </>
  )

  return {
    botones,
    barraMovil,
    paneles,
    abrirGarantia: (paso: PasoDeGarantia) => setPanel(`garantia-${paso}`),
  }
}
