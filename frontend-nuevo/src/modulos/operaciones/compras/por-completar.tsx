import { useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Buscador } from '@/compartido/bandeja'
import { useGuardar } from '@/compartido/guardar'
import { CuadroDeEquipo } from '@/compartido/icono-equipo'
import { FormularioDePanel } from '@/compartido/panel'
import { filtrar } from '@/modulos/inventario/calidad/modelo'
import { api } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import {
  agruparPendientes,
  compraParaEnviar,
  compraVacia,
  conCambios,
  faltaEnCompra,
  useContratos,
  type EquipoPendiente,
  type GrupoPendiente,
} from './compra-de-equipos'
import { CamposDeCompra, Modalidad } from './datos-compra'
import { aNumero, API_COMPRAS } from './modelo'

const cuantos = (n: number) => `${n} ${n === 1 ? 'equipo' : 'equipos'}`

const nombresDe = (equipos: EquipoPendiente[]) =>
  [...new Set(equipos.map((e) => e.modelo ?? e.tipo ?? 'Sin modelo'))].join(', ')

/** Los equipos a los que les falta su compra o su alquiler; al elegir un grupo se llenan sus datos aquí mismo */
export function PorCompletar({
  equipos,
  alCambiar,
  alTerminar,
}: {
  equipos: EquipoPendiente[]
  /** Hay algo escrito sin guardar */
  alCambiar: () => void
  /** Con la compra guardada (null: sin guardar) */
  alTerminar: (id: number | null) => void
}) {
  const [elegido, setElegido] = useState<GrupoPendiente | null>(null)
  if (elegido)
    return (
      <CompletarCompra
        equipos={elegido.equipos}
        alCambiar={alCambiar}
        alVolver={() => setElegido(null)}
        alGuardar={alTerminar}
      />
    )

  const grupos = agruparPendientes(equipos)
  const secciones = [
    { titulo: 'Para completar', grupos: grupos.filter((g) => g.equipos[0].desde) },
    { titulo: 'Anteriores', grupos: grupos.filter((g) => !g.equipos[0].desde) },
  ].filter((s) => s.grupos.length)

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle>Equipos por completar</SheetTitle>
        <SheetDescription>No tienen registrada su compra ni su alquiler.</SheetDescription>
      </SheetHeader>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-4">
        {secciones.map((s) => (
          <section key={s.titulo} aria-label={s.titulo} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{s.titulo}</h3>
            <ul className="divide-y overflow-hidden rounded-lg border">
              {s.grupos.map((g) => {
                const primero = g.equipos[0]
                return (
                  <li key={g.clave}>
                    <button
                      type="button"
                      onClick={() => setElegido(g)}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted"
                    >
                      <CuadroDeEquipo tipo={primero.tipo} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">
                          {primero.desde
                            ? `${cuantos(g.equipos.length)}: ${nombresDe(g.equipos)}`
                            : `${cuantos(g.equipos.length)} de ${primero.empresa}`}
                        </span>
                        {primero.desde && (
                          <span className="block text-xs text-pretty text-muted-foreground">
                            {primero.empresa}, {fecha(primero.desde)}
                            {primero.registradoPor && `, por ${primero.registradoPor}`}
                          </span>
                        )}
                      </span>
                      <Modalidad alquiler={primero.alquiler} />
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        {!secciones.length && (
          <p className="text-sm text-muted-foreground">Todos los equipos tienen su compra.</p>
        )}
      </div>
    </>
  )
}

/** Los datos de la compra o el alquiler de esos equipos; se desmarcan los que son de otra factura */
function CompletarCompra({
  equipos,
  alCambiar,
  alVolver,
  alGuardar,
}: {
  equipos: EquipoPendiente[]
  alCambiar: () => void
  alVolver: () => void
  alGuardar: (id: number) => void
}) {
  const { puede } = useSesion()
  // Los registrados juntos suelen ser una sola factura; de los antiguos, se eligen
  const [marcados, setMarcados] = useState(
    () => new Set(equipos[0].desde ? equipos.map((e) => e.id) : []),
  )
  const [buscado, setBuscado] = useState('')
  const buscador = useRef<HTMLInputElement>(null)
  const [datos, setDatos] = useState(compraVacia)
  const [precios, setPrecios] = useState<Record<string, string>>({})
  const { guardando, errores, setErrores, guardar } = useGuardar('compras', 'equipos')
  const { alquiler, empresa, empresaId } = equipos[0]
  const { contratos, contrato, cargando } = useContratos(
    String(empresaId),
    alquiler,
    datos.contrato,
  )

  const visibles = filtrar(
    equipos,
    (e) => `${e.etiqueta} ${e.numeroSerie ?? ''} ${e.modelo ?? ''}`,
    buscado,
  )
  const elegidos = equipos.filter((e) => marcados.has(e.id))
  const claveDe = (e: EquipoPendiente) => String(e.modeloId ?? 'sin-modelo')
  const modelos = [...new Set(elegidos.map(claveDe))].map((clave) => {
    const suyos = elegidos.filter((e) => claveDe(e) === clave)
    return {
      clave,
      nombre: nombresDe(suyos),
      cantidad: suyos.length,
      precio: precios[clave] ?? '',
    }
  })
  const todosVisibles = visibles.length > 0 && visibles.every((e) => marcados.has(e.id))
  const marcar = (ids: number[], si: boolean) => {
    alCambiar()
    setErrores({})
    setMarcados((previos) => {
      const nuevos = new Set(previos)
      for (const id of ids) {
        if (si) nuevos.add(id)
        else nuevos.delete(id)
      }
      return nuevos
    })
  }

  // Un contrato existente se edita; una compra o un contrato nuevo se crea
  const permitido = puede(contrato ? 'operaciones.compras.editar' : 'operaciones.compras.crear')

  const enviar = async () => {
    const faltan = faltaEnCompra(datos, alquiler, contrato, modelos)
    if (!elegidos.length) faltan.equipos = 'Marca los equipos de esta factura.'
    if (Object.keys(faltan).length) {
      setErrores(faltan)
      return
    }
    const guardado = await guardar(
      () =>
        api.post<{ id: number }>(`${API_COMPRAS}/de-equipos`, {
          compra: compraParaEnviar(datos, alquiler, contrato),
          equipos: elegidos.map((e) => ({ equipoId: e.id, precio: aNumero(precios[claveDe(e)]) })),
        }),
      `${alquiler ? 'Alquiler' : 'Compra'} de ${cuantos(elegidos.length)} registrad${alquiler ? 'o' : 'a'}.`,
    )
    if (guardado) alGuardar(guardado.respuesta.id)
  }

  const deUnEquipo = Object.entries(errores).find(([c]) => /^(items|equipos)(\.|$)/.test(c))?.[1]

  return (
    <FormularioDePanel
      titulo={alquiler ? 'Completar el alquiler' : 'Completar la compra'}
      descripcion={empresa}
      alEnviar={() => void enviar()}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alVolver}>
            Atrás
          </Button>
          <Button type="submit" className="flex-1" disabled={guardando || cargando || !permitido}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </>
      }
    >
      {!permitido && !cargando && (
        <p className="text-sm text-muted-foreground">No tienes permiso para registrar compras.</p>
      )}
      <section aria-label="Equipos" className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-sm font-medium">
            Equipos{' '}
            <span className="font-normal text-muted-foreground tabular-nums">
              {elegidos.length} de {equipos.length}
            </span>
          </h3>
          {equipos.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                marcar(
                  visibles.map((e) => e.id),
                  !todosVisibles,
                )
              }
            >
              {todosVisibles ? 'Quitar todos' : 'Marcar todos'}
            </Button>
          )}
        </div>
        {equipos.length > 8 && (
          <Buscador
            ref={buscador}
            etiqueta="Buscar equipos"
            ejemplo="Etiqueta, serie o modelo"
            valor={buscado}
            alCambiar={setBuscado}
          />
        )}
        <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border">
          {visibles.map((e) => (
            <li key={e.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/60">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={marcados.has(e.id)}
                  onChange={(evento) => marcar([e.id], evento.target.checked)}
                />
                <span className="font-mono text-xs font-medium">{e.etiqueta}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {[e.modelo ?? e.tipo, e.numeroSerie].filter(Boolean).join(', ')}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {deUnEquipo && (
          <p role="alert" className="text-sm text-destructive">
            {deUnEquipo}
          </p>
        )}
      </section>
      <CamposDeCompra
        alquiler={alquiler}
        datos={datos}
        alCambiar={(cambios) => {
          alCambiar()
          setErrores({})
          setDatos((p) => conCambios(p, cambios))
        }}
        modelos={modelos}
        alPrecio={(clave, precio) => {
          alCambiar()
          setErrores({})
          setPrecios((p) => ({ ...p, [clave]: precio }))
        }}
        contratos={contratos}
        contrato={contrato}
        errores={errores}
      />
    </FormularioDePanel>
  )
}
