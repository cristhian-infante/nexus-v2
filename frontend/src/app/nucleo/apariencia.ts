import { signal } from '@angular/core';

/** Tema de la interfaz (Apariencia de v1): claro, oscuro o el del sistema. Se recuerda en el navegador. */
export type Apariencia = 'light' | 'dark' | 'system';

const CLAVE = 'appearance';

/** Si ahora se ve oscuro (para el botón sol/luna de la cabecera), se actualiza al aplicar la apariencia */
export const temaOscuro = signal(false);

export function aparienciaGuardada(): Apariencia {
  try {
    const valor = localStorage.getItem(CLAVE);
    return valor === 'light' || valor === 'dark' ? valor : 'system';
  } catch {
    return 'system';
  }
}

/** Pone o quita la clase "dark" en <html> según la elección (y el sistema, si es "system"). */
export function aplicarApariencia(apariencia: Apariencia = aparienciaGuardada()): void {
  const oscuro = apariencia === 'dark' || (apariencia === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', Boolean(oscuro));
  temaOscuro.set(Boolean(oscuro));
}

export function guardarApariencia(apariencia: Apariencia): void {
  try {
    localStorage.setItem(CLAVE, apariencia);
  } catch {
    // Sin almacenamiento: se aplica igual en esta visita
  }
  aplicarApariencia(apariencia);
}
