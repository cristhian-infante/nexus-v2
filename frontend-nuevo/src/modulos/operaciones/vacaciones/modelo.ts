/** Vacaciones del personal de TI (VacacionController y CalendarioVacacionesController) */
export const API_VACACIONES = '/api/operaciones/vacaciones'

export const PERMISO_VER = 'operaciones.vacaciones.ver'
export const PERMISO_COLABORADOR = 'operaciones.vacaciones.colaborador'

export type EstadoVacacion =
  'creado' | 'por_revisar' | 'pendiente' | 'gozando' | 'gozado' | 'liquidado' | 'anulado' | 'negras'

export interface FilaVacacion {
  id: number
  codigo: string
  estado: EstadoVacacion
  userId: number
  colaborador: string
  documento: string | null
  fechaInicio: string
  fechaFin: string
  dias: number
  observaciones: string | null
  tieneFormato: boolean
  firmado: boolean
  registradoPor: string | null
}

export interface DetalleVacacion {
  vacacion: FilaVacacion
  cargo: string | null
  empresa: string | null
  /** De la observación o de la anulación */
  motivo: string | null
  formatoNombre: string | null
  formatoSubidoAt: string | null
  firmadoPor: string | null
  firmadoAt: string | null
  esMia: boolean
  tengoFirma: boolean
  puedoAprobar: boolean
  aprueba: string | null
}

/** Liquidado y negras ya no se usan: solo se ven en registros antiguos */
export const ESTADOS: Record<EstadoVacacion, { titulo: string; clase: string }> = {
  creado: { titulo: 'Observada', clase: 'bg-muted text-muted-foreground' },
  por_revisar: {
    titulo: 'Por aprobar',
    clase: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  pendiente: { titulo: 'Aprobada', clase: 'bg-sky-500/15 text-sky-800 dark:text-sky-300' },
  gozando: {
    titulo: 'De vacaciones',
    clase: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  },
  gozado: { titulo: 'Gozada', clase: 'bg-muted text-foreground' },
  liquidado: { titulo: 'Liquidada', clase: 'bg-muted text-muted-foreground' },
  anulado: { titulo: 'Anulada', clase: 'bg-destructive/10 text-destructive' },
  negras: { titulo: 'Negras', clase: 'bg-foreground text-background' },
}

export const ESTADOS_DEL_FILTRO: EstadoVacacion[] = [
  'creado',
  'por_revisar',
  'pendiente',
  'gozando',
  'gozado',
  'anulado',
]

export type VistaVacaciones = 'por_aprobar' | 'mias' | 'todas'

export interface BusquedaVacaciones {
  vista?: VistaVacaciones
  /** Las vacaciones abiertas */
  v?: number
  q?: string
  e?: EstadoVacacion
}

const VISTAS: VistaVacaciones[] = ['por_aprobar', 'mias', 'todas']

export function validarBusquedaVacaciones(b: Record<string, unknown>): BusquedaVacaciones {
  const v = Number(b.v)
  return {
    vista: VISTAS.includes(b.vista as VistaVacaciones) ? (b.vista as VistaVacaciones) : undefined,
    v: Number.isInteger(v) && v > 0 ? v : undefined,
    q: b.q != null && String(b.q).trim() ? String(b.q) : undefined,
    e: Object.hasOwn(ESTADOS, String(b.e)) ? (b.e as EstadoVacacion) : undefined,
  }
}

export interface PersonaDelCalendario {
  userId: number
  nombre: string
  diasDelAnio: number
  soyYo: boolean
}

export interface Ausencia {
  /** Null: es de un compañero y no puede abrir su ficha */
  id: number | null
  userId: number
  fechaInicio: string
  fechaFin: string
  dias: number
  estado: EstadoVacacion
}

export interface CalendarioDelEquipo {
  personas: PersonaDelCalendario[]
  vacaciones: Ausencia[]
}

/** aaaa-mm-dd de una fecha local (sin pasar por UTC, que la correría un día) */
export const isoLocal = (f: Date) =>
  `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`

export const enDias = (dias: number) => `${dias} ${dias === 1 ? 'día' : 'días'}`

/** Días calendario, contando el primero y el último; null si falta una fecha o están al revés */
export function diasDelPeriodo(inicio: string, fin: string): number | null {
  const dias =
    Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86_400_000) +
    1
  return Number.isFinite(dias) && dias > 0 ? dias : null
}

export const MAXIMO_DIAS = 60

const MESES = 'ene feb mar abr may jun jul ago set oct nov dic'.split(' ')
export const NOMBRES_DE_MES =
  'Enero Febrero Marzo Abril Mayo Junio Julio Agosto Setiembre Octubre Noviembre Diciembre'.split(
    ' ',
  )

/** "15 al 19 dic" o "29 dic al 2 ene" */
export function rangoCorto(inicio: string, fin: string): string {
  const [, m1, d1] = inicio.split('-').map(Number)
  const [, m2, d2] = fin.split('-').map(Number)
  if (inicio === fin) return `${d1} ${MESES[m1 - 1]}`
  return m1 === m2
    ? `${d1} al ${d2} ${MESES[m2 - 1]}`
    : `${d1} ${MESES[m1 - 1]} al ${d2} ${MESES[m2 - 1]}`
}

export interface Cruce {
  nombre: string
  rango: string
  porAprobar: boolean
}

/** Quién más del equipo sale entre esas fechas: lo aprobado y lo que espera aprobación, no lo observado */
export function crucesCon(
  datos: CalendarioDelEquipo,
  inicio: string,
  fin: string,
  /** De quién son las fechas (nadie se cruza consigo mismo); sin él, las de quien mira */
  excluirUserId?: number,
): Cruce[] {
  const personas = new Map(datos.personas.map((p) => [p.userId, p]))
  return datos.vacaciones
    .filter((a) => a.estado !== 'creado' && a.fechaInicio <= fin && a.fechaFin >= inicio)
    .filter((a) =>
      excluirUserId === undefined ? !personas.get(a.userId)?.soyYo : a.userId !== excluirUserId,
    )
    .map((a) => ({
      nombre: personas.get(a.userId)?.nombre ?? 'Un compañero',
      rango: rangoCorto(a.fechaInicio, a.fechaFin),
      porAprobar: a.estado === 'por_revisar',
    }))
}

export interface Barra {
  ausencia: Ausencia
  /** Columnas del mes: 1 es el primer día */
  desde: number
  hasta: number
  sigueAntes: boolean
  sigueDespues: boolean
}

/** Las barras de cada persona en un mes, cortadas donde empieza y termina el mes */
export function barrasDelMes(datos: CalendarioDelEquipo, mes: Date): Map<number, Barra[]> {
  const primero = isoLocal(new Date(mes.getFullYear(), mes.getMonth(), 1))
  const fin = new Date(mes.getFullYear(), mes.getMonth() + 1, 0)
  const ultimo = isoLocal(fin)
  const barras = new Map<number, Barra[]>()
  for (const a of datos.vacaciones) {
    if (a.fechaFin < primero || a.fechaInicio > ultimo) continue
    const sigueAntes = a.fechaInicio < primero
    const sigueDespues = a.fechaFin > ultimo
    barras.set(a.userId, [
      ...(barras.get(a.userId) ?? []),
      {
        ausencia: a,
        desde: sigueAntes ? 1 : Number(a.fechaInicio.slice(8, 10)),
        hasta: sigueDespues ? fin.getDate() : Number(a.fechaFin.slice(8, 10)),
        sigueAntes,
        sigueDespues,
      },
    ])
  }
  return barras
}
