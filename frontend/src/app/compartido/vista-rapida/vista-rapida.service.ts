import { Injectable, computed, signal } from '@angular/core';

/** Lo que se puede ver en un modal sin salir de la pantalla */
export type TipoVista =
  'equipo' | 'persona' | 'acta' | 'asignacion' | 'linea' | 'ticket' | 'solicitud' | 'mantenimiento';

/** Un modal abierto: qué es y su identificador (la etiqueta del equipo, el id del resto) */
export interface Vista {
  tipo: TipoVista;
  id: string;
}

/** La ficha completa de cada cosa (la página de siempre) */
export function rutaDe(tipo: TipoVista, id: string | number): (string | number)[] {
  const rutas: Record<TipoVista, string> = {
    equipo: '/inventario/equipos',
    persona: '/inventario/personas',
    acta: '/inventario/actas',
    asignacion: '/inventario/asignaciones',
    linea: '/inventario/lineas',
    ticket: '/soporte/tickets',
    solicitud: '/soporte/solicitudes',
    mantenimiento: '/inventario/mantenimientos',
  };

  return [rutas[tipo], id];
}

/** Cómo se llama cada cosa, para los botones ("Volver al equipo") */
export const NOMBRE_VISTA: Record<TipoVista, string> = {
  equipo: 'equipo',
  persona: 'persona',
  acta: 'acta',
  asignacion: 'asignación',
  linea: 'línea',
  ticket: 'ticket',
  solicitud: 'solicitud',
  mantenimiento: 'mantenimiento',
};

/**
 * La vista rápida: en vez de llevarte a otra página, el equipo, la persona, el acta… se abren en un modal encima de
 * donde estás. Desde un modal se puede abrir otro (el equipo de esa persona, el acta de ese equipo): se apilan, Atrás
 * vuelve al anterior y Cerrar te deja donde estabas.
 */
@Injectable({ providedIn: 'root' })
export class VistaRapidaService {
  private readonly abiertas = signal<Vista[]>([]);

  /** Los modales abiertos, del primero al de encima */
  readonly pila = this.abiertas.asReadonly();
  /** El que se ve (null: ninguno) */
  readonly actual = computed(() => this.abiertas().at(-1) ?? null);
  /** El de abajo, al que vuelve Atrás */
  readonly anterior = computed(() => this.abiertas().at(-2) ?? null);
  /** Sube cada vez que algo cambia desde un modal: la pantalla de abajo puede volver a cargar sus datos */
  readonly cambios = signal(0);

  abrir(tipo: TipoVista, id: string | number): void {
    const vista = { tipo, id: String(id) };
    const actual = this.actual();
    if (actual?.tipo === vista.tipo && actual.id === vista.id) {
      return;
    }
    // Si ya estaba más abajo en la pila, se vuelve a él (no se repite)
    const ya = this.abiertas().findIndex((v) => v.tipo === vista.tipo && v.id === vista.id);
    this.abiertas.update((pila) => (ya >= 0 ? pila.slice(0, ya + 1) : [...pila, vista]));
  }

  atras(): void {
    this.abiertas.update((pila) => pila.slice(0, -1));
  }

  cerrar(): void {
    this.abiertas.set([]);
  }

  avisarCambio(): void {
    this.cambios.update((n) => n + 1);
  }
}
