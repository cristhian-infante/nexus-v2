import { Input } from '@/components/ui/input'
import { Campo, Opciones } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { TIPOS_DE_ENTREGA, type Moneda } from '@/modulos/inventario/calidad/modelo'
import type { EntregaEditada } from './entrega'

export function CampoPrecio({
  monto,
  moneda,
  alCambiar,
  etiqueta = 'Precio si se pierde (opcional)',
  ayuda,
  error,
}: {
  monto: string
  moneda: Moneda
  alCambiar: (monto: string, moneda: Moneda) => void
  etiqueta?: string
  ayuda?: string
  error?: string
}) {
  return (
    <Campo etiqueta={etiqueta} htmlFor="acta-precio" ayuda={ayuda} error={error}>
      <div className="flex gap-2">
        <Seleccion
          aria-label="Moneda"
          className="w-20"
          valor={moneda}
          alCambiar={(m) => alCambiar(monto, m as Moneda)}
          opciones={[
            { valor: 'PEN', titulo: 'S/' },
            { valor: 'USD', titulo: 'US$' },
          ]}
        />
        <Input
          id="acta-precio"
          type="number"
          min="0"
          step="0.01"
          className="flex-1 tabular-nums"
          value={monto}
          aria-invalid={!!error || undefined}
          onChange={(e) => alCambiar(e.target.value, moneda)}
        />
      </div>
    </Campo>
  )
}

/** Lo que se captura al asignar y sale en el acta de entrega: al generarla o al corregirla antes de la firma */
export function CamposDeEntrega({
  valor,
  alCambiar,
  esComputo,
  errores,
  ayudaPrecio,
}: {
  valor: EntregaEditada
  alCambiar: (valor: EntregaEditada) => void
  /** Solo las computadoras llevan nombre y usuario de la PC */
  esComputo: boolean
  errores: Record<string, string>
  ayudaPrecio?: string
}) {
  const poner = (cambios: Partial<EntregaEditada>) => alCambiar({ ...valor, ...cambios })
  return (
    <>
      <Campo etiqueta="Tipo de entrega" htmlFor="acta-tipo" error={errores.tipoAsignacion}>
        <Seleccion
          id="acta-tipo"
          valor={valor.tipo}
          alCambiar={(tipo) => poner({ tipo })}
          opciones={TIPOS_DE_ENTREGA}
        />
      </Campo>
      <CampoPrecio
        monto={valor.monto}
        moneda={valor.moneda}
        ayuda={ayudaPrecio}
        error={errores.precioReposicion}
        alCambiar={(monto, moneda) => poner({ monto, moneda })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Entregado el" htmlFor="acta-fecha" error={errores.fechaAsignacion}>
          <Input
            id="acta-fecha"
            type="datetime-local"
            value={valor.fechaAsignacion}
            onChange={(e) => poner({ fechaAsignacion: e.target.value })}
          />
        </Campo>
        <Campo
          etiqueta="Lo devolverá el (opcional)"
          htmlFor="acta-devolucion"
          error={errores.fechaDevolucionEstimada}
        >
          <Input
            id="acta-devolucion"
            type="date"
            value={valor.devolucion}
            onChange={(e) => poner({ devolucion: e.target.value })}
          />
        </Campo>
      </div>
      <Campo etiqueta="Se entregó" error={errores.condicionEquipo}>
        <Opciones
          nombre="acta-condicion"
          valor={valor.condicion}
          alElegir={(condicion) => poner({ condicion })}
          opciones={[
            { valor: 'NUEVO', titulo: 'Nuevo' },
            { valor: 'USADO', titulo: 'Usado' },
          ]}
        />
      </Campo>
      <Campo
        etiqueta="Accesorios"
        htmlFor="acta-accesorios"
        ayuda="Separados por comas"
        error={errores.accesoriosEntregados}
      >
        <Input
          id="acta-accesorios"
          value={valor.accesorios}
          placeholder="Cargador, mouse"
          onChange={(e) => poner({ accesorios: e.target.value })}
        />
      </Campo>
      {esComputo && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Nombre de la PC" htmlFor="acta-pc" error={errores.nombrePc}>
            <Input
              id="acta-pc"
              value={valor.nombrePc}
              onChange={(e) => poner({ nombrePc: e.target.value })}
            />
          </Campo>
          <Campo
            etiqueta="Usuario de la PC"
            htmlFor="acta-usuario-pc"
            error={errores.nombreUsuarioPc}
          >
            <Input
              id="acta-usuario-pc"
              value={valor.nombreUsuarioPc}
              onChange={(e) => poner({ nombreUsuarioPc: e.target.value })}
            />
          </Campo>
        </div>
      )}
    </>
  )
}
