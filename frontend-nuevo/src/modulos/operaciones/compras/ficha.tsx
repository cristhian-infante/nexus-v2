import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  CircleCheck,
  Ellipsis,
  FileText,
  Pencil,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirmar } from '@/compartido/confirmar'
import { useDeshacer } from '@/compartido/deshacer'
import { hoyLocal } from '@/compartido/formulario'
import { useGuardar } from '@/compartido/guardar'
import {
  nombreDeDocumento,
  VisorDocumento,
  type DocumentoAbierto,
} from '@/compartido/visor-documento'
import { dinero, filtrar } from '@/modulos/inventario/calidad/modelo'
import { EtiquetaDeEquipo } from '@/modulos/inventario/calidad/piezas'
import { ESTADOS } from '@/modulos/inventario/equipos/modelo'
import { Marca } from '@/modulos/inventario/software/piezas'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import {
  aNumero,
  API_COMPRAS,
  comun,
  diferenciaConSubtotal,
  garantiaDe,
  mesesEnTexto,
  porModelo,
  precioDe,
  sinProveedor,
  soloTotal,
  type CompraEnLista,
  type DetalleCompra,
  type ItemDetalle,
} from './modelo'
import { SubirPdf } from './piezas'

const EQUIPOS_A_LA_VISTA = 8

export const consultaDetalle = (id: number) => ({
  queryKey: ['compras', 'detalle', id],
  queryFn: () => api.get<DetalleCompra>(`${API_COMPRAS}/${id}`),
})

