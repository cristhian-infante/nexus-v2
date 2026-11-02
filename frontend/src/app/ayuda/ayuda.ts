import { SECCIONES_AYUDA, SeccionAyuda } from './ayuda.datos';

type Puede = (permiso?: string | null) => boolean;

/**
 * La sección de la guía que corresponde a una pantalla (la ruta más larga que la contiene); null si
 * ninguna (el botón "?" abre entonces la portada de la guía). "/" solo cuenta para el dashboard.
 */
export function seccionDeAyuda(url: string, secciones: SeccionAyuda[] = SECCIONES_AYUDA): string | null {
  const ruta = url.split(/[?#]/)[0];
  let mejor: { id: string; largo: number } | null = null;
  for (const seccion of secciones) {
    for (const prefijo of seccion.rutas) {
      const contiene = prefijo === '/' ? ruta === '/' : ruta === prefijo || ruta.startsWith(prefijo + '/');
      if (contiene && (!mejor || prefijo.length > mejor.largo)) {
        mejor = { id: seccion.id, largo: prefijo.length };
      }
    }
  }

  return mejor?.id ?? null;
}

/** Las secciones con solo las tareas que el usuario puede hacer; sin ninguna, la sección no sale */
export function seccionesParaElUsuario(puede: Puede, secciones: SeccionAyuda[] = SECCIONES_AYUDA): SeccionAyuda[] {
  return secciones
    .map((seccion) => ({ ...seccion, tareas: seccion.tareas.filter((tarea) => puede(tarea.permiso)) }))
    .filter((seccion) => seccion.tareas.length > 0);
}
