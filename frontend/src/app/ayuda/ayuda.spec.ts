import { describe, expect, it } from 'vitest';
import { routes } from '../app.routes';
import { ICONOS_AYUDA, SECCIONES_AYUDA } from './ayuda.datos';
import { seccionDeAyuda, seccionesParaElUsuario } from './ayuda';
import { RECORRIDOS } from './recorridos';

describe('seccionDeAyuda', () => {
  it('lleva cada pantalla a su sección (la ruta más larga que la contiene)', () => {
    expect(seccionDeAyuda('/')).toBe('general');
    expect(seccionDeAyuda('/inventario/equipos')).toBe('equipos');
    expect(seccionDeAyuda('/inventario/equipos/LAP-001/editar')).toBe('equipos');
    expect(seccionDeAyuda('/inventario/mantenimientos/mios')).toBe('mantenimientos');
    expect(seccionDeAyuda('/inventario/actas/15?pestana=pdf')).toBe('asignaciones');
    expect(seccionDeAyuda('/soporte/solicitudes/areas')).toBe('solicitudes');
    expect(seccionDeAyuda('/software/licencias')).toBe('software');
  });

  it('sin sección para la pantalla, la portada', () => {
    expect(seccionDeAyuda('/ayuda')).toBeNull();
    expect(seccionDeAyuda('/inventario/equiposx')).toBeNull();
  });
});

describe('seccionesParaElUsuario', () => {
  it('solo las tareas que el usuario puede hacer; sin ninguna, la sección no sale', () => {
    const sinPermisos = seccionesParaElUsuario((permiso) => !permiso);
    const ids = sinPermisos.map((s) => s.id);
    expect(ids).toContain('general');
    expect(ids).not.toContain('seguridad');
    expect(sinPermisos.flatMap((s) => s.tareas).every((t) => !t.permiso)).toBe(true);

    const conTodo = seccionesParaElUsuario(() => true);
    expect(conTodo).toHaveLength(SECCIONES_AYUDA.length);
  });
});

describe('guía', () => {
  it('ids únicos, íconos registrados y enlaces a pantallas que existen', () => {
    const ids = SECCIONES_AYUDA.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);

    const hijas = routes.find((r) => r.children)?.children ?? [];
    const patrones = hijas.map((r) => new RegExp('^/' + (r.path ?? '').replace(/:[^/]+/g, '[^/]+') + '$'));
    for (const seccion of SECCIONES_AYUDA) {
      expect(Object.keys(ICONOS_AYUDA)).toContain(seccion.icono);
      for (const tarea of seccion.tareas) {
        if (tarea.enlace) {
          expect(patrones.some((p) => p.test(tarea.enlace!)), tarea.enlace).toBe(true);
        }
        if (tarea.recorrido) {
          expect(Object.keys(RECORRIDOS), tarea.recorrido).toContain(tarea.recorrido);
        }
      }
    }
  });

  it('cada recorrido guiado empieza en una pantalla que existe y tiene pasos', () => {
    const hijas = routes.find((r) => r.children)?.children ?? [];
    const patrones = hijas.map((r) => new RegExp('^/' + (r.path ?? '').replace(/:[^/]+/g, '[^/]+') + '$'));
    for (const [id, recorrido] of Object.entries(RECORRIDOS)) {
      expect(patrones.some((p) => p.test(recorrido.ruta)), id).toBe(true);
      expect(recorrido.pasos.length, id).toBeGreaterThan(1);
    }
  });
});
