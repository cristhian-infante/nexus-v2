/** Tipos de la API de usuarios (/api/seguridad/usuarios). */
export const API_USUARIOS = '/api/seguridad/usuarios';

export interface Referencia {
  id: number;
  nombre: string;
}

export interface FilaUsuario {
  id: number;
  nombre: string;
  correo: string | null;
  activo: boolean;
  roles: string[];
  /** Ya entró con Microsoft (tiene su Object ID de Entra) */
  microsoft: boolean;
  creadoPor: string | null;
  creadoEn: string | null;
}

export interface FilaPapeleraUsuario {
  id: number;
  nombre: string;
  correo: string | null;
  eliminadoEn: string;
  eliminadoPor: string | null;
}

export interface PersonaUsuario {
  id: number;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  nombres: string;
  apellidos: string | null;
  correo: string | null;
  empresaId: number | null;
  empresa: string | null;
  sedeId: number | null;
  sede: string | null;
  cargoId: number | null;
  cargo: string | null;
  departamento: string | null;
  ciudad: string | null;
  pais: string | null;
  /** De RR.HH. (solo lectura) */
  supervisor?: string | null;
  gerente?: string | null;
  fechaIngreso?: string | null;
  direccion?: string | null;
}

export interface DetalleUsuario {
  id: number;
  nombre: string;
  correo: string | null;
  activo: boolean;
  microsoft: boolean;
  ultimoLoginMicrosoft: string | null;
  correoVerificadoEn: string | null;
  areaAd: string | null;
  jefeAdNombre: string | null;
  jefeAdCorreo: string | null;
  persona: PersonaUsuario | null;
  roles: Referencia[];
  permisosDirectos: Referencia[];
  /** Todos sus permisos: por roles y directos */
  permisos: string[];
  creadoPor: string | null;
  creadoEn: string | null;
  actualizadoPor: string | null;
  actualizadoEn: string | null;
}

export interface RolOpcion extends Referencia {
  /** Quien edita puede darlo o quitarlo (tiene todos sus permisos) */
  asignable: boolean;
}

export interface OpcionesUsuario {
  roles: RolOpcion[];
  empresas: Referencia[];
  sedes: Referencia[];
  cargos: Referencia[];
  puedeAsignarPermisos: boolean;
  permisos: Referencia[];
}

/** Lo que se envía al editar. */
export interface DatosUsuario {
  nombre: string;
  correo: string;
  activo: boolean;
  roles: number[];
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  nombres: string;
  apellidos: string | null;
  empresaId: number | null;
  sedeId: number | null;
  cargoId: number | null;
  departamento: string | null;
  ciudad: string | null;
  pais: string | null;
}

/** El formulario vacío, o con los datos de un usuario para editarlo. */
export function datosDesde(usuario: DetalleUsuario | null): DatosUsuario {
  const persona = usuario?.persona;

  return {
    nombre: usuario?.nombre ?? '',
    correo: usuario?.correo ?? '',
    activo: usuario?.activo ?? true,
    roles: usuario?.roles.map((rol) => rol.id) ?? [],
    tipoDocumento: persona?.tipoDocumento ?? null,
    numeroDocumento: persona?.numeroDocumento ?? null,
    nombres: persona?.nombres ?? '',
    apellidos: persona?.apellidos ?? null,
    empresaId: persona?.empresaId ?? null,
    sedeId: persona?.sedeId ?? null,
    cargoId: persona?.cargoId ?? null,
    departamento: persona?.departamento ?? null,
    ciudad: persona?.ciudad ?? null,
    pais: persona?.pais ?? null,
  };
}

/** Iniciales para el avatar: "Ana Ruiz" → "AR". */
export function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte.charAt(0).toUpperCase())
    .join('');
}
