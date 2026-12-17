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
    data: { conservar: true, permiso: 'inventario.equipos.ver' },
    title: 'Equipos · Nexus',
  },
  {
    path: 'inventario/equipos/nuevo',
    loadComponent: () =>
      import('./inventario/equipos/equipo-formulario').then((m) => m.EquipoFormulario),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.crear' },
    title: 'Nuevo equipo · Nexus',
  },
  {
    path: 'inventario/equipos/lote',
    loadComponent: () => import('./inventario/equipos/crear-lote').then((m) => m.CrearLote),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.crear' },
    title: 'Crear varios equipos · Nexus',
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
    loadComponent: () =>
      import('./inventario/equipos/equipo-formulario').then((m) => m.EquipoFormulario),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.editar' },
    title: 'Editar equipo · Nexus',
  },
  {
    path: 'inventario/asignaciones',
    loadComponent: () =>
      import('./inventario/asignaciones/asignaciones').then((m) => m.Asignaciones),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.asignaciones.ver' },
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
    loadComponent: () =>
      import('./inventario/asignaciones/asignacion-detalle').then((m) => m.AsignacionDetalle),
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
    path: 'inventario/mantenimientos',
    loadComponent: () =>
      import('./inventario/mantenimientos/mantenimientos').then((m) => m.Mantenimientos),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.mantenimientos.ver' },
    title: 'Mantenimientos · Nexus',
  },
  {
    path: 'inventario/mantenimientos/mios',
    loadComponent: () =>
      import('./inventario/mantenimientos/mis-mantenimientos').then((m) => m.MisMantenimientos),
    data: { conservar: true },
    title: 'Mis mantenimientos · Nexus',
  },
  {
    path: 'inventario/mantenimientos/nueva',
    loadComponent: () =>
      import('./inventario/mantenimientos/mantenimiento-formulario').then(
        (m) => m.MantenimientoFormulario,
      ),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.mantenimientos.programar' },
    title: 'Programar mantenimiento · Nexus',
  },
  {
    path: 'inventario/mantenimientos/informes/:id',
    loadComponent: () =>
      import('./inventario/mantenimientos/informe-mantenimiento').then(
        (m) => m.InformeMantenimiento,
      ),
    title: 'Informe de mantenimiento · Nexus',
  },
  {
    // Sin guardia: también lo abre el técnico de la programación (sin el permiso "ver"); el backend decide
    path: 'inventario/mantenimientos/:id',
    loadComponent: () =>
      import('./inventario/mantenimientos/mantenimiento-detalle').then(
        (m) => m.MantenimientoDetalle,
      ),
    title: 'Mantenimiento · Nexus',
  },
  {
    path: 'inventario/mantenimientos/:id/editar',
    loadComponent: () =>
      import('./inventario/mantenimientos/mantenimiento-formulario').then(
        (m) => m.MantenimientoFormulario,
      ),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.mantenimientos.programar' },
    title: 'Editar mantenimiento · Nexus',
  },
  {
    path: 'operaciones/compras',
    loadComponent: () => import('./operaciones/compras/compras').then((m) => m.Compras),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'operaciones.compras.ver' },
    title: 'Compras y alquileres · Nexus',
  },
  {
    path: 'operaciones/compras/nueva',
    loadComponent: () =>
      import('./operaciones/compras/compra-formulario').then((m) => m.CompraFormulario),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.compras.crear' },
    title: 'Registrar compra · Nexus',
  },
  {
    path: 'operaciones/compras/:id',
    loadComponent: () =>
      import('./operaciones/compras/compra-detalle').then((m) => m.CompraDetalle),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.compras.ver-detalles' },
    title: 'Compra · Nexus',
  },
  {
    path: 'operaciones/compras/:id/editar',
    loadComponent: () =>
      import('./operaciones/compras/compra-formulario').then((m) => m.CompraFormulario),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.compras.editar' },
    title: 'Editar compra · Nexus',
  },
  {
    path: 'soporte/tickets',
    loadComponent: () => import('./soporte/tickets/tickets').then((m) => m.Tickets),
    data: { conservar: true },
    title: 'Mesa de ayuda · Nexus',
  },
  {
    path: 'soporte/tickets/nuevo',
    loadComponent: () => import('./soporte/tickets/nuevo-ticket').then((m) => m.NuevoTicket),
    canActivate: [conPermiso],
    data: { permiso: 'soporte.tickets.crear' },
    title: 'Nuevo ticket · Nexus',
  },
  {
    path: 'soporte/tickets/:id',
    loadComponent: () => import('./soporte/tickets/ticket-detalle').then((m) => m.TicketDetalle),
    title: 'Ticket · Nexus',
  },
  {
    path: 'soporte/solicitudes',
    loadComponent: () => import('./soporte/solicitudes/solicitudes').then((m) => m.Solicitudes),
    data: { conservar: true },
    title: 'Solicitudes · Nexus',
  },
  {
    path: 'soporte/solicitudes/nueva',
    loadComponent: () =>
      import('./soporte/solicitudes/nueva-solicitud').then((m) => m.NuevaSolicitud),
    canActivate: [conPermiso],
    data: { permiso: 'soporte.solicitudes.crear' },
    title: 'Nueva solicitud · Nexus',
  },
  {
    path: 'soporte/solicitudes/areas',
    loadComponent: () =>
      import('./soporte/solicitudes/areas-solicitudes').then((m) => m.AreasSolicitudes),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'soporte.solicitudes.configurar' },
    title: 'Áreas y aprobadores · Nexus',
  },
  {
    path: 'soporte/solicitudes/:id',
    loadComponent: () =>
      import('./soporte/solicitudes/solicitud-detalle').then((m) => m.SolicitudDetalle),
    title: 'Solicitud · Nexus',
  },
  {
    path: 'soporte/catalogos',
    loadComponent: () =>
      import('./soporte/catalogos/catalogos-soporte').then((m) => m.CatalogosSoporte),
    canActivate: [conPermiso],
    data: { permiso: 'soporte.catalogos.gestionar' },
    title: 'Catálogos de soporte · Nexus',
  },
  {
    path: 'soporte/reportes',
    loadComponent: () =>
      import('./soporte/reportes/reportes-soporte').then((m) => m.ReportesSoporte),
    canActivate: [conPermiso],
    data: { permiso: 'soporte.reportes.ver' },
    title: 'Reportes de soporte · Nexus',
  },
  {
    path: 'operaciones/firmas-correo',
    loadComponent: () =>
      import('./operaciones/firmas-correo/firmas-correo').then((m) => m.FirmasCorreo),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.firmas-correo.gestionar' },
    title: 'Firmas de correo · Nexus',
  },
  {
    path: 'operaciones/firmas-correo/manual',
    loadComponent: () =>
      import('./operaciones/firmas-correo/firma-manual').then((m) => m.FirmaManual),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.firmas-correo.gestionar' },
    title: 'Firma manual · Nexus',
  },
  {
    path: 'operaciones/firmas-correo/:empresaId',
    loadComponent: () =>
      import('./operaciones/firmas-correo/plantilla-firma').then((m) => m.EditorPlantillaFirma),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.firmas-correo.gestionar' },
    title: 'Plantilla de firma · Nexus',
  },
  {
    path: 'operaciones/vacaciones',
    loadComponent: () => import('./operaciones/vacaciones/vacaciones').then((m) => m.Vacaciones),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'operaciones.vacaciones.ver' },
    title: 'Vacaciones · Nexus',
  },
  {
    path: 'operaciones/vacaciones/mias',
    loadComponent: () =>
      import('./operaciones/vacaciones/mis-vacaciones').then((m) => m.MisVacaciones),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'operaciones.vacaciones.colaborador' },
    title: 'Mis vacaciones · Nexus',
  },
  {
    // Las propias del colaborador, dentro de "Lo mío": no lo lleva al listado de gestión (que pide ver)
    path: 'operaciones/vacaciones/mias/:id',
    loadComponent: () =>
      import('./operaciones/vacaciones/vacacion-detalle').then((m) => m.VacacionDetalle),
    canActivate: [conPermiso],
    data: { permiso: 'operaciones.vacaciones.colaborador', mias: true },
    title: 'Solicitud · Nexus',
  },
  {
    path: 'operaciones/vacaciones/:id',
    loadComponent: () =>
      import('./operaciones/vacaciones/vacacion-detalle').then((m) => m.VacacionDetalle),
    title: 'Vacaciones · Nexus',
  },
  {
    path: 'software/sistemas-operativos',
    loadComponent: () => import('./software/catalogo-software').then((m) => m.CatalogoSoftware),
    canActivate: [conPermiso],
    data: {
      conservar: true,
      slug: 'sistemas-operativos',
      permiso: 'inventario.sistemas-operativos.ver',
    },
    title: 'Sistemas operativos · Nexus',
  },
  {
    path: 'software/aplicaciones',
    loadComponent: () => import('./software/catalogo-software').then((m) => m.CatalogoSoftware),
    canActivate: [conPermiso],
    data: { conservar: true, slug: 'aplicaciones', permiso: 'inventario.aplicaciones.ver' },
    title: 'Aplicaciones · Nexus',
  },
  {
    path: 'software/licencias',
    loadComponent: () => import('./software/licencias').then((m) => m.Licencias),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.licencias.ver' },
    title: 'Licencias · Nexus',
  },
  {
    path: 'seguridad/usuarios',
    loadComponent: () => import('./seguridad/usuarios/usuarios').then((m) => m.Usuarios),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'seguridad.usuarios.ver' },
    title: 'Usuarios · Nexus',
  },
  {
    path: 'seguridad/usuarios/:id',
    loadComponent: () =>
      import('./seguridad/usuarios/usuario-detalle').then((m) => m.UsuarioDetalle),
    canActivate: [conPermiso],
    data: { permiso: 'seguridad.usuarios.ver-detalle' },
    title: 'Usuario · Nexus',
  },
  {
    path: 'seguridad/auditoria',
    loadComponent: () => import('./seguridad/auditoria/auditoria').then((m) => m.Auditoria),
    canActivate: [conPermiso],
    data: { permiso: 'seguridad.auditoria.ver', conservar: true },
    title: 'Auditoría · Nexus',
  },
  {
    path: 'sistema/carga-inicial',
    loadComponent: () => import('./sistema/carga-inicial').then((m) => m.CargaInicial),
    canActivate: [conPermiso],
    data: { permiso: 'sistema.carga-inicial' },
    title: 'Carga inicial · Nexus',
  },
  {
    path: 'seguridad/roles',
    loadComponent: () => import('./seguridad/roles/roles').then((m) => m.Roles),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'seguridad.roles.ver' },
    title: 'Roles y permisos · Nexus',
  },
  {
    path: 'inventario/firmas-usuarios',
    loadComponent: () =>
      import('./inventario/firmas-usuarios/firmas-usuarios').then((m) => m.FirmasUsuarios),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.firmas-usuarios.ver' },
    title: 'Firmas de usuarios · Nexus',
  },
  {
    path: 'novedades',
    loadComponent: () => import('./novedades/pagina-novedades').then((m) => m.PaginaNovedades),
    title: 'Novedades · Nexus',
  },
  {
    path: 'ayuda',
    loadComponent: () => import('./ayuda/pagina-ayuda').then((m) => m.PaginaAyuda),
    title: 'Cómo funciona · Nexus',
  },
  {
    path: 'ayuda/:seccion',
    loadComponent: () => import('./ayuda/pagina-ayuda').then((m) => m.PaginaAyuda),
    title: 'Cómo funciona · Nexus',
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
    data: { conservar: true },
    title: 'Mis actas · Nexus',
  },
  {
    path: 'inventario/actas/todas',
    loadComponent: () => import('./actas/todas-actas').then((m) => m.TodasActas),
    canActivate: [conPermiso],
    data: {
      conservar: true,
      volverDesde: '/inventario/actas/',
      permiso: 'inventario.actas.ver-todas',
    },
    title: 'Todas las actas · Nexus',
  },
  {
    path: 'inventario/actas/:id',
    loadComponent: () => import('./actas/acta-detalle').then((m) => m.ActaDetalle),
    title: 'Acta · Nexus',
  },
  {
    path: 'inventario/garantias',
    loadComponent: () =>
      import('./inventario/garantias/garantias-en-curso').then((m) => m.GarantiasEnCurso),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.equipos.ver' },
    title: 'Garantías en curso · Nexus',
  },
  {
    path: 'inventario/calidad-datos',
    loadComponent: () => import('./inventario/calidad/calidad-datos').then((m) => m.CalidadDatos),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.equipos.editar' },
    title: 'Calidad de datos · Nexus',
  },
  {
    path: 'inventario/tipo-activos',
    loadComponent: () => import('./inventario/catalogos/tipo-activos').then((m) => m.TipoActivos),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.tipo-activos.ver' },
    title: 'Tipos de activo · Nexus',
  },
  {
    path: 'inventario/fabricantes',
    loadComponent: () => import('./inventario/catalogos/fabricantes').then((m) => m.Fabricantes),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.fabricantes.ver' },
    title: 'Fabricantes · Nexus',
  },
  {
    path: 'inventario/empresas',
    loadComponent: () => import('./inventario/catalogos/empresas').then((m) => m.Empresas),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.empresas.ver' },
    title: 'Empresas · Nexus',
  },
  {
    path: 'inventario/bajas',
    loadComponent: () => import('./inventario/bajas/informes-baja').then((m) => m.InformesBaja),
    title: 'Informes de baja · Nexus',
  },
  {
    path: 'inventario/bajas/:id',
    loadComponent: () => import('./inventario/bajas/informe-baja').then((m) => m.InformeBaja),
    title: 'Informe de baja · Nexus',
  },
  {
    path: 'inventario/lineas',
    loadComponent: () => import('./inventario/lineas/lineas').then((m) => m.Lineas),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.lineas.ver' },
    title: 'Líneas · Nexus',
  },
  {
    path: 'inventario/lineas/:id',
    loadComponent: () => import('./inventario/lineas/lineas').then((m) => m.Lineas),
    canActivate: [conPermiso],
    data: { permiso: 'inventario.lineas.ver' },
    title: 'Líneas · Nexus',
  },
  {
    path: 'inventario/operadores',
    loadComponent: () => import('./inventario/catalogos/operadores').then((m) => m.Operadores),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.operadores.ver' },
    title: 'Operadores · Nexus',
  },
  {
    path: 'inventario/planes-linea',
    loadComponent: () => import('./inventario/catalogos/planes-linea').then((m) => m.PlanesLinea),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.planes-linea.ver' },
    title: 'Planes de líneas · Nexus',
  },
  {
    path: 'inventario/contratos-linea',
    loadComponent: () =>
      import('./inventario/catalogos/contratos-linea').then((m) => m.ContratosLinea),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.contratos-linea.ver' },
    title: 'Contratos de líneas · Nexus',
  },
  {
    path: 'inventario/sedes',
    loadComponent: () => import('./inventario/catalogos/sedes').then((m) => m.Sedes),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.sedes.ver' },
    title: 'Sedes · Nexus',
  },
  {
    path: 'inventario/personas',
    loadComponent: () => import('./inventario/catalogos/personas').then((m) => m.Personas),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'organizacion.personas.ver' },
    title: 'Personas · Nexus',
  },
  {
    path: 'inventario/personas/:id',
    loadComponent: () =>
      import('./inventario/catalogos/persona-detalle').then((m) => m.PersonaDetalle),
    canActivate: [conPermiso],
    data: { permiso: 'organizacion.personas.ver' },
    title: 'Persona · Nexus',
  },
  {
    path: 'inventario/modelos',
    loadComponent: () => import('./inventario/catalogos/modelos').then((m) => m.Modelos),
    canActivate: [conPermiso],
    data: { conservar: true, permiso: 'inventario.modelos.ver' },
    title: 'Modelos · Nexus',
  },
];

const pathsMigrados = new Set(migradas.map((ruta) => ruta.path));

export const routes: Routes = [
  {
    path: 'ingresar',
    loadComponent: () => import('./paginas/ingresar/ingresar').then((m) => m.Ingresar),
    title: 'Ingresar · Nexus',
  },
  {
    path: '',
    component: Diseno,
    canActivate: [conUsuario],
    children: [
      { path: '', component: Inicio, data: { conservar: true }, title: 'Dashboard · Nexus' },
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