/** Una compra: cuánto costó, sus documentos, la garantía de sus equipos y cómo está hoy cada uno */
export function FichaDeCompra({
  compra,
  alEditar,
  alCompletar,
  alEliminar,
}: {
  compra: CompraEnLista
  alEditar: () => void
  alCompletar: () => void
  alEliminar: () => void
}) {
  const { puede } = useSesion()
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardar('compras')
  const deshacer = useDeshacer()
  const veDetalle = puede('operaciones.compras.ver-detalles')
  const edita = puede('operaciones.compras.editar')
  const consulta = useQuery({ ...consultaDetalle(compra.id), enabled: veDetalle })
  const c = consulta.data
  const alquiler = compra.tipoCompra === 'ALQUILER'

  const eliminar = async () => {
    const si = await confirmar({
      titulo: `Eliminar la compra ${compra.numeroDocumento}`,
      mensaje: 'Va a la papelera, de donde se puede restaurar. Sus equipos no se eliminan.',
      textoConfirmar: 'Enviar a la papelera',
      peligroso: true,
    })
    if (
      si &&
      (await guardar(
        () => api.delete(`${API_COMPRAS}/${compra.id}`),
        `${compra.numeroDocumento} está en la papelera.`,
        deshacer('compras', compra.id),
      ))
    ) {
      alEliminar()
    }
  }

  const subir = (archivos: File[]) => {
    const envio = new FormData()
    envio.append('archivo', archivos[0])
    void guardar(async () => {
      try {
        return await api.post(`${API_COMPRAS}/${compra.id}/documentos`, envio)
      } catch (e) {
        // El motivo (no es PDF, pesa mucho) viene en su campo
        const error = ErrorApi.desde(e)
        throw new ErrorApi(error.estado, error.errores.archivo ?? error.message)
      }
    }, 'PDF agregado a la compra.')
  }

  return (
    <>
      <header className="flex flex-wrap items-start gap-3 border-b p-4 pr-14 lg:pr-4">
        <div className="min-w-0 flex-1 basis-32">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight">
            <span className="wrap-anywhere">{compra.numeroDocumento}</span>
            <Marca tono={alquiler ? 'pronto' : 'neutro'}>{alquiler ? 'Alquiler' : 'Compra'}</Marca>
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">
            {fecha(compra.fechaCompra)}
            {!sinProveedor(compra) && ` · ${compra.proveedor}`}
            {c?.proveedorContacto && ` · ${c.proveedorContacto}`}
            {c?.proveedorTelefono && ` · ${c.proveedorTelefono}`}
          </p>
        </div>
        {edita && c && (
          <Button variant="outline" size="sm" onClick={alEditar}>
            <Pencil aria-hidden />
            Editar
          </Button>
        )}
        {puede('operaciones.compras.eliminar') && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" aria-label="Más acciones">
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                variant="destructive"
                disabled={guardando}
                onSelect={() => void eliminar()}
              >
                <Trash2 aria-hidden />
                Eliminar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        {sinProveedor(compra) && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/10 py-2 pr-2 pl-3 text-sm text-amber-900 dark:text-amber-200">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            <span className="flex-1 text-pretty">Falta el proveedor.</span>
            {edita && (
              <Button variant="outline" size="sm" onClick={alCompletar}>
                Completar
              </Button>
            )}
          </div>
        )}

        {!veDetalle ? (
          <p className="text-sm text-muted-foreground">
            Tu rol ve la lista de compras, pero no su detalle.
          </p>
        ) : consulta.isError ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {ErrorApi.desde(consulta.error).message}
          </p>
        ) : !c ? (
          <>
            <Skeleton className="h-28" />
            <Skeleton className="h-48" />
          </>
        ) : (
          <>
            <div className="grid gap-3 xl:grid-cols-2">
              <Montos compra={c} alEditar={edita ? alEditar : undefined} />
              <Garantia key={c.id} compra={c} edita={edita} />
            </div>

            <section aria-label="Documentos">
              <div className="mb-2 flex items-center gap-2">
                <h3 className="flex-1 text-sm font-medium">Documentos</h3>
                {edita && <SubirPdf subiendo={guardando} alElegir={subir} />}
              </div>
              {c.documentos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Sin documentos: sube la factura o la orden de compra en PDF.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {c.documentos.map((d) => (
                    <li key={d} className="flex items-center gap-3 px-3 py-2">
                      <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                        {nombreDeDocumento(d)}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDocumento({ ruta: d, titulo: nombreDeDocumento(d) })}
                      >
                        Ver
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Equipos key={`equipos-${c.id}`} compra={c} />
          </>
        )}
      </div>
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
      {dialogo}
    </>
  )
}

function Montos({ compra: c, alEditar }: { compra: DetalleCompra; alEditar?: () => void }) {
  const falta = diferenciaConSubtotal(c)
  const sinIgv = soloTotal(c)
  const contra = sinIgv ? 'total' : 'subtotal'
  return (
    <section aria-label="Montos" className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">
        Total {c.tipoCompra === 'ALQUILER' ? 'del alquiler' : 'pagado'}
        {!sinIgv && ', con IGV'}
      </p>
      <p className="text-2xl font-semibold tracking-tight tabular-nums">
        {dinero(c.total ?? 0, c.moneda)}
      </p>
      <p className="text-xs text-muted-foreground tabular-nums">
        {sinIgv
          ? 'Sin subtotal ni IGV registrados'
          : `Subtotal ${dinero(c.subtotal ?? 0, c.moneda)} · IGV ${dinero(c.igv ?? 0, c.moneda)}`}
      </p>
      {falta === 0 ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
          <CircleCheck className="size-3.5" aria-hidden />
          Los precios de los equipos cuadran con el {contra}
        </p>
      ) : (
        <p className="mt-2 text-xs text-pretty text-amber-800 dark:text-amber-300">
          Los equipos suman {dinero(Math.abs(falta), c.moneda)} {falta > 0 ? 'menos' : 'más'} que el
          {contra}.{' '}
          {alEditar && (
            <button type="button" className="font-medium underline" onClick={alEditar}>
              Corregir
            </button>
          )}
        </p>
      )}
    </section>
  )
}

/** Hasta cuándo hay garantía, y ponerle los mismos meses a todos sus equipos de una vez */
function Garantia({ compra: c, edita }: { compra: DetalleCompra; edita: boolean }) {
  const hoy = hoyLocal()
  const g = garantiaDe(c, hoy)
  const [meses, setMeses] = useState('')
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, errores, setErrores, guardar } = useGuardar('compras', 'equipos')

  const poner = async () => {
    const valor = aNumero(meses)
    if (valor === null || !Number.isInteger(valor) || valor < 0) {
      setErrores({ meses: 'Escribe los meses, por ejemplo 36.' })
      return
    }
    if (g) {
      const si = await confirmar({
        titulo: `Poner ${mesesEnTexto(valor)} a todos`,
        mensaje: `Reemplaza la garantía que ya tienen registrada sus equipos (${c.items.length}).`,
        textoConfirmar: 'Poner a todos',
      })
      if (!si) return
    }
    const listo = await guardar(
      () => api.patch(`${API_COMPRAS}/${c.id}/garantia`, { meses: valor }),
      `Garantía de ${mesesEnTexto(valor)} para ${c.items.length === 1 ? 'su equipo' : `sus ${c.items.length} equipos`}.`,
    )
    if (listo) setMeses('')
  }

  return (
    <section aria-label="Garantía" className="rounded-lg border p-3">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5" aria-hidden />
        Garantía
      </p>
      {g ? (
        <>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm font-medium">
            {g.vencida ? 'Venció' : 'Vence'} el {fecha(g.vence)}
            <Marca tono={g.vencida ? 'mal' : 'bien'}>{g.vencida ? 'Vencida' : 'Vigente'}</Marca>
          </p>
          <p className="text-xs text-muted-foreground">
            {g.distintas ? `La que vence antes: ${mesesEnTexto(g.meses)}` : mesesEnTexto(g.meses)}
            {g.sinGarantia > 0 && ` · a ${g.sinGarantia} les falta`}
          </p>
        </>
      ) : (
        <p className="mt-0.5 text-sm">Sin registrar</p>
      )}
      {c.condicionesGarantia && (
        <p className="mt-1 text-xs whitespace-pre-line text-muted-foreground">
          {c.condicionesGarantia}
        </p>
      )}
      {edita && c.items.length > 0 && (
        <form
          noValidate
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void poner()
          }}
        >
          <Input
            aria-label="Meses de garantía"
            type="number"
            inputMode="numeric"
            min={0}
            placeholder="Meses"
            className="h-8 w-24"
            value={meses}
            aria-invalid={!!errores.meses || undefined}
            onChange={(e) => setMeses(e.target.value)}
          />
          <Button type="submit" variant="outline" size="sm" disabled={guardando}>
            Poner a todos
          </Button>
          {errores.meses && <p className="basis-full text-sm text-destructive">{errores.meses}</p>}
        </form>
      )}
      {dialogo}
    </section>
  )
}

