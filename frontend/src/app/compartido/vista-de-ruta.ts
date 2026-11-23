import { Vista } from './vista-rapida/vista-rapida.service';

/** Las fichas que se pueden ver en la vista rápida, con la ruta de su página */
const FICHAS: { patron: RegExp; tipo: Vista['tipo'] }[] = [
  { patron: /^\/inventario\/equipos\/(?!nuevo$|revision-mac$)([^/]+)$/, tipo: 'equipo' },
  { patron: /^\/inventario\/personas\/(\d+)$/, tipo: 'persona' },
  { patron: /^\/inventario\/actas\/(\d+)$/, tipo: 'acta' },
  { patron: /^\/inventario\/asignaciones\/(\d+)$/, tipo: 'asignacion' },
  { patron: /^\/inventario\/lineas\/(\d+)$/, tipo: 'linea' },
  { patron: /^\/inventario\/mantenimientos\/(\d+)$/, tipo: 'mantenimiento' },
  { patron: /^\/soporte\/tickets\/(\d+)$/, tipo: 'ticket' },
  { patron: /^\/soporte\/solicitudes\/(\d+)$/, tipo: 'solicitud' },
];

/**
 * La vista rápida que corresponde a una ruta del frontend ("/inventario/equipos/OSFLAP0001" → equipo OSFLAP0001), o
 * null si la ruta no es la ficha de algo que se pueda ver en un modal (un listado, un formulario, otra pantalla).
 */
export function vistaDeRuta(ruta: string | null | undefined): Vista | null {
  const camino = (ruta ?? '').split(/[?#]/)[0].replace(/\/+$/, '');
  for (const { patron, tipo } of FICHAS) {
    const coincidencia = patron.exec(camino);
    if (coincidencia) {
      return { tipo, id: decodeURIComponent(coincidencia[1]) };
    }
  }
  return null;
}
