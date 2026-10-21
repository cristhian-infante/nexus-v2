import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { rutasDelMenu } from '../diseno/menu';
import { CONFIGURACION } from './configuracion';
import { SesionService } from './sesion.service';

describe('SesionService', () => {
  let sesion: SesionService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CONFIGURACION, useValue: { apiUrl: 'http://api.test', entra: { clientId: '', tenantId: '', apiScope: '' } } },
      ],
    });
    sesion = TestBed.inject(SesionService);
    http = TestBed.inject(HttpTestingController);
  });

  it('carga al usuario de /api/yo y responde por sus permisos', async () => {
    const carga = sesion.cargar();
    http.expectOne('http://api.test/api/yo').flush({
      id: 1,
      nombre: 'Ana Paz',
      correo: 'ana.paz@osf.pe',
      roles: ['Jefe TI'],
      permisos: ['inventario.equipos.ver'],
    });
    await carga;

    expect(sesion.usuario()?.nombre).toBe('Ana Paz');
    expect(sesion.puede('inventario.equipos.ver')).toBe(true);
    expect(sesion.puede('seguridad.usuarios.ver')).toBe(false);
    // Sin permiso indicado lo ve cualquiera con sesión, como en v1
    expect(sesion.puede(undefined)).toBe(true);
  });
});

describe('rutasDelMenu', () => {
  it('registra cada pantalla del menú de v1 con su permiso', () => {
    const rutas = rutasDelMenu();

    expect(rutas).toContainEqual({ ruta: 'inventario/equipos', titulo: 'Equipos', permiso: 'inventario.equipos.ver' });
    expect(rutas).toContainEqual({ ruta: 'operaciones/vacaciones/mias', titulo: 'Mis vacaciones', permiso: undefined });
    expect(rutas.some((r) => r.ruta === '')).toBe(false);
  });
});