function Equipos({ compra: c }: { compra: DetalleCompra }) {
  const [buscado, setBuscado] = useState('')
  const visibles = filtrar(
    c.items,
    (i) =>
      [i.etiqueta, i.numeroSerie, i.equipo, i.empresa, i.asignadoA, i.observaciones]
        .filter(Boolean)
        .join(' '),
    buscado,
  )
  return (
    <section aria-label="Equipos">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-medium">
          Equipos{' '}
          <span className="font-normal text-muted-foreground tabular-nums">
            {visibles.length === c.items.length
              ? c.items.length
              : `${visibles.length} de ${c.items.length}`}
          </span>
        </h3>
        {c.items.length > EQUIPOS_A_LA_VISTA && (
          <Input
            type="search"
            aria-label="Buscar en sus equipos"
            placeholder="Etiqueta, serie o persona"
            className="h-8 w-full sm:w-56"
            value={buscado}
            onChange={(e) => setBuscado(e.target.value)}
          />
        )}
      </div>
      {visibles.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {c.items.length ? 'Ningún equipo coincide.' : 'La compra no tiene equipos.'}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {porModelo(visibles).map((g) => (
            <GrupoDeEquipos key={g.modelo} modelo={g.modelo} items={g.items} compra={c} />
          ))}
        </div>
      )}
    </section>
  )
}

/** Los de un modelo: lo que comparten va en la cabecera y cada fila dice solo lo que cambia */
function GrupoDeEquipos({
  modelo,
  items,
  compra,
}: {
  modelo: string
  items: ItemDetalle[]
  compra: DetalleCompra
}) {
  const [todos, setTodos] = useState(false)
  const precio = comun(items.map((i) => precioDe(i, compra)))
  const garantia = comun(items.map((i) => i.garantiaMeses || null))
  const empresa = comun(items.map((i) => i.empresa))
  const textoPrecio = (p: number | null) => (p ? dinero(p, compra.moneda) : 'Sin precio')
  const textoGarantia = (m: number | null) =>
    m ? `${mesesEnTexto(m)} de garantía` : 'Sin garantía'
  const visibles = todos ? items : items.slice(0, EQUIPOS_A_LA_VISTA)
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="border-b bg-muted/50 px-3 py-2">
        <p className="text-sm font-medium">
          {modelo}{' '}
          <span className="font-normal text-muted-foreground tabular-nums">× {items.length}</span>
        </p>
        <p className="text-xs text-pretty text-muted-foreground tabular-nums">
          {[
            precio !== undefined &&
              `${textoPrecio(precio)}${precio && items.length > 1 ? ' cada uno' : ''}${precio && !soloTotal(compra) ? ', sin IGV' : ''}`,
            garantia !== undefined && textoGarantia(garantia),
            empresa !== undefined && (empresa ?? 'Sin empresa'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <ul className="divide-y">
        {visibles.map((i) => {
          const distinto = [
            precio === undefined && textoPrecio(precioDe(i, compra)),
            garantia === undefined && textoGarantia(i.garantiaMeses || null),
            empresa === undefined && (i.empresa ?? 'Sin empresa'),
            i.observaciones,
          ].filter(Boolean)
          const estado = ESTADOS[i.estado as keyof typeof ESTADOS]?.nombre
          return (
            <li
              key={i.equipoId}
              className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2"
            >
              <span className="min-w-0 flex-1 basis-44 text-sm">
                {i.etiqueta ? <EtiquetaDeEquipo etiqueta={i.etiqueta} /> : 'Equipo eliminado'}
                {i.numeroSerie && (
                  <span className="ml-2 text-xs text-muted-foreground">{i.numeroSerie}</span>
                )}
                {distinto.length > 0 && (
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {distinto.join(' · ')}
                  </span>
                )}
              </span>
              {i.reclamoAbierto ? (
                <Marca tono="pronto">En garantía</Marca>
              ) : (
                i.reclamosGarantia > 0 && (
                  <Marca tono="neutro">
                    {i.reclamosGarantia} {i.reclamosGarantia === 1 ? 'reclamo' : 'reclamos'}
                  </Marca>
                )
              )}
              <span className="text-xs text-muted-foreground">{i.asignadoA ?? estado}</span>
            </li>
          )
        })}
      </ul>
      {items.length > visibles.length && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full rounded-none border-t"
          onClick={() => setTodos(true)}
        >
          Ver los {items.length - visibles.length} restantes
        </Button>
      )}
    </div>
  )
}
