import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArchiveRestore, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useConfirmar } from '@/compartido/confirmar'
import { FormularioDePanel } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { fechaHora } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { useGuardarSoftware } from './guardar'
import { API_LICENCIAS, apiDe, nombreTipoLicencia } from './modelo'

interface Eliminado {
  id: number
  /** De un programa */
  nombre?: string
  /** De una licencia */
  software?: string
  tipoLicencia?: string
  eliminadoEn: string | null
  eliminadoPor: string | null
}

const SECCIONES = [
  { titulo: 'Aplicaciones', api: apiDe('aplicaciones'), permisos: 'inventario.aplicaciones' },
  {
    titulo: 'Sistemas operativos',
    api: apiDe('sistemas-operativos'),
    permisos: 'inventario.sistemas-operativos',
  },
  { titulo: 'Licencias', api: API_LICENCIAS, permisos: 'inventario.licencias' },
]

export const PERMISOS_PAPELERA = SECCIONES.map((s) => `${s.permisos}.ver-papelera`)

/** Los programas y las licencias eliminados: se restauran o se borran para siempre */
export function PapeleraDeSoftware({ alTerminar }: { alTerminar: () => void }) {
  const { puede } = useSesion()
  return (
    <FormularioDePanel
      titulo="Papelera"
      descripcion="Lo eliminado de software y licencias."
      alEnviar={alTerminar}
      pie={
        <Button type="submit" variant="outline" className="flex-1">
          Cerrar
        </Button>
      }
    >
      {SECCIONES.filter((s) => puede(`${s.permisos}.ver-papelera`)).map((s) => (
        <Seccion key={s.titulo} {...s} />
      ))}
    </FormularioDePanel>
  )
}

function Seccion({ titulo, api: ruta, permisos }: (typeof SECCIONES)[number]) {
  const { puede } = useSesion()
  const [pagina, setPagina] = useState(1)
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardarSoftware()
  const lista = useQuery({
    queryKey: ['software', 'papelera', titulo, pagina],
    queryFn: () => api.get<Pagina<Eliminado>>(`${ruta}/papelera`, { pagina }),
    placeholderData: (previo) => previo,
  })
  const b = lista.data
  const nombre = (e: Eliminado) =>
    e.nombre ?? `${e.software} (${nombreTipoLicencia(e.tipoLicencia ?? '')})`

  const borrar = async (e: Eliminado) => {
    const si = await confirmar({
      titulo: `Eliminar ${nombre(e)} para siempre`,
      mensaje: 'Ya no se podrá restaurar.',
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    })
    if (si) await guardar(() => api.delete(`${ruta}/${e.id}/definitivo`), 'Eliminado para siempre.')
  }

  return (
    <section aria-label={titulo}>
      <h3 className="mb-1 flex items-center gap-2 text-sm font-medium">
        {titulo}
        {b && b.total > 0 && (
          <span className="font-normal text-muted-foreground tabular-nums">{b.total}</span>
        )}
        {b && b.ultimaPagina > 1 && (
          <span className="ml-auto flex">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={`${titulo}: página anterior`}
              disabled={b.pagina <= 1}
              onClick={() => setPagina(b.pagina - 1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={`${titulo}: página siguiente`}
              disabled={b.pagina >= b.ultimaPagina}
              onClick={() => setPagina(b.pagina + 1)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </span>
        )}
      </h3>
      {!b?.datos.length ? (
        <p className="text-sm text-muted-foreground">
          {lista.isError ? ErrorApi.desde(lista.error).message : b ? 'Vacía.' : 'Cargando…'}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {b.datos.map((e) => (
            <li key={e.id} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block wrap-anywhere">{nombre(e)}</span>
                <span className="block text-xs text-muted-foreground">
                  {[fechaHora(e.eliminadoEn), e.eliminadoPor].filter(Boolean).join(' · ')}
                </span>
              </span>
              {puede(`${permisos}.restaurar`) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={guardando}
                  onClick={() =>
                    void guardar(
                      () => api.patch(`${ruta}/${e.id}/restaurar`),
                      `${nombre(e)}: restaurado, sigue desactivado.`,
                    )
                  }
                >
                  <ArchiveRestore aria-hidden />
                  Restaurar
                </Button>
              )}
              {puede(`${permisos}.eliminar-definitivo`) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 text-destructive"
                  aria-label={`Eliminar ${nombre(e)} para siempre`}
                  disabled={guardando}
                  onClick={() => void borrar(e)}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {dialogo}
    </section>
  )
}
