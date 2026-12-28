import { useQuery } from '@tanstack/react-query'
import { hoyLocal } from '@/compartido/formulario'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { aNumero, API_COMPRAS, type Moneda } from './modelo'

/** La compra o el alquiler que se llena partiendo de los equipos (al registrarlos o al completarlos después) */
export interface DatosCompra {
  /** '' = el primero de la empresa, si tiene; 'nuevo' = otro contrato */
  contrato: string
  numero: string
  fecha: string
  proveedor: string
  moneda: Moneda
  garantia: string
  documentos: string[]
}

/** Con una función, los cambios parten de lo último (se suben varios PDF seguidos) */
export type CambiosDeCompra =
  Partial<DatosCompra> | ((previos: DatosCompra) => Partial<DatosCompra>)

export const conCambios = (previos: DatosCompra, cambios: CambiosDeCompra): DatosCompra => ({
  ...previos,
  ...(typeof cambios === 'function' ? cambios(previos) : cambios),
})

export const compraVacia = (): DatosCompra => ({
  contrato: '',
  numero: '',
  fecha: hoyLocal(),
  proveedor: '',
  moneda: 'USD',
  garantia: '12',
  documentos: [],
})

export interface Contrato {
  id: number
  numeroDocumento: string
  moneda: Moneda
  equipos: number
}

/** Los equipos de un mismo modelo, que cuestan lo mismo */
export interface ModeloConPrecio {
  clave: string
  nombre: string
  cantidad: number
  precio: string
}

/** Los contratos de la empresa externa y el elegido (null: es uno nuevo) */
export function useContratos(empresaId: string, alquiler: boolean, elegido: string) {
  const { puede } = useSesion()
  const activa = alquiler && !!empresaId && puede('operaciones.compras.editar')
  const consulta = useQuery({
    queryKey: ['compras', 'contratos', empresaId],
    queryFn: () => api.get<Contrato[]>(`${API_COMPRAS}/contratos`, { empresaId }),
    enabled: activa,
  })
  const contratos = activa ? (consulta.data ?? []) : []
  const contrato =
    elegido === 'nuevo'
      ? null
      : (contratos.find((c) => String(c.id) === elegido) ?? contratos[0] ?? null)
  return { contratos, contrato, cargando: activa && consulta.isLoading }
}

/** Lo que falta antes de enviar; los precios van con la clave de su modelo */
export function faltaEnCompra(
  datos: DatosCompra,
  alquiler: boolean,
  contrato: Contrato | null,
  modelos: ModeloConPrecio[],
): Record<string, string> {
  const faltan: Record<string, string> = {}
  if (!contrato) {
    if (!datos.numero.trim())
      faltan.numeroDocumento = alquiler
        ? 'Escribe el número del contrato.'
        : 'Escribe el número de la factura u orden.'
    if (!datos.fecha) faltan.fechaCompra = 'Elige la fecha.'
    if (!alquiler && !datos.proveedor.trim()) faltan.proveedor = 'Escribe el proveedor.'
  }
  const garantia = datos.garantia.trim() === '' ? 0 : Number(datos.garantia)
  if (!alquiler && !(Number.isInteger(garantia) && garantia >= 0 && garantia <= 240))
    faltan.garantiaMeses = 'Entre 0 y 240 meses.'
  for (const m of modelos) {
    if (!((aNumero(m.precio) ?? 0) > 0)) faltan[`precio.${m.clave}`] = 'Escribe el precio.'
  }
  return faltan
}

export const compraParaEnviar = (
  datos: DatosCompra,
  alquiler: boolean,
  contrato: Contrato | null,
) => ({
  documentos: datos.documentos,
  ...(contrato
    ? { compraId: contrato.id }
    : {
        numeroDocumento: datos.numero.trim(),
        fechaCompra: datos.fecha,
        // En un alquiler el proveedor es la empresa dueña: la pone el servidor
        proveedor: alquiler ? null : datos.proveedor.trim(),
        moneda: datos.moneda,
        garantiaMeses: alquiler ? null : aNumero(datos.garantia),
      }),
})

/** Un equipo sin compra ni alquiler registrados (ComprasDeEquipos.Pendiente) */
export interface EquipoPendiente {
  id: number
  etiqueta: string
  numeroSerie: string | null
  modeloId: number | null
  modelo: string | null
  tipo: string | null
  empresaId: number
  empresa: string
  alquiler: boolean
  /** Cuándo se dejó para después; null: uno antiguo, que nunca la tuvo */
  desde: string | null
  registradoPor: string | null
}

export function usePorCompletar(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['compras', 'por-completar'],
    queryFn: () => api.get<EquipoPendiente[]>(`${API_COMPRAS}/por-completar`),
  })
}

export interface GrupoPendiente {
  clave: string
  equipos: EquipoPendiente[]
}

/** Los que se registraron juntos y, de los antiguos, los de cada empresa (primero los que se dejaron para después) */
export function agruparPendientes(equipos: EquipoPendiente[]): GrupoPendiente[] {
  const grupos = new Map<string, EquipoPendiente[]>()
  for (const e of equipos) {
    const clave = `${e.desde ?? 'antes'}-${e.desde ? (e.registradoPor ?? '') : ''}-${e.empresaId}`
    grupos.set(clave, [...(grupos.get(clave) ?? []), e])
  }
  return [...grupos].map(([clave, suyos]) => ({ clave, equipos: suyos }))
}
