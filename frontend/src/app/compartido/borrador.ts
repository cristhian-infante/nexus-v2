/**
 * Borradores de formularios largos (nueva solicitud, asignar equipo): lo escrito queda guardado en este dispositivo
 * para seguir después. Cada borrador es de un usuario (la clave lleva su id): en una computadora compartida nadie ve
 * el borrador de otro. Si el navegador no deja guardar (modo privado, sin espacio), el formulario sigue igual, sin
 * borrador.
 */
export interface Borrador<T> {
  datos: T;
  /** Cuándo se guardó (ISO) */
  guardadoEn: string;
}

/** Un borrador más viejo que esto ya no se ofrece (y se borra) */
export const DIAS_DEL_BORRADOR = 14;

export function claveDeBorrador(
  formulario: string,
  usuarioId: number | string | null | undefined,
): string {
  return `nexus.borrador.${formulario}.${usuarioId ?? 'anonimo'}`;
}

export function guardarBorrador<T>(clave: string, datos: T, ahora = new Date()): void {
  try {
    localStorage.setItem(
      clave,
      JSON.stringify({ datos, guardadoEn: ahora.toISOString() } satisfies Borrador<T>),
    );
  } catch {
    // Sin almacenamiento: se sigue sin borrador
  }
}

/** El borrador guardado, si hay uno y no venció (uno vencido o dañado se borra) */
export function leerBorrador<T>(clave: string, ahora = new Date()): Borrador<T> | null {
  try {
    const texto = localStorage.getItem(clave);
    if (!texto) {
      return null;
    }
    const borrador = JSON.parse(texto) as Borrador<T>;
    const edad = ahora.getTime() - new Date(borrador.guardadoEn).getTime();
    if (!borrador.datos || Number.isNaN(edad) || edad > DIAS_DEL_BORRADOR * 86_400_000) {
      localStorage.removeItem(clave);
      return null;
    }

    return borrador;
  } catch {
    return null;
  }
}

export function borrarBorrador(clave: string): void {
  try {
    localStorage.removeItem(clave);
  } catch {
    // Nada que borrar
  }
}
