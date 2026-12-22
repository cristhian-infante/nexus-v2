import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel } from '@/compartido/panel'
import {
  nombreDeDocumento,
  VisorDocumento,
  type DocumentoAbierto,
} from '@/compartido/visor-documento'
import { dinero, filtrar } from '@/modulos/inventario/calidad/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { consultaDetalle } from './ficha'
import { API_COMPRAS, proveedoresDe, sinProveedor, type CompraEnLista } from './modelo'
import { EntradaProveedor } from './piezas'

/** Las compras sin proveedor: se marcan las que son del mismo y se escribe una sola vez */
export function CompletarProveedores({
  compras,
  inicial,
  alTerminar,
}: {
  compras: CompraEnLista[]
  /** La compra desde la que se abrió, ya marcada */
  inicial: number | null
  alTerminar: () => void
}) {
  const { puede } = useSesion()
  const queryClient = useQueryClient()
  const [marcadas, setMarcadas] = useState(() => new Set(inicial ? [inicial] : []))
  const [proveedor, setProveedor] = useState('')
  const [buscado, setBuscado] = useState('')
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  const { guardando, errores, setErrores, guardar } = useGuardar('compras')

  const pendientes = compras.filter(sinProveedor)
  // La que se abrió va primero: con 64 en la lista habría que buscarla
  const ordenadas = [...pendientes].sort(
    (a, b) => Number(b.id === inicial) - Number(a.id === inicial),
  )
  const visibles = filtrar(
    ordenadas,
    (c) => `${c.numeroDocumento} ${fecha(c.fechaCompra)} ${c.equipos ?? ''}`,
    buscado,
  )
  const elegidas = pendientes.filter((c) => marcadas.has(c.id))
  const todasMarcadas = visibles.length > 0 && visibles.every((c) => marcadas.has(c.id))

  const marcar = (ids: number[], si: boolean) =>
    setMarcadas((previas) => {
      const nuevas = new Set(previas)
      for (const id of ids) {
        if (si) nuevas.add(id)
        else nuevas.delete(id)
      }
      return nuevas
    })

  /** El proveedor suele estar solo en la factura: se mira sin salir de aquí */
  const verDocumento = async (c: CompraEnLista) => {
    try {
      const { documentos } = await queryClient.fetchQuery(consultaDetalle(c.id))
      if (documentos[0]) {
        setDocumento({ ruta: documentos[0], titulo: nombreDeDocumento(documentos[0]) })
      }
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  const enviar = async () => {
    if (!proveedor.trim() || !elegidas.length) {
      setErrores({
        ...(!proveedor.trim() && { proveedor: 'Escribe el proveedor.' }),
        ...(!elegidas.length && { compras: 'Marca al menos una compra.' }),
      })
      return
    }
    const nombre = proveedor.trim()
    const listo = await guardar(
      () =>
        api.patch<{ actualizadas: number }>(`${API_COMPRAS}/proveedor`, {
          compras: elegidas.map((c) => c.id),
          proveedor: nombre,
        }),
      ({ actualizadas }) =>
        `${nombre}: ${actualizadas} ${actualizadas === 1 ? 'compra completada' : 'compras completadas'}.`,
    )
    if (!listo) return
    if (elegidas.length === pendientes.length) alTerminar()
    else {
      setMarcadas(new Set())
      setProveedor('')
      setBuscado('')
    }
  }

  return (
    <>
      <FormularioDePanel
        titulo="Completar proveedores"
        descripcion="Marca las compras del mismo proveedor y escríbelo una sola vez."
        alEnviar={() => void enviar()}
        pie={
          <>
            <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
              Cerrar
            </Button>
            <Button type="submit" className="flex-1" disabled={guardando || !pendientes.length}>
              {guardando
                ? 'Guardando…'
                : elegidas.length
                  ? `Guardar en ${elegidas.length}`
                  : 'Guardar'}
            </Button>
          </>
        }
      >
        {pendientes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todas las compras tienen su proveedor.</p>
        ) : (
          <>
            <Campo etiqueta="Proveedor" htmlFor="completar-proveedor" error={errores.proveedor}>
              <EntradaProveedor
                id="completar-proveedor"
                valor={proveedor}
                alCambiar={setProveedor}
                proveedores={proveedoresDe(compras)}
                invalido={!!errores.proveedor}
              />
            </Campo>
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <Input
                type="search"
                aria-label="Buscar compras sin proveedor"
                placeholder="Documento, fecha o equipo"
                value={buscado}
                onChange={(e) => setBuscado(e.target.value)}
              />
              <label className="flex items-center gap-2 px-3 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={todasMarcadas}
                  disabled={!visibles.length}
                  onChange={(e) =>
                    marcar(
                      visibles.map((c) => c.id),
                      e.target.checked,
                    )
                  }
                />
                Marcar {buscado.trim() ? 'las encontradas' : 'todas'}
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                  {elegidas.length} de {pendientes.length} marcadas
                </span>
              </label>
              {errores.compras && <p className="text-sm text-destructive">{errores.compras}</p>}
              {visibles.length === 0 ? (
                <p className="p-3 text-sm text-muted-foreground">Ninguna compra coincide.</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {visibles.map((c) => (
                    <li key={c.id} className="flex items-center gap-2 pr-2">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-primary"
                          checked={marcadas.has(c.id)}
                          onChange={(e) => marcar([c.id], e.target.checked)}
                        />
                        <span className="min-w-0 text-sm">
                          <span className="block font-medium wrap-anywhere">
                            {c.numeroDocumento}
                          </span>
                          <span className="block text-xs text-muted-foreground tabular-nums">
                            {fecha(c.fechaCompra)} · {dinero(c.total ?? 0, c.moneda)} · {c.items}{' '}
                            {c.items === 1 ? 'equipo' : 'equipos'}
                          </span>
                        </span>
                      </label>
                      {c.documentos > 0 && puede('operaciones.compras.ver-detalles') && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Ver el documento de ${c.numeroDocumento}`}
                          onClick={() => void verDocumento(c)}
                        >
                          <FileText aria-hidden />
                          Ver
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </FormularioDePanel>
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
    </>
  )
}
