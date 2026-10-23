import { Routes } from '@angular/router';
import { Diseno } from './diseno/diseno';
import { rutasDelMenu } from './diseno/menu';
import { conPermiso, conUsuario } from './nucleo/guardias';
import { EnConstruccion } from './paginas/en-construccion/en-construccion';
import { Inicio } from './paginas/inicio/inicio';

/** Pantallas ya migradas: reemplazan la ruta provisional del menú con el mismo path. */
const migradas: Routes = [
  {
    path: 'inventario/equipos',
    loadComponent: () => import('./inventario/equipos/equipos').then((m) => m.Equipos),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.ver' },
    title: 'Equipos · Nexus',
  },
  {
    path: 'inventario/equipos/nuevo',
    loadComponent: () => import('./inventario/equipos/equipo-formulario').then((m) => m.EquipoFormulario),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.crear' },
    title: 'Nuevo equipo · Nexus',
  },
  {
    path: 'inventario/equipos/revision-mac',
    loadComponent: () => import('./inventario/calidad/revision-mac').then((m) => m.RevisionMac),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.editar' },
    title: 'Revisión de MAC · Nexus',
  },
  {
    path: 'inventario/equipos/:etiqueta',
    loadComponent: () => import('./inventario/equipos/equipo-detalle').then((m) => m.EquipoDetalle),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.ver-detalle' },
    title: 'Equipo · Nexus',
  },
  {
    path: 'inventario/equipos/:etiqueta/editar',
    loadComponent: () => import('./inventario/equipos/equipo-formulario').then((m) => m.EquipoFormulario),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.editar' },
    title: 'Editar equipo · Nexus',
  },
  {
    path: 'inventario/asignaciones',
    loadComponent: () => import('./inventario/asignaciones/asignaciones').then((m) => m.Asignaciones),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.asignaciones.ver' },
    title: 'Asignaciones · Nexus',
  },
  {
    path: 'inventario/asignaciones/nueva',
    loadComponent: () => import('./inventario/asignaciones/asignar').then((m) => m.Asignar),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.asignaciones.asignar' },
    title: 'Asignar equipo · Nexus',
  },
  {
    path: 'inventario/asignaciones/:id',
    loadComponent: () => import('./inventario/asignaciones/asignacion-detalle').then((m) => m.AsignacionDetalle),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.asignaciones.ver' },
    title: 'Asignación · Nexus',
  },
  {
    path: 'inventario/asignaciones/:id/devolver',
    loadComponent: () => import('./inventario/asignaciones/devolver').then((m) => m.Devolver),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.asignaciones.devolver' },
    title: 'Devolver equipo · Nexus',
  },
  {
    path: 'operaciones/compras',
    loadComponent: () => import('./operaciones/compras/compras').then((m) => m.Compras),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.compras.ver' },
    title: 'Compras · Nexus',
  },
  {
    path: 'operaciones/compras/nueva',
    loadComponent: () => import('./operaciones/compras/compra-formulario').then((m) => m.CompraFormulario),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.compras.crear' },
    title: 'Registrar compra · Nexus',
  },
  {
    path: 'operaciones/compras/:id',
    loadComponent: () => import('./operaciones/compras/compra-detalle').then((m) => m.CompraDetalle),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.compras.ver-detalles' },
    title: 'Compra · Nexus',
  },
  {
    path: 'operaciones/compras/:id/editar',
    loadComponent: () => import('./operaciones/compras/compra-formulario').then((m) => m.CompraFormulario),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.compras.editar' },
    title: 'Editar compra · Nexus',
  },
  {
    path: 'settings/profile',
    loadComponent: () => import('./paginas/perfil/perfil').then((m) => m.PerfilUsuario),
    title: 'Mi perfil · Nexus',
  },
  {
    path: 'dashboard/equipos/:etiqueta',
    loadComponent: () => import('./paginas/inicio/mi-equipo').then((m) => m.MiEquipo),
    title: 'Mi equipo · Nexus',
  },
  {
    path: 'inventario/actas',
    loadComponent: () => import('./actas/mis-actas').then((m) => m.MisActas),
    title: 'Mis actas · Nexus',
  },
  {
    path: 'inventario/actas/todas',
    loadComponent: () => import('./actas/todas-actas').then((m) => m.TodasActas),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.actas.ver-todas' },
    title: 'Todas las actas · Nexus',
  },
  {
    path: 'inventario/actas/:id',
    loadComponent: () => import('./actas/acta-detalle').then((m) => m.ActaDetalle),
    title: 'Acta · Nexus',
  },
  {
    path: 'inventario/calidad-datos',
    loadComponent: () => import('./inventario/calidad/calidad-datos').then((m) => m.CalidadDatos),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.editar' },
    title: 'Calidad de datos · Nexus',
  },
  {
    path: 'inventario/tipo-activos',
    loadComponent: () => import('./inventario/catalogos/tipo-activos').then((m) => m.TipoActivos),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.tipo-activos.ver' },
    title: 'Tipos de activo · Nexus',
  },
  {
    path: 'inventario/fabricantes',
    loadComponent: () => import('./inventario/catalogos/fabricantes').then((m) => m.Fabricantes),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.fabricantes.ver' },
    title: 'Fabricantes · Nexus',
  },
  {
    path: 'inventario/modelos',
    loadComponent: () => import('./inventario/catalogos/modelos').then((m) => m.Modelos),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.modelos.ver' },
    title: 'Modelos · Nexus',
  },
];

const pathsMigrados = new Set(migradas.map((ruta) => ruta.path));

export const routes: Routes = [
  {
    path: '',
    component: Diseno,
    canActivate: [conUsuario],
    children: [
      { path: '', component: Inicio, title: 'Dashboard · Nexus' },
      ...migradas,
      // Lo que falta migrar muestra "en migración", con el mismo permiso que en v1
      ...rutasDelMenu()
        .filter(({ ruta }) => !pathsMigrados.has(ruta))
        .map(({ ruta, titulo, permiso }) => ({
          path: ruta,
          component: EnConstruccion,
          canActivate: [conPermiso],
          data: { permiso, titulo },
          title: `${titulo} · Nexus`,
        })),
    ],
  },
  {
    path: 'sin-acceso',
    loadComponent: () => import('./paginas/sin-acceso/sin-acceso').then((m) => m.SinAcceso),
    title: 'Sin acceso · Nexus',
  },
  { path: '**', redirectTo: '' },
];
