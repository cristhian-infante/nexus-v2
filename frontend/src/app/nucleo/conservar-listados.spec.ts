import { ActivatedRouteSnapshot, DetachedRouteHandle, UrlSegment } from '@angular/router';
import { ConservarListados, navegacion } from './conservar-listados';

/** Una ruta de prueba con su URL ("inventario/equipos") y si pide conservarse */
function ruta(camino: string, conservar = true): ActivatedRouteSnapshot {
  const url = camino.split('/').map((parte) => new UrlSegment(parte, {}));
  const snapshot = {
    url,
    data: conservar ? { conservar: true } : {},
    queryParams: {},
  } as unknown as ActivatedRouteSnapshot;
  Object.defineProperty(snapshot, 'pathFromRoot', { value: [snapshot] });

  return snapshot;
}

describe('ConservarListados', () => {
  let estrategia: ConservarListados;
  let destruido: boolean;
  const handle = (): DetachedRouteHandle =>
    ({ componentRef: { destroy: () => (destruido = true) } }) as unknown as DetachedRouteHandle;

  beforeEach(() => {
    estrategia = new ConservarListados();
    destruido = false;
    navegacion.desde = '';
    navegacion.disparador = 'imperative';
  });

  it('solo guarda las rutas que piden conservarse', () => {
    expect(estrategia.shouldDetach(ruta('inventario/equipos'))).toBe(true);
    expect(estrategia.shouldDetach(ruta('inventario/equipos/OSFLAP0001', false))).toBe(false);
  });

  it('al volver desde un registro del listado, lo reengancha tal cual', () => {
    const guardado = handle();
    estrategia.store(ruta('inventario/equipos'), guardado);
    navegacion.desde = '/inventario/equipos/OSFLAP0001?pestana=historial';

    expect(estrategia.shouldAttach(ruta('inventario/equipos'))).toBe(true);
    expect(estrategia.retrieve(ruta('inventario/equipos'))).toBe(guardado);
  });

  it('con el botón Atrás del navegador también lo reengancha', () => {
    estrategia.store(ruta('inventario/equipos'), handle());
    navegacion.desde = '/soporte/tickets';
    navegacion.disparador = 'popstate';

    expect(estrategia.shouldAttach(ruta('inventario/equipos'))).toBe(true);
  });

  it('entrar desde el menú lo abre de cero y libera el guardado', () => {
    estrategia.store(ruta('inventario/equipos'), handle());
    navegacion.desde = '/soporte/tickets';

    expect(estrategia.shouldAttach(ruta('inventario/equipos'))).toBe(false);
    expect(destruido).toBe(true);
    expect(estrategia.retrieve(ruta('inventario/equipos'))).toBeNull();
  });

  it('la búsqueda y la página en la URL no hacen otra pantalla: "Volver" sin parámetros la encuentra', () => {
    const conFiltros = ruta('inventario/equipos');
    (conFiltros as unknown as { queryParams: Record<string, string> }).queryParams = {
      busqueda: 'hp',
      pagina: '3',
    };
    const guardado = handle();
    estrategia.store(conFiltros, guardado);
    navegacion.desde = '/inventario/equipos/OSFLAP0001';

    expect(estrategia.shouldAttach(ruta('inventario/equipos'))).toBe(true);
    expect(estrategia.retrieve(ruta('inventario/equipos'))).toBe(guardado);
  });

  it('un listado cuyo detalle no cuelga de su URL se reengancha al volver desde volverDesde', () => {
    const todas = ruta('inventario/actas/todas');
    (todas.data as Record<string, unknown>)['volverDesde'] = '/inventario/actas/';
    estrategia.store(todas, handle());

    navegacion.desde = '/inventario/actas/15';
    expect(estrategia.shouldAttach(todas)).toBe(true);

    navegacion.desde = '/inventario/actas';
    expect(estrategia.shouldAttach(todas)).toBe(false);
  });
});
