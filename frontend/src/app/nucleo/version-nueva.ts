import { NavigationError } from '@angular/router';

const CLAVE = 'nexus.recargaPorVersion';
/** Si ya se recargó por lo mismo hace menos de esto, no se insiste (el archivo falta de verdad) */
const ESPERA_MS = 30_000;

/**
 * Una pestaña abierta antes de publicar una versión nueva pide pantallas (chunk-XXXX.js) que el
 * servidor ya no tiene: el navegador responde "Failed to fetch dynamically imported module" (Chrome,
 * Edge), "error loading dynamically imported module" (Firefox) o "Importing a module script failed"
 * (Safari).
 */
export function esPantallaDeOtraVersion(error: unknown): boolean {
  const mensaje = error instanceof Error ? error.message : String(error ?? '');

  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [\w-]+ failed/i.test(
    mensaje,
  );
}

/**
 * Al fallar la navegación porque la pantalla es de otra versión, se abre esa misma dirección con
 * la página completa: así llega la versión nueva y el menú responde sin que haya que recargar a
 * mano. Una sola vez cada 30 s por dirección, para no quedar en un ciclo si el archivo falta de verdad.
 *
 * @returns true si recargó la página
 */
export function recargarSiEsOtraVersion(
  evento: NavigationError,
  ir: (url: string) => void = (url) => window.location.assign(url),
  almacen: Pick<Storage, 'getItem' | 'setItem'> | null = almacenDeSesion(),
  ahora: number = Date.now(),
): boolean {
  if (!esPantallaDeOtraVersion(evento.error)) {
    return false;
  }
  try {
    const previa = JSON.parse(almacen?.getItem(CLAVE) ?? 'null') as {
      url: string;
      en: number;
    } | null;
    if (previa && previa.url === evento.url && ahora - previa.en < ESPERA_MS) {
      return false;
    }
    almacen?.setItem(CLAVE, JSON.stringify({ url: evento.url, en: ahora }));
  } catch {
    // Sin sessionStorage (modo privado estricto): se recarga igual
  }
  ir(evento.url);

  return true;
}

function almacenDeSesion(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}
