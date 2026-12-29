import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { ArchiveRestore, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { useConfirmar } from '@/compartido/confirmar'
import { Encabezado } from '@/diseno/encabezado'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fechaHora } from '@/nucleo/formato'
import {
  API_PAPELERA,
  iconoDe,
  type BusquedaPapelera,
  type ContenidoPapelera,
  type Eliminado,
} from './modelo'

const ruta = getRouteApi('/con-sesion/configuracion/papelera')

/** Administración › Papelera: lo eliminado de todos los módulos que uno puede ver, para restaurarlo */
export function Papelera() {
  useTituloDePantalla('Papelera')
  const busqueda = ruta.useSearch() as BusquedaPapelera
  const navigate = ruta.useNavigate()
  const queryClient = useQueryClient()
  const buscador = useRef<HTMLInputElement>(null)
  const [restaurando, setRestaurando] = useState<string | null>(null)
  const [confirmar, dialogo] = useConfirmar()
  const pagina = busqueda.pagina ?? 1

  const filtros: Record<string, string> = { pagina: String(pagina) }
  if (busqueda.t) filtros.tipo = busqueda.t
  if (busqueda.q) filtros.busqueda = busqueda.q
  const consulta = useQuery({
    queryKey: ['papelera', filtros],
    queryFn: () => api.get<ContenidoPapelera>(API_PAPELERA, filtros),
    placeholderData: (previo) => previo,
  })
  const tipos = consulta.data?.tipos ?? []
  const b = consulta.data?.eliminados
  const conAlgo = tipos.filter((t) => t.total > 0 || t.clave === busqueda.t)
  const todos = tipos.reduce((suma, t) => suma + t.total, 0)

  const filtrar = (cambios: BusquedaPapelera, replace = false) =>
    void navigate({ search: (p) => ({ ...p, pagina: undefined, ...cambios }), replace })

  const hacer = async (e: Eliminado, pedir: () => Promise<unknown>, hecho: string) => {
    setRestaurando(`${e.tipo}-${e.id}`)
    try {
      await pedir()
      toast.success(`${e.nombre ?? e.tipoTitulo}: ${hecho}.`)
      void queryClient.invalidateQueries()
    } catch (error) {
      const { errores, message } = ErrorApi.desde(error)
      toast.error(errores.general ?? message)
    } finally {
      setRestaurando(null)
    }
  }
  const restaurar = (e: Eliminado) =>
    hacer(e, () => api.patch(`${API_PAPELERA}/${e.tipo}/${e.id}/restaurar`), 'restaurado')
  const borrar = async (e: Eliminado) => {
    const si = await confirmar({
      titulo: `¿Borrar ${e.nombre ?? e.tipoTitulo} para siempre?`,
      mensaje: 'Se borra con sus fotos y archivos. No se puede recuperar.',
      textoConfirmar: 'Borrar para siempre',
      peligroso: true,
    })
    if (si) await hacer(e, () => api.delete(`${API_PAPELERA}/${e.tipo}/${e.id}`), 'borrado')
  }

  return (
    <div className="flex w-full max-w-[100rem] flex-col gap-3">
      <Encabezado titulo="Papelera" />
      {dialogo}
      <section aria-label="Eliminados" className="min-w-0">
        <div className="flex flex-col gap-3 border-b pb-3">
          <Buscador
            ref={buscador}
            etiqueta="Buscar en la papelera"
            ejemplo="Nombre, código o quién lo eliminó"
            valor={busqueda.q ?? ''}
            alCambiar={(q) => filtrar({ q: q || undefined }, true)}
            className="sm:w-80"
          />
          {conAlgo.length > 0 && (
            <div
              role="group"
              aria-label="Qué se muestra"
              className="flex gap-1.5 max-md:overflow-x-auto max-md:[scrollbar-width:none] md:flex-wrap"
            >
              <Filtro
                titulo="Todo"
                total={todos}
                puesto={!busqueda.t}
                alElegir={() => filtrar({ t: undefined })}
              />
              {conAlgo.map((t) => (
                <Filtro
                  key={t.clave}
                  titulo={t.titulo}
                  total={t.total}
                  puesto={busqueda.t === t.clave}
                  alElegir={() => filtrar({ t: t.clave })}
                />
              ))}
            </div>
          )}
        </div>

        {consulta.isError ? (
          <p role="alert" className="p-6 text-sm text-muted-foreground">
            {ErrorApi.desde(consulta.error).message}
          </p>
        ) : !b ? (
          <div className="flex flex-col gap-1 p-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : b.datos.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
            <Trash2 className="size-6 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">
              {busqueda.q ? 'Nada coincide' : 'La papelera está vacía'}
            </p>
            {!busqueda.q && (
              <p className="max-w-md text-sm text-pretty text-muted-foreground">
                Lo que se elimina llega aquí y se puede restaurar.
              </p>
            )}
          </div>
        ) : (
          <ul className="divide-y">
            {b.datos.map((e) => {
              const Icono = iconoDe(e.tipo) ?? Trash2
              const clave = `${e.tipo}-${e.id}`
              return (
                <li key={clave} className="flex items-center gap-3 py-2.5 md:px-1">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground max-sm:hidden">
                    <Icono className="size-4.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium wrap-anywhere">
                      {e.nombre ?? 'Sin nombre'}
                    </span>
                    <span className="block text-xs wrap-anywhere text-muted-foreground">
                      {[e.tipoTitulo, e.detalle].filter(Boolean).join(' · ')}
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums md:hidden">
                      <Cuando e={e} />
                    </span>
                  </span>
                  <span className="hidden shrink-0 text-right text-xs text-muted-foreground tabular-nums md:block">
                    <Cuando e={e} />
                  </span>
                  {e.restaurable && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={restaurando === clave}
                      aria-label={`Restaurar ${e.nombre ?? e.tipoTitulo}`}
                      onClick={() => void restaurar(e)}
                    >
                      <ArchiveRestore aria-hidden />
                      Restaurar
                    </Button>
                  )}
                  {e.borrable && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      disabled={restaurando === clave}
                      aria-label={`Borrar ${e.nombre ?? e.tipoTitulo} para siempre`}
                      onClick={() => void borrar(e)}
                    >
                      <Trash2 aria-hidden />
                      Borrar
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {b && b.ultimaPagina > 1 && (
          <footer className="flex items-center justify-end gap-1 border-t pt-1.5 text-xs text-muted-foreground tabular-nums">
            Página {b.pagina} de {b.ultimaPagina}
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Página anterior"
              disabled={b.pagina <= 1}
              onClick={() => filtrar({ pagina: b.pagina > 2 ? b.pagina - 1 : undefined })}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Página siguiente"
              disabled={b.pagina >= b.ultimaPagina}
              onClick={() => filtrar({ pagina: b.pagina + 1 })}
            >
              <ChevronRight aria-hidden />
            </Button>
          </footer>
        )}
      </section>
    </div>
  )
}

const Cuando = ({ e }: { e: Eliminado }) => (
  <>
    {fechaHora(e.eliminadoEn)}
    {e.eliminadoPor && <span className="md:block"> por {e.eliminadoPor}</span>}
  </>
)

const Filtro = ({
  titulo,
  total,
  puesto,
  alElegir,
}: {
  titulo: string
  total: number
  puesto: boolean
  alElegir: () => void
}) => (
  <button
    type="button"
    aria-pressed={puesto}
    onClick={alElegir}
    className={cn(
      'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-10',
      puesto ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
    )}
  >
    {titulo}
    <span className={cn('text-xs tabular-nums', !puesto && 'text-muted-foreground')}>{total}</span>
  </button>
)
