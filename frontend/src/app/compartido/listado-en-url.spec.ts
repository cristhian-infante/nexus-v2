import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { conservarEnUrl } from './listado-en-url';
import { ListadoServidor } from './listado';

@Component({ template: '' })
class Lista {
  readonly sedes = signal<string[]>([]);
  readonly estado = signal('PENDIENTE');
  readonly paginasPedidas: number[] = [];
  readonly listado = new ListadoServidor<string>(async (_busqueda, pagina) => {
    this.paginasPedidas.push(pagina);
    return { datos: [], pagina, ultimaPagina: 5, total: 0, porPagina: 20 };
  });

  constructor() {
    conservarEnUrl(this.listado, { sedeId: this.sedes, estado: this.estado });
  }
}

describe('conservarEnUrl', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'inventario/lista', component: Lista }])],
    });
  });

  it('el enlace abre la tabla con su búsqueda, página y filtros', async () => {
    const harness = await RouterTestingHarness.create();
    const lista = await harness.navigateByUrl(
      '/inventario/lista?busqueda=lenovo&pagina=3&orden=-fecha&sedeId=1,4&estado=',
      Lista,
    );

    expect(lista.listado.busqueda()).toBe('lenovo');
    expect(lista.listado.orden()).toBe('-fecha');
    expect(lista.sedes()).toEqual(['1', '4']);
    // "estado=" vacío es "todos", distinto del inicial (pendientes)
    expect(lista.estado()).toBe('');

    // La pantalla pide la página 1 al abrir, pero el enlace decía la 3
    await lista.listado.cargar(1);
    expect(lista.paginasPedidas).toEqual([3]);
  });

  it('lo que se cambia queda en la URL, y un filtro en su valor inicial no se escribe', async () => {
    const harness = await RouterTestingHarness.create();
    const lista = await harness.navigateByUrl('/inventario/lista', Lista);
    const router = TestBed.inject(Router);
    await lista.listado.cargar(1);

    lista.sedes.set(['2', '5']);
    lista.listado.busqueda.set('hp');
    TestBed.tick();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/inventario/lista?busqueda=hp&sedeId=2,5');

    lista.estado.set('APROBADO');
    lista.sedes.set([]);
    TestBed.tick();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/inventario/lista?busqueda=hp&estado=APROBADO');

    lista.estado.set('PENDIENTE');
    TestBed.tick();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/inventario/lista?busqueda=hp');
  });
});
