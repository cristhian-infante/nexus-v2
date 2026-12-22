import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArchiveRestore, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useConfirmar } from '@/compartido/confirmar'
import { useGuardar } from '@/compartido/guardar'
import { FormularioDePanel } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { fechaHora } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { API_COMPRAS } from './modelo'

interface CompraEliminada {
  id: number
  numeroDocumento: string
  eliminadoEn: string | null
  eliminadoPor: string | null
}

/** Las compras eliminadas: se restauran o se borran para siempre */
export function PapeleraDeCompras({ alTerminar }: { alTerminar: () => void }) {
  const { puede } = useSesion()
  const [pagina, setPagina] = useState(1)
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardar('compras')
  const lista = useQuery({
    queryKey: ['compras', 'papelera', pagina],
    queryFn: () => api.get<Pagina<CompraEliminada>>(`${API_COMPRAS}/papelera`, { pagina }),
    placeholderData: (previo) => previo,
  })
  const b = lista.data

  const borrar = async (c: CompraEliminada) => {
    const si = await confirmar({
      titulo: `Eliminar ${c.numeroDocumento} para siempre`,
      mensaje: 'Se borran la compra, sus precios y sus documentos. Ya no se podrá restaurar.',
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    })
    if (si) {
      await guardar(
        () => api.delete(`${API_COMPRAS}/papelera/${c.id}`),
        `${c.numeroDocumento}: eliminada para siempre.`,
      )
    }
  }

  return (
    <FormularioDePanel
      titulo="Papelera"
      descripcion="Las compras eliminadas."
      alEnviar={alTerminar}
      pie={
        <Button type="submit" variant="outline" className="flex-1">
          Cerrar
        </Button>
      }
    >
      {!b?.datos.length ? (
        <p className="text-sm text-muted-foreground">
          {lista.isError ? ErrorApi.desde(lista.error).message : b ? 'Vacía.' : 'Cargando…'}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {b.datos.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block wrap-anywhere">{c.numeroDocumento}</span>
                <span className="block text-xs text-muted-foreground">
                  {[fechaHora(c.eliminadoEn), c.eliminadoPor].filter(Boolean).join(' · ')}
                </span>
              </span>
              {puede('operaciones.compras.restaurar') && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={guardando}
                  onClick={() =>
                    void guardar(
                      () => api.patch(`${API_COMPRAS}/papelera/${c.id}/restaurar`),
                      `${c.numeroDocumento}: restaurada.`,
                    )
                  }
                >
                  <ArchiveRestore aria-hidden />
                  Restaurar
                </Button>
              )}
              {puede('operaciones.compras.eliminar-definitivo') && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 text-destructive"
                  aria-label={`Eliminar ${c.numeroDocumento} para siempre`}
                  disabled={guardando}
                  onClick={() => void borrar(c)}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {b && b.ultimaPagina > 1 && (
        <div className="flex items-center justify-center gap-2 text-sm tabular-nums">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Página anterior"
            disabled={b.pagina <= 1}
            onClick={() => setPagina(b.pagina - 1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          {b.pagina} de {b.ultimaPagina}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Página siguiente"
            disabled={b.pagina >= b.ultimaPagina}
            onClick={() => setPagina(b.pagina + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
      {dialogo}
    </FormularioDePanel>
  )
}
