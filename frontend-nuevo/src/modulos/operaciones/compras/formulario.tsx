import { useDeferredValue, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileText, Link2, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Textarea } from '@/components/ui/textarea'
import { hoyLocal } from '@/compartido/formulario'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel, Opciones } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import {
  nombreDeDocumento,
  VisorDocumento,
  type DocumentoAbierto,
} from '@/compartido/visor-documento'
import { dinero, filtrar } from '@/modulos/inventario/calidad/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import {
  aNumero,
  API_COMPRAS,
  IGV,
  itemParaGuardar,
  precioDe,
  redondear,
  sinProveedor,
  soloTotal,
  sumar,
  type DetalleCompra,
  type EquipoComprable,
  type ItemEnFormulario,
  type Moneda,
  type TipoCompra,
} from './modelo'
import { EntradaProveedor, SubirPdf } from './piezas'

const FILAS_A_LA_VISTA = 20

const alTexto = (n: number | null) => (n === null ? '' : String(n))

const igvPropuesto = (subtotal: string) => {
  const monto = aNumero(subtotal)
  return monto === null ? '' : String(redondear(monto * IGV))
}

/** Registrar o editar una compra o alquiler, con sus equipos y documentos */
export function FormularioCompra({
  compra,
  proveedores,
  alCambiar,
  alTerminar,
}: {
  /** Null: una nueva */
  compra: DetalleCompra | null
  proveedores: string[]
  /** Hay algo escrito sin guardar (para preguntar antes de cerrar) */
  alCambiar: () => void
  alTerminar: (id: number | null) => void
}) {
  const pendiente = !!compra && sinProveedor(compra)
  // Sin subtotal ni IGV: se parte del total, con IGV 0, para que al guardar no cambie
  const sinSeparar = !!compra && soloTotal(compra)
  const [datos, setDatos] = useState({
    numeroDocumento: compra?.numeroDocumento ?? '',
    fechaCompra: compra?.fechaCompra ?? hoyLocal(),
    proveedor: compra && !pendiente ? compra.proveedor : '',
    proveedorContacto: compra?.proveedorContacto ?? '',
    proveedorTelefono: compra?.proveedorTelefono ?? '',
    tipoCompra: compra?.tipoCompra ?? ('COMPRA' as TipoCompra),
    moneda: compra?.moneda ?? ('PEN' as Moneda),
    subtotal: alTexto((sinSeparar ? compra.total : compra?.subtotal) ?? null),
    igv: sinSeparar ? '0' : alTexto(compra?.igv ?? null),
    condicionesGarantia: compra?.condicionesGarantia ?? '',
  })
  // El IGV sigue al subtotal (18 %) hasta que se escribe otro
  const [igvPropio, setIgvPropio] = useState(
    () =>
      sinSeparar || (!!compra && alTexto(compra.igv) !== igvPropuesto(alTexto(compra.subtotal))),
  )
  const [documentos, setDocumentos] = useState(compra?.documentos ?? [])
  const [items, setItems] = useState<ItemEnFormulario[]>(() =>
    (compra?.items ?? []).map((i) => ({
      equipoId: i.equipoId,
      etiqueta: i.etiqueta ?? '—',
      equipo: i.equipo,
      numeroSerie: i.numeroSerie,
      empresaId: i.empresaId,
      precio: alTexto(precioDe(i, compra!)),
      garantia: alTexto(i.garantiaMeses),
      observaciones: i.observaciones ?? '',
      original: {
        precioCompraSoles: i.precioCompraSoles,
        precioCompraDolares: i.precioCompraDolares,
        precioAlquilerSoles: i.precioAlquilerSoles,
        precioAlquilerDolares: i.precioAlquilerDolares,
      },
    })),
  )
  const { guardando, errores, guardar } = useGuardar('compras', 'equipos')

  const cambiar = (cambios: Partial<typeof datos>) => {
    alCambiar()
    setDatos((d) => ({ ...d, ...cambios }))
  }
  const cambiarItems = (nuevos: (previos: ItemEnFormulario[]) => ItemEnFormulario[]) => {
    alCambiar()
    setItems(nuevos)
  }
  const cambiarDocumentos = (nuevos: (previos: string[]) => string[]) => {
    alCambiar()
    setDocumentos(nuevos)
  }
  const ponerSubtotal = (subtotal: string) =>
    cambiar({ subtotal, ...(!igvPropio && { igv: igvPropuesto(subtotal) }) })

  const subtotal = aNumero(datos.subtotal) ?? 0
  const suma = sumar(items.map((i) => aNumero(i.precio)))
  const total = redondear(subtotal + (aNumero(datos.igv) ?? 0))

  const enviar = async () => {
    const igualQueAntes =
      !!compra && compra.tipoCompra === datos.tipoCompra && compra.moneda === datos.moneda
    const envio = {
      ...datos,
      // Una compra antigua puede seguir sin proveedor mientras se corrige lo demás
      proveedor: datos.proveedor.trim() || (pendiente ? compra.proveedor : ''),
      subtotal: aNumero(datos.subtotal),
      igv: aNumero(datos.igv),
      documentos,
      items: items.map((i) => itemParaGuardar(i, datos.tipoCompra, datos.moneda, igualQueAntes)),
    }
    const listo = await guardar(
      () =>
        compra
          ? api.put<{ id: number }>(`${API_COMPRAS}/${compra.id}`, envio)
          : api.post<{ id: number }>(API_COMPRAS, envio),
      compra ? 'Compra actualizada.' : 'Compra registrada.',
    )
    if (listo) alTerminar(listo.respuesta.id)
  }

  return (
    <FormularioDePanel
      titulo={compra ? `Editar ${compra.numeroDocumento}` : 'Nueva compra'}
      descripcion={
        sinSeparar
          ? 'Sus equipos suman el total registrado, sin separar el IGV.'
          : 'Los precios de los equipos van sin IGV, como en la factura.'
      }
      alEnviar={() => void enviar()}
      pie={
        <>
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={guardando}
            onClick={() => alTerminar(null)}
          >
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={guardando}>
            {guardando ? 'Guardando…' : compra ? 'Guardar cambios' : 'Registrar compra'}
          </Button>
        </>
      }
    >
      <Opciones
        nombre="tipo-compra"
        valor={datos.tipoCompra}
        opciones={[
          { valor: 'COMPRA', titulo: 'Compra' },
          { valor: 'ALQUILER', titulo: 'Alquiler' },
        ]}
        alElegir={(tipoCompra) => cambiar({ tipoCompra })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          etiqueta="N.º de documento"
          htmlFor="compra-numero"
          error={errores.numeroDocumento}
          ayuda="El de la factura u orden de compra."
        >
          <Input
            id="compra-numero"
            autoComplete="off"
            maxLength={255}
            value={datos.numeroDocumento}
            aria-invalid={!!errores.numeroDocumento || undefined}
            onChange={(e) => cambiar({ numeroDocumento: e.target.value })}
          />
        </Campo>
        <Campo etiqueta="Fecha" htmlFor="compra-fecha" error={errores.fechaCompra}>
          <Input
            id="compra-fecha"
            type="date"
            value={datos.fechaCompra}
            aria-invalid={!!errores.fechaCompra || undefined}
            onChange={(e) => cambiar({ fechaCompra: e.target.value })}
          />
        </Campo>
      </div>
      <Campo
        etiqueta="Proveedor"
        htmlFor="compra-proveedor"
        error={errores.proveedor}
        ayuda={pendiente ? 'Aún no lo tiene: puedes dejarlo vacío por ahora.' : undefined}
      >
        <EntradaProveedor
          id="compra-proveedor"
          valor={datos.proveedor}
          alCambiar={(proveedor) => cambiar({ proveedor })}
          proveedores={proveedores}
          invalido={!!errores.proveedor}
        />
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Contacto (opcional)" htmlFor="compra-contacto">
          <Input
            id="compra-contacto"
            maxLength={255}
            value={datos.proveedorContacto}
            onChange={(e) => cambiar({ proveedorContacto: e.target.value })}
          />
        </Campo>
        <Campo
          etiqueta="Teléfono (opcional)"
          htmlFor="compra-telefono"
          error={errores.proveedorTelefono}
        >
          <Input
            id="compra-telefono"
            inputMode="tel"
            maxLength={50}
            value={datos.proveedorTelefono}
            onChange={(e) => cambiar({ proveedorTelefono: e.target.value })}
          />
        </Campo>
      </div>

      <Equipos
        items={items}
        compraId={compra?.id ?? null}
        moneda={datos.moneda}
        sinSeparar={sinSeparar}
        errores={errores}
        alCambiar={cambiarItems}
      />

      <div className="grid items-start gap-4 sm:grid-cols-3">
        <Campo etiqueta="Moneda" htmlFor="compra-moneda" error={errores.moneda}>
          <Seleccion
            id="compra-moneda"
            valor={datos.moneda}
            alCambiar={(moneda) => cambiar({ moneda: moneda as Moneda })}
            opciones={[
              { valor: 'PEN', titulo: 'Soles (S/)' },
              { valor: 'USD', titulo: 'Dólares (US$)' },
            ]}
          />
        </Campo>
        <Campo
          etiqueta="Subtotal"
          htmlFor="compra-subtotal"
          error={errores.subtotal}
          ayuda={
            suma > 0 && suma !== subtotal ? (
              <button
                type="button"
                className="text-left underline underline-offset-2 hover:text-foreground"
                onClick={() => ponerSubtotal(String(suma))}
              >
                Usar lo que suman los equipos: {dinero(suma, datos.moneda)}
              </button>
            ) : undefined
          }
        >
          <Input
            id="compra-subtotal"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={datos.subtotal}
            onChange={(e) => ponerSubtotal(e.target.value)}
          />
        </Campo>
        <Campo
          etiqueta="IGV"
          htmlFor="compra-igv"
          error={errores.igv}
          ayuda={
            igvPropio ? (
              <button
                type="button"
                className="text-left underline underline-offset-2 hover:text-foreground"
                onClick={() => {
                  setIgvPropio(false)
                  cambiar({ igv: igvPropuesto(datos.subtotal) })
                }}
              >
                Volver al 18 %
              </button>
            ) : (
              '18 % del subtotal; puedes cambiarlo.'
            )
          }
        >
          <Input
            id="compra-igv"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={datos.igv}
            onChange={(e) => {
              setIgvPropio(true)
              cambiar({ igv: e.target.value })
            }}
          />
        </Campo>
      </div>
      {sinSeparar && (
        <p className="text-sm text-pretty text-muted-foreground">
          Esta compra llegó solo con su total ({dinero(compra.total ?? 0, compra.moneda)}). Si
          tienes la factura a la mano, separa aquí el subtotal y el IGV.
        </p>
      )}
      <p className="flex items-baseline justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm">
        Total con IGV
        <span className="text-lg font-semibold tabular-nums">{dinero(total, datos.moneda)}</span>
      </p>
      {suma > subtotal && subtotal > 0 && (
        <p className="-mt-2 text-sm text-destructive">
          Los equipos suman {dinero(redondear(suma - subtotal), datos.moneda)} más que el subtotal:
          corrige los precios o el subtotal.
        </p>
      )}

      <Documentos
        documentos={documentos}
        error={errores.documentos}
        alCambiar={cambiarDocumentos}
      />

      <Campo etiqueta="Condiciones de la garantía (opcional)" htmlFor="compra-condiciones">
        <Textarea
          id="compra-condiciones"
          rows={2}
          value={datos.condicionesGarantia}
          onChange={(e) => cambiar({ condicionesGarantia: e.target.value })}
        />
      </Campo>
    </FormularioDePanel>
  )
}

/** Los equipos de la compra: se agregan buscándolos y el precio se pone a todos o uno por uno */
function Equipos({
  items,
  compraId,
  moneda,
  sinSeparar,
  errores,
  alCambiar,
}: {
  items: ItemEnFormulario[]
  compraId: number | null
  moneda: Moneda
  /** Migrada solo con su total: no se sabe si sus precios llevan IGV */
  sinSeparar: boolean
  errores: Record<string, string>
  alCambiar: (nuevos: (previos: ItemEnFormulario[]) => ItemEnFormulario[]) => void
}) {
  const empresas = useQuery({
    queryKey: ['compras', 'empresas'],
    queryFn: () => api.get<{ id: number; nombre: string }[]>(`${API_COMPRAS}/empresas`),
    staleTime: 5 * 60_000,
  })
  const [bloque, setBloque] = useState({ precio: '', garantia: '', empresa: '' })
  const [buscado, setBuscado] = useState('')
  const [tope, setTope] = useState(FILAS_A_LA_VISTA)

  const opcionesEmpresa = (empresas.data ?? []).map((e) => ({
    valor: String(e.id),
    titulo: e.nombre,
  }))
  const erroresDe = (indice: number) =>
    Object.entries(errores)
      .filter(([campo]) => campo === `items.${indice}` || campo.startsWith(`items.${indice}.`))
      .map(([, mensaje]) => mensaje)
  const conError = items.filter((_, i) => erroresDe(i).length > 0).length
  const filas = filtrar(
    items.map((item, indice) => ({ item, indice, errores: erroresDe(indice) })),
    ({ item }) => `${item.etiqueta} ${item.numeroSerie ?? ''} ${item.equipo ?? ''}`,
    buscado,
    // Los que hay que corregir, primero
  ).sort((a, b) => Number(b.errores.length > 0) - Number(a.errores.length > 0))

  const cambiarUno = (indice: number, cambios: Partial<ItemEnFormulario>) =>
    alCambiar((previos) => previos.map((i, n) => (n === indice ? { ...i, ...cambios } : i)))

  const aplicar = () => {
    const destino = new Set(filas.map((f) => f.indice))
    alCambiar((previos) =>
      previos.map((i, n) =>
        destino.has(n)
          ? {
              ...i,
              ...(bloque.precio && { precio: bloque.precio }),
              ...(bloque.garantia && { garantia: bloque.garantia }),
              ...(bloque.empresa && { empresaId: Number(bloque.empresa) }),
            }
          : i,
      ),
    )
    toast.success(
      `Aplicado a ${destino.size === 1 ? '1 equipo' : `${destino.size} equipos`}; falta guardar.`,
    )
    setBloque({ precio: '', garantia: '', empresa: '' })
  }

  return (
    <section aria-label="Equipos de la compra" className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">
        Equipos{' '}
        <span className="font-normal text-muted-foreground tabular-nums">{items.length || ''}</span>
      </h3>
      <AgregarEquipos
        elegidos={items}
        compraId={compraId}
        alCambiar={(equipos, agregar) =>
          alCambiar((previos) => {
            const ids = new Set(equipos.map((e) => e.id))
            if (!agregar) return previos.filter((i) => !ids.has(i.equipoId))
            const nuevos = equipos.filter((e) => !previos.some((i) => i.equipoId === e.id))
            return [
              ...previos,
              ...nuevos.map((e) => {
                // Con otro del mismo modelo, empieza con su precio y su garantía
                const igual = previos.find((i) => i.equipo && i.equipo === e.descripcion)
                return {
                  equipoId: e.id,
                  etiqueta: e.etiqueta,
                  equipo: e.descripcion,
                  numeroSerie: e.numeroSerie,
                  empresaId: e.empresaId ?? igual?.empresaId ?? null,
                  precio: igual?.precio ?? '',
                  garantia: igual?.garantia ?? '',
                  observaciones: '',
                  original: null,
                }
              }),
            ]
          })
        }
      />
      {errores.items && <p className="text-sm text-destructive">{errores.items}</p>}
      {conError > 0 && (
        <p className="text-sm text-destructive">
          {conError === 1 ? 'Hay 1 equipo' : `Hay ${conError} equipos`} por corregir.
        </p>
      )}

      {items.length > 1 && (
        <fieldset className="grid items-end gap-2 rounded-lg bg-muted/50 p-3 sm:grid-cols-[1fr_1fr_1.6fr_auto]">
          <legend className="sr-only">Poner lo mismo a varios equipos</legend>
          <Campo etiqueta={sinSeparar ? 'Precio' : 'Precio sin IGV'} htmlFor="bloque-precio">
            <Input
              id="bloque-precio"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              placeholder="Sin cambiar"
              className="bg-background"
              value={bloque.precio}
              onChange={(e) => setBloque({ ...bloque, precio: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Garantía (meses)" htmlFor="bloque-garantia">
            <Input
              id="bloque-garantia"
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="Sin cambiar"
              className="bg-background"
              value={bloque.garantia}
              onChange={(e) => setBloque({ ...bloque, garantia: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Empresa" htmlFor="bloque-empresa">
            <Seleccion
              id="bloque-empresa"
              className="bg-background"
              placeholder="Sin cambiar"
              valor={bloque.empresa}
              alCambiar={(empresa) => setBloque({ ...bloque, empresa })}
              opciones={opcionesEmpresa}
            />
          </Campo>
          <Button
            type="button"
            variant="outline"
            disabled={!(bloque.precio || bloque.garantia || bloque.empresa) || !filas.length}
            onClick={aplicar}
          >
            {buscado.trim() ? `Poner a los ${filas.length}` : 'Poner a todos'}
          </Button>
        </fieldset>
      )}

      {items.length > 5 && (
        <Input
          type="search"
          aria-label="Buscar entre los agregados"
          placeholder="Buscar entre los agregados: etiqueta, serie o modelo"
          value={buscado}
          onChange={(e) => setBuscado(e.target.value)}
        />
      )}
      {items.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {filas.slice(0, tope).map(({ item, indice, errores: suyos }) => (
            <li key={item.equipoId} className="flex flex-col gap-2 px-3 py-2.5">
              <div className="flex items-start gap-2">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium">{item.etiqueta}</span>
                  <span className="block text-xs text-muted-foreground">
                    {[item.equipo, item.numeroSerie].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={`Quitar ${item.etiqueta}`}
                  onClick={() => alCambiar((previos) => previos.filter((_, n) => n !== indice))}
                >
                  <X aria-hidden />
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1.6fr]">
                <InputGroup className="h-8">
                  <InputGroupAddon>{moneda === 'USD' ? 'US$' : 'S/'}</InputGroupAddon>
                  <InputGroupInput
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    placeholder="Precio"
                    aria-label={`Precio de ${item.etiqueta}`}
                    value={item.precio}
                    onChange={(e) => cambiarUno(indice, { precio: e.target.value })}
                  />
                </InputGroup>
                <InputGroup className="h-8">
                  <InputGroupInput
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder="Garantía"
                    aria-label={`Meses de garantía de ${item.etiqueta}`}
                    value={item.garantia}
                    onChange={(e) => cambiarUno(indice, { garantia: e.target.value })}
                  />
                  <InputGroupAddon align="inline-end">meses</InputGroupAddon>
                </InputGroup>
                <Seleccion
                  tamano="sm"
                  aria-label={`Empresa de ${item.etiqueta}`}
                  placeholder="Empresa"
                  valor={item.empresaId ? String(item.empresaId) : ''}
                  alCambiar={(empresa) => cambiarUno(indice, { empresaId: Number(empresa) })}
                  opciones={opcionesEmpresa}
                />
              </div>
              <Input
                aria-label={`Observaciones de ${item.etiqueta}`}
                placeholder="Observaciones (opcional)"
                className="h-8"
                value={item.observaciones}
                onChange={(e) => cambiarUno(indice, { observaciones: e.target.value })}
              />
              {suyos.map((mensaje) => (
                <p key={mensaje} className="text-sm text-destructive">
                  {mensaje}
                </p>
              ))}
            </li>
          ))}
          {filas.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">Ninguno coincide.</li>
          )}
        </ul>
      )}
      {filas.length > tope && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setTope(tope + FILAS_A_LA_VISTA)}
        >
          Mostrar más ({filas.length - tope})
        </Button>
      )}
    </section>
  )
}

/** Buscar equipos que no están en otra compra: marcarlos los agrega */
function AgregarEquipos({
  elegidos,
  compraId,
  alCambiar,
}: {
  elegidos: ItemEnFormulario[]
  compraId: number | null
  alCambiar: (equipos: EquipoComprable[], agregar: boolean) => void
}) {
  const [texto, setTexto] = useState('')
  const [buscado, setBuscado] = useState('')
  useEffect(() => {
    const espera = setTimeout(() => setBuscado(texto.trim()), 250)
    return () => clearTimeout(espera)
  }, [texto])
  const pedido = useDeferredValue(buscado)
  const encontrados = useQuery({
    queryKey: ['compras', 'comprables', compraId, pedido],
    queryFn: () =>
      api.get<EquipoComprable[]>(`${API_COMPRAS}/equipos`, { buscar: pedido, compraId }),
    enabled: pedido.length >= 2,
  })
  const ids = new Set(elegidos.map((i) => i.equipoId))
  const lista = pedido.length >= 2 ? encontrados.data : undefined
  const sinAgregar = lista?.filter((e) => !ids.has(e.id)) ?? []
  return (
    <div className="flex flex-col gap-1.5">
      <InputGroup>
        <InputGroupAddon>
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          autoComplete="off"
          aria-label="Agregar equipos"
          placeholder="Agregar equipos: etiqueta, serie o modelo"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            // Enter busca: no envía la compra a medio llenar
            if (e.key === 'Enter') e.preventDefault()
          }}
        />
      </InputGroup>
      {encontrados.isError && (
        <p role="alert" className="text-sm text-destructive">
          {ErrorApi.desde(encontrados.error).message}
        </p>
      )}
      {lista &&
        (lista.length === 0 ? (
          <p className="text-xs text-pretty text-muted-foreground">
            Ninguno sin compra coincide. Los que ya están en otra compra no aparecen.
          </p>
        ) : (
          <div className="rounded-lg border">
            <div className="flex items-center gap-2 border-b px-3 py-1.5 text-xs text-muted-foreground">
              <span className="flex-1">
                {lista.length >= 30
                  ? 'Los primeros 30: escribe más para acotar'
                  : `${lista.length} sin compra`}
              </span>
              {sinAgregar.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => alCambiar(sinAgregar, true)}
                >
                  Agregar los {sinAgregar.length}
                </Button>
              )}
            </div>
            <ul className="max-h-56 divide-y overflow-y-auto" aria-label="Equipos encontrados">
              {lista.map((e) => (
                <li key={e.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/60">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={ids.has(e.id)}
                      onChange={(ev) => alCambiar([e], ev.target.checked)}
                    />
                    <span className="min-w-0 text-sm">
                      <span className="block font-medium">{e.etiqueta}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[e.descripcion, e.numeroSerie].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  )
}

/** Los PDF subidos y los enlaces de la compra */
export function Documentos({
  documentos,
  error,
  alCambiar,
}: {
  documentos: string[]
  error?: string
  alCambiar: (nuevos: (previos: string[]) => string[]) => void
}) {
  const [abierto, setAbierto] = useState<DocumentoAbierto | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const [enlace, setEnlace] = useState<string | null>(null)
  const [problema, setProblema] = useState<string | null>(null)

  const agregar = (nuevo: string) =>
    alCambiar((previos) => (previos.includes(nuevo) ? previos : [...previos, nuevo]))

  const subir = async (archivos: File[]) => {
    setSubiendo(true)
    setProblema(null)
    try {
      for (const archivo of archivos) {
        const envio = new FormData()
        envio.append('archivo', archivo)
        agregar((await api.post<{ url: string }>(`${API_COMPRAS}/archivos`, envio)).url)
      }
    } catch (e) {
      const fallo = ErrorApi.desde(e)
      setProblema(fallo.errores.archivo ?? fallo.message)
    } finally {
      setSubiendo(false)
    }
  }

  const agregarEnlace = () => {
    const limpio = enlace?.trim() ?? ''
    if (!/^https?:\/\/\S+\.\S+/i.test(limpio)) {
      setProblema('Pega el enlace completo, con https://')
      return
    }
    agregar(limpio)
    setEnlace(null)
    setProblema(null)
  }

  return (
    <section aria-label="Documentos de la compra" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-medium">Documentos</h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setEnlace(enlace === null ? '' : null)}
        >
          <Link2 aria-hidden />
          Pegar enlace
        </Button>
        <SubirPdf varios subiendo={subiendo} alElegir={(a) => void subir(a)} />
      </div>
      {enlace !== null && (
        <div className="flex gap-2">
          <Input
            type="url"
            aria-label="Enlace del documento"
            placeholder="https://…"
            value={enlace}
            onChange={(e) => setEnlace(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                agregarEnlace()
              }
            }}
          />
          <Button type="button" variant="outline" onClick={agregarEnlace}>
            Agregar
          </Button>
        </div>
      )}
      {(problema ?? error) && <p className="text-sm text-destructive">{problema ?? error}</p>}
      {documentos.length === 0 ? (
        <p className="text-sm text-muted-foreground">La factura, la orden de compra o la guía.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {documentos.map((d) => (
            <li key={d} className="flex items-center gap-2 px-3 py-1.5">
              <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 text-sm wrap-anywhere">{nombreDeDocumento(d)}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAbierto({ ruta: d, titulo: nombreDeDocumento(d) })}
              >
                Ver
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`Quitar ${nombreDeDocumento(d)}`}
                onClick={() => alCambiar((previos) => previos.filter((p) => p !== d))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <VisorDocumento documento={abierto} alCerrar={() => setAbierto(null)} />
    </section>
  )
}
