/** Un permiso de Spatie (guard web). */
export interface Permiso {
  id: number;
  nombre: string;
}

export interface AccionPermiso {
  accion: string;
  etiqueta: string;
  permiso: Permiso;
}

export interface SubgrupoPermisos {
  clave: string;
  etiqueta: string;
  acciones: AccionPermiso[];
}

export interface GrupoPermisos {
  clave: string;
  etiqueta: string;
  subgrupos: SubgrupoPermisos[];
}

/** Estado de un checkbox de grupo: todos, ninguno o algunos marcados. */
export type EstadoGrupo = 'todos' | 'ninguno' | 'algunos';

const ETIQUETAS_ACCION: Record<string, string> = {
  ver: 'Ver',
  crear: 'Crear',
  editar: 'Editar',
  eliminar: 'Eliminar',
  'ver-detalle': 'Ver detalle',
  'ver-papelera': 'Ver papelera',
  restaurar: 'Restaurar',
  'eliminar-definitivo': 'Eliminar definitivo',
  exportar: 'Exportar',
  importar: 'Importar',
  asignar: 'Asignar',
  aprobar: 'Aprobar',
};

const ORDEN_ACCIONES = ['ver', 'ver-detalle', 'crear', 'editar', 'eliminar', 'restaurar', 'eliminar-definitivo'];

export function etiquetaAccion(accion: string): string {
  return ETIQUETAS_ACCION[accion] ?? accion.charAt(0).toUpperCase() + accion.slice(1).replace(/-/g, ' ');
}

/** "firmas-usuarios" → "Firmas Usuarios" */
export function etiquetaModulo(clave: string): string {
  return clave
    .split(/[._-]/)
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1))
    .join(' ');
}

/**
 * Agrupa los permisos "modulo.submodulo.accion" en módulos y submódulos, como la matriz de v1.
 * Los permisos con menos de tres partes no entran (v1 tampoco los mostraba).
 */
export function construirArbol(permisos: Permiso[]): GrupoPermisos[] {
  const modulos = new Map<string, Map<string, AccionPermiso[]>>();

  for (const permiso of permisos) {
    const partes = permiso.nombre.split('.');
    if (partes.length < 3) {
      continue;
    }
    const [modulo, submodulo, ...resto] = partes;
    const accion = resto.join('.');
    const submodulos = modulos.get(modulo) ?? new Map<string, AccionPermiso[]>();
    modulos.set(modulo, submodulos);
    const acciones = submodulos.get(submodulo) ?? [];
    submodulos.set(submodulo, acciones);
    acciones.push({ accion, etiqueta: etiquetaAccion(accion), permiso });
  }

  const posicion = (accion: string) => {
    const indice = ORDEN_ACCIONES.indexOf(accion);

    return indice === -1 ? ORDEN_ACCIONES.length : indice;
  };

  return [...modulos.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([modulo, submodulos]) => ({
      clave: modulo,
      etiqueta: etiquetaModulo(modulo),
      subgrupos: [...submodulos.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([submodulo, acciones]) => ({
          clave: `${modulo}.${submodulo}`,
          etiqueta: etiquetaModulo(submodulo),
          acciones: [...acciones].sort((a, b) => posicion(a.accion) - posicion(b.accion) || a.accion.localeCompare(b.accion)),
        })),
    }));
}

/** Deja solo las acciones cuyo permiso o etiquetas contienen el texto (sin importar mayúsculas). */
export function filtrarArbol(arbol: GrupoPermisos[], texto: string): GrupoPermisos[] {
  const buscado = texto.trim().toLowerCase();
  if (!buscado) {
    return arbol;
  }

  return arbol
    .map((grupo) => ({
      ...grupo,
      subgrupos: grupo.subgrupos
        .map((subgrupo) => ({
          ...subgrupo,
          acciones: subgrupo.acciones.filter((accion) =>
            [accion.permiso.nombre, accion.etiqueta, subgrupo.etiqueta, grupo.etiqueta].some((valor) => valor.toLowerCase().includes(buscado)),
          ),
        }))
        .filter((subgrupo) => subgrupo.acciones.length > 0),
    }))
    .filter((grupo) => grupo.subgrupos.length > 0);
}

/** Ids de los permisos de un grupo o subgrupo. */
export function idsDe(nodo: GrupoPermisos | SubgrupoPermisos): number[] {
  return 'subgrupos' in nodo ? nodo.subgrupos.flatMap(idsDe) : nodo.acciones.map((accion) => accion.permiso.id);
}

/** El checkbox tri-estado de un grupo o subgrupo. */
export function estadoDe(ids: number[], marcados: ReadonlySet<number>): EstadoGrupo {
  const cuantos = ids.filter((id) => marcados.has(id)).length;

  return cuantos === 0 ? 'ninguno' : cuantos === ids.length ? 'todos' : 'algunos';
}
