import { useQuery } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { dinero } from '@/modulos/inventario/calidad/modelo'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import type { CambiosDeCompra, Contrato, DatosCompra, ModeloConPrecio } from './compra-de-equipos'
import { Documentos } from './formulario'
import {
  aNumero,
  API_COMPRAS,
  IGV,
  proveedoresDe,
  redondear,
  type CompraEnLista,
  type Moneda,
} from './modelo'
import { EntradaProveedor } from './piezas'

/** Compra o Alquiler: lo decide la empresa */
export const Modalidad = ({ alquiler }: { alquiler: boolean }) => (
  <Badge
    variant="outline"
    className={
      alquiler
        ? 'border-transparent bg-amber-500/15 text-amber-900 dark:text-amber-200'
        : 'border-transparent bg-accent text-accent-foreground'
    }
  >
    {alquiler ? 'Alquiler' : 'Compra'}
  </Badge>
)

/** Los campos de la compra (empresa del holding) o del alquiler (empresa externa), con el total calculado */
export function CamposDeCompra({
  alquiler,
  datos,
  alCambiar,
  modelos,
  alPrecio,
  contratos,
  contrato,
  errores,
}: {
  alquiler: boolean
  datos: DatosCompra
  alCambiar: (cambios: CambiosDeCompra) => void
  modelos: ModeloConPrecio[]
  alPrecio: (clave: string, precio: string) => void
  contratos: Contrato[]
  contrato: Contrato | null
  errores: Record<string, string>
}) {
  const { puede } = useSesion()
  // La misma consulta de la lista de Compras: los proveedores ya usados, a un clic
  const compras = useQuery({
    queryKey: ['compras', 'lista'],
    queryFn: () => api.get<CompraEnLista[]>(`${API_COMPRAS}/todas`),
    enabled: !alquiler && puede('operaciones.compras.ver'),
  })
  const moneda = contrato?.moneda ?? datos.moneda
  const subtotal = redondear(
    modelos.reduce((suma, m) => suma + (aNumero(m.precio) ?? 0) * m.cantidad, 0),
  )
  const igv = redondear(subtotal * IGV)

  return (
    <>
      {contratos.length > 0 && (
        <Campo etiqueta="Contrato" htmlFor="compra-contrato" error={errores.compraId}>
          <Seleccion
            id="compra-contrato"
            valor={contrato ? String(contrato.id) : 'nuevo'}
            alCambiar={(valor) => alCambiar({ contrato: valor })}
            opciones={[
              ...contratos.map((c) => ({
                valor: String(c.id),
                titulo: `${c.numeroDocumento}, con ${c.equipos} ${c.equipos === 1 ? 'equipo' : 'equipos'}`,
              })),
              { valor: 'nuevo', titulo: 'Es otro contrato' },
            ]}
          />
        </Campo>
      )}
      {!contrato && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo
            etiqueta={alquiler ? 'N.º de contrato' : 'N.º de factura u orden'}
            htmlFor="compra-numero"
            error={errores.numeroDocumento}
          >
            <Input
              id="compra-numero"
              autoComplete="off"
              maxLength={255}
              value={datos.numero}
              aria-invalid={!!errores.numeroDocumento || undefined}
              onChange={(e) => alCambiar({ numero: e.target.value })}
            />
          </Campo>
          <Campo
            etiqueta={alquiler ? 'Fecha de inicio' : 'Fecha de compra'}
            htmlFor="compra-dia"
            error={errores.fechaCompra}
          >
            <Input
              id="compra-dia"
              type="date"
              value={datos.fecha}
              aria-invalid={!!errores.fechaCompra || undefined}
              onChange={(e) => alCambiar({ fecha: e.target.value })}
            />
          </Campo>
          {!alquiler && (
            <Campo
              etiqueta="Proveedor"
              htmlFor="compra-de"
              error={errores.proveedor}
              className="sm:col-span-2"
            >
              <EntradaProveedor
                id="compra-de"
                valor={datos.proveedor}
                alCambiar={(proveedor) => alCambiar({ proveedor })}
                proveedores={proveedoresDe(compras.data ?? [])}
                invalido={!!errores.proveedor}
              />
            </Campo>
          )}
          <Campo etiqueta="Moneda" htmlFor="compra-en" error={errores.moneda}>
            <Seleccion
              id="compra-en"
              valor={datos.moneda}
              alCambiar={(valor) => alCambiar({ moneda: valor as Moneda })}
              opciones={[
                { valor: 'USD', titulo: 'Dólares' },
                { valor: 'PEN', titulo: 'Soles' },
              ]}
            />
          </Campo>
          {!alquiler && (
            <Campo etiqueta="Garantía (meses)" htmlFor="compra-meses" error={errores.garantiaMeses}>
              <Input
                id="compra-meses"
                type="number"
                inputMode="numeric"
                min={0}
                max={240}
                value={datos.garantia}
                aria-invalid={!!errores.garantiaMeses || undefined}
                onChange={(e) => alCambiar({ garantia: e.target.value })}
              />
            </Campo>
          )}
        </div>
      )}

      <section aria-label="Precios" className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">
          {alquiler ? 'Alquiler' : 'Precio'} de cada equipo, sin IGV
        </h3>
        {modelos.map((m) => (
          <Campo
            key={m.clave}
            etiqueta={
              <span className="flex-1 font-normal">
                {m.nombre}{' '}
                <span className="text-muted-foreground tabular-nums">× {m.cantidad}</span>
              </span>
            }
            htmlFor={`precio-${m.clave}`}
            error={errores[`precio.${m.clave}`]}
          >
            <Input
              id={`precio-${m.clave}`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              className="tabular-nums"
              value={m.precio}
              aria-invalid={!!errores[`precio.${m.clave}`] || undefined}
              onChange={(e) => alPrecio(m.clave, e.target.value)}
            />
          </Campo>
        ))}
        {subtotal > 0 && (
          <dl className="flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-muted px-3 py-2 text-sm tabular-nums">
            {(
              [
                ['Subtotal', subtotal],
                ['IGV', igv],
                ['Total', redondear(subtotal + igv)],
              ] as const
            ).map(([nombre, monto]) => (
              <div key={nombre} className="flex gap-1.5 last:font-medium">
                <dt className="text-muted-foreground">{nombre}</dt>
                <dd>{dinero(monto, moneda)}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <Documentos
        documentos={datos.documentos}
        error={errores.documentos}
        alCambiar={(nuevos) => alCambiar((previos) => ({ documentos: nuevos(previos.documentos) }))}
      />
    </>
  )
}
