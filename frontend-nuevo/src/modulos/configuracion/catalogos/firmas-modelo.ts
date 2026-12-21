/** Un técnico de TI con su firma vigente (FirmaUsuarioController.Tecnico) */
export interface TecnicoTi {
  userId: number
  nombre: string
  correo: string | null
  cargo: string | null
  /** null: no tiene firma */
  firmaId: number | null
  /** La usan sus actas e informes */
  activa: boolean
}

/** Una firma registrada (FirmaUsuarioController.FilaFirma) */
export interface FilaFirma {
  id: number
  userId: number
  usuario: string | null
  usuarioCorreo: string | null
  nombreMostrar: string
  cargo: string | null
  emailContacto: string | null
  notas: string | null
  activo: boolean
  creadoPor: string | null
  creadoEn: string | null
}

export const estadoDeFirma = (t: TecnicoTi): 'activa' | 'inactiva' | 'sin' =>
  t.firmaId == null ? 'sin' : t.activa ? 'activa' : 'inactiva'
