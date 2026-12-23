import { QueryClient } from '@tanstack/react-query'
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { api, ErrorApi } from '@/nucleo/api'
import { consultaUsuario, guardarVolverA, tomarVolverA } from '@/nucleo/sesion'
import { Armazon } from '@/diseno/armazon'
import { PANTALLAS } from '@/diseno/menu'
import { useSesion } from '@/nucleo/sesion'
import { EnConstruccion } from '@/paginas/en-construccion'
import { Ingresar } from '@/paginas/ingresar'
import { Inicio } from '@/paginas/inicio'
import { Datos } from '@/modulos/configuracion/datos/datos'
import { PESTANAS_DATOS, validarBusquedaDatos } from '@/modulos/configuracion/datos/modelo'
import { ErrorDePantalla } from '@/paginas/error-de-pantalla'
import { SinPermiso } from '@/paginas/sin-permiso'
import { VistaMiEquipo } from '@/paginas/mi-equipo'
import { registrarVista } from '@/compartido/vista-rapida'
import {
  validarBusqueda as busquedaEquipos,
  validarBusquedaFicha,
} from '@/modulos/inventario/equipos/busqueda'
import { FichaEquipo } from '@/modulos/inventario/equipos/ficha-equipo'
import { ListaEquipos } from '@/modulos/inventario/equipos/lista-equipos'
import { VistaEquipo } from '@/modulos/inventario/equipos/vista-equipo'
import { VistaTicket } from '@/modulos/soporte/tickets/vista-ticket'
import { BandejaTickets } from '@/modulos/soporte/tickets/bandeja'
import { validarBusquedaTickets } from '@/modulos/soporte/tickets/modelo'
import { BandejaSolicitudes } from '@/modulos/soporte/solicitudes/bandeja'
import { validarBusquedaSolicitudes } from '@/modulos/soporte/solicitudes/modelo'
import { BandejaActas } from '@/modulos/inventario/actas/bandeja'
import { validarBusquedaActas } from '@/modulos/inventario/actas/modelo'
import { BandejaBajas } from '@/modulos/inventario/bajas/bandeja'
import { validarBusquedaBajas } from '@/modulos/inventario/bajas/modelo'
import { BandejaMantenimientos } from '@/modulos/inventario/mantenimientos/bandeja'
import { validarBusquedaMantenimientos } from '@/modulos/inventario/mantenimientos/modelo'
import { CalidadDeDatos } from '@/modulos/inventario/calidad/calidad'
import { validarBusquedaCalidad } from '@/modulos/inventario/calidad/modelo'
import { BandejaLineas } from '@/modulos/inventario/lineas/bandeja'
import { validarBusquedaLineas } from '@/modulos/inventario/lineas/modelo'
import { Compras } from '@/modulos/operaciones/compras/compras'
import { validarBusquedaCompras } from '@/modulos/operaciones/compras/modelo'
import { validarBusquedaFirmas } from '@/modulos/operaciones/firmas-correo/firma'
import { FirmasDeCorreo } from '@/modulos/operaciones/firmas-correo/firmas'
import { validarBusquedaVacaciones } from '@/modulos/operaciones/vacaciones/modelo'
import { Vacaciones } from '@/modulos/operaciones/vacaciones/vacaciones'
import { validarBusquedaSoftware } from '@/modulos/inventario/software/modelo'
import { SoftwareYLicencias } from '@/modulos/inventario/software/software'
import { AreasYAprobadores } from '@/modulos/soporte/solicitudes/areas'
import { validarBusquedaAreas } from '@/modulos/soporte/solicitudes/areas-modelo'
import { API_PYU, type UsuarioDeNexus } from '@/modulos/configuracion/catalogos/personas-modelo'
import { Catalogos } from '@/modulos/configuracion/catalogos/catalogos'
import { CATALOGOS, validarBusquedaCatalogos } from '@/modulos/configuracion/catalogos/definiciones'
import { Formatos } from '@/modulos/configuracion/formatos/formatos'
import { PUEDE_FORMATOS, validarBusquedaFormatos } from '@/modulos/configuracion/formatos/modelo'
import { PESTANAS, validarBusquedaSeguridad } from '@/modulos/configuracion/seguridad/modelo'
import { Seguridad } from '@/modulos/configuracion/seguridad/seguridad'

/** Las vistas rápidas de cada entidad (?ver=tipo:id) */
registrarVista('equipo', VistaEquipo)
registrarVista('ticket', VistaTicket)
registrarVista('mi-equipo', VistaMiEquipo)

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

const raiz = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => (
    <TooltipProvider delayDuration={300}>
      <Outlet />
      <Toaster position="top-center" richColors />
    </TooltipProvider>
  ),
})

const ingresar = createRoute({
  getParentRoute: () => raiz,
  path: '/ingresar',
  validateSearch: (search: Record<string, unknown>): { motivo?: string } => ({
    motivo: typeof search.motivo === 'string' ? search.motivo : undefined,
  }),
  component: Ingresar,
})

/** ?ver=tipo:id abre el panel de vista rápida en cualquier pantalla (docs/guia-nueva-version.md § 2) */
export interface BusquedaConSesion {
  ver?: string
}

/** Todo lo que pide sesión cuelga de aquí: sin sesión, la portada de ingreso (y se recuerda la página pedida). */
const conSesion = createRoute({
  getParentRoute: () => raiz,
  id: 'con-sesion',
  validateSearch: (search: Record<string, unknown>): BusquedaConSesion => ({
    ver: typeof search.ver === 'string' ? search.ver : undefined,
  }),
  beforeLoad: async ({ context, location }) => {
    const errorLogin = new URLSearchParams(location.searchStr).get('errorLogin')
    if (errorLogin) {
      throw redirect({ to: '/ingresar', search: { motivo: errorLogin } })
    }
    try {
      await context.queryClient.ensureQueryData(consultaUsuario)
    } catch (error) {
      if (ErrorApi.desde(error).estado === 401) {
        guardarVolverA(location.href)
        throw redirect({ to: '/ingresar', search: {} })
      }
      throw error
    }
    const volverA = tomarVolverA()
    if (volverA && volverA !== location.href) {
      throw redirect({ href: volverA })
    }
  },
  component: Armazon,
})

/** Una pantalla que pide permiso: sin él, lo dice ahí mismo (no se redirige a ninguna parte) */
function conPermiso(
  permiso: string | readonly string[] | undefined,
  titulo: string,
  Pantalla: () => React.ReactNode,
) {
  return function PantallaConPermiso() {
    const { puede } = useSesion()
    return puede(permiso) ? <Pantalla /> : <SinPermiso titulo={titulo} />
  }
}

const inicio = createRoute({ getParentRoute: () => conSesion, path: '/', component: Inicio })
/** Lo que tenía está en el área Administración y en el menú de perfil (el tema) */
const configuracion = createRoute({
  getParentRoute: () => conSesion,
  path: '/configuracion',
  beforeLoad: () => {
    throw redirect({ to: '/', replace: true })
  },
})

/** Inventario › Equipos (docs/guia-nueva-version.md § 7) */
const equipos = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/equipos',
  validateSearch: busquedaEquipos,
  component: conPermiso('inventario.equipos.ver', 'Equipos', ListaEquipos),
})
const fichaEquipo = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/equipos/$etiqueta',
  validateSearch: validarBusquedaFicha,
  component: conPermiso('inventario.equipos.ver-detalle', 'Equipo', FichaEquipo),
})

/** Mesa de ayuda › Tickets: la bandeja con el ticket abierto al lado */
const tickets = createRoute({
  getParentRoute: () => conSesion,
  path: '/soporte/tickets',
  validateSearch: validarBusquedaTickets,
  component: conPermiso(
    ['soporte.tickets.ver-todos', 'soporte.tickets.crear'],
    'Tickets',
    BandejaTickets,
  ),
})

/** Mesa de ayuda › Solicitudes: cualquiera ve las que pidió o le toca aprobar; TI, todas */
const solicitudes = createRoute({
  getParentRoute: () => conSesion,
  path: '/soporte/solicitudes',
  validateSearch: validarBusquedaSolicitudes,
  component: BandejaSolicitudes,
})

/** Los enlaces de los avisos y correos (/soporte/tickets/12, /soporte/solicitudes/12): abren la bandeja con eso al lado */
const idDeEnlace = (id: string) => (/^[1-9]\d*$/.test(id) ? Number(id) : undefined)
const ticketDeAviso = createRoute({
  getParentRoute: () => conSesion,
  path: '/soporte/tickets/$id',
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/soporte/tickets',
      search: { t: idDeEnlace(params.id) },
      replace: true,
    })
  },
})
const solicitudDeAviso = createRoute({
  getParentRoute: () => conSesion,
  path: '/soporte/solicitudes/$id',
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/soporte/solicitudes',
      search: { s: idDeEnlace(params.id) },
      replace: true,
    })
  },
})

/** Administración › Áreas y aprobadores de las solicitudes */
const areas = createRoute({
  getParentRoute: () => conSesion,
  path: '/configuracion/areas',
  validateSearch: validarBusquedaAreas,
  component: conPermiso('soporte.solicitudes.configurar', 'Áreas y aprobadores', AreasYAprobadores),
})

/** Administración › Seguridad: roles, usuarios desde Microsoft y auditoría */
const seguridad = createRoute({
  getParentRoute: () => conSesion,
  path: '/configuracion/seguridad',
  validateSearch: validarBusquedaSeguridad,
  component: conPermiso(
    PESTANAS.map((p) => p.permiso),
    'Seguridad',
    Seguridad,
  ),
})

/** Administración › Datos: copias de seguridad, carga inicial y limpieza */
const datos = createRoute({
  getParentRoute: () => conSesion,
  path: '/configuracion/datos',
  validateSearch: validarBusquedaDatos,
  component: conPermiso(
    PESTANAS_DATOS.flatMap((p) => p.permiso),
    'Datos',
    Datos,
  ),
})

/** Administración › Formatos: los textos de las actas, los informes y el Excel de vacaciones */
const formatos = createRoute({
  getParentRoute: () => conSesion,
  path: '/configuracion/formatos',
  validateSearch: validarBusquedaFormatos,
  component: conPermiso(PUEDE_FORMATOS, 'Formatos', Formatos),
})

/** Administración › Catálogos: cada uno con su permiso de ver */
const catalogos = createRoute({
  getParentRoute: () => conSesion,
  path: '/configuracion/catalogos',
  validateSearch: validarBusquedaCatalogos,
  component: conPermiso(
    CATALOGOS.map((c) => `${c.permisos}.ver`),
    'Catálogos',
    Catalogos,
  ),
})

/** Equipos › Actas: TI les hace seguimiento; cualquiera ve y firma las suyas */
const actas = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/actas',
  validateSearch: validarBusquedaActas,
  component: BandejaActas,
})

/**
 * Las asignaciones no tienen pantalla propia: el buscador y el aviso del informe técnico (/inventario/asignaciones/12)
 * abren el historial de su equipo, con sus actas y su informe.
 */
const asignacionDeEnlace = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/asignaciones/$id',
  beforeLoad: async ({ params }) => {
    const id = idDeEnlace(params.id)
    const asignacion = id
      ? await api
          .get<{ equipo: { etiqueta: string | null } | null }>(`/api/inventario/asignaciones/${id}`)
          .catch(() => null)
      : null
    const etiqueta = asignacion?.equipo?.etiqueta
    if (etiqueta) {
      throw redirect({
        to: '/inventario/equipos/$etiqueta',
        params: { etiqueta },
        search: { pestana: 'historial' },
        replace: true,
      })
    }
    throw redirect({ to: '/inventario/equipos', search: {}, replace: true })
  },
})

/** Los usuarios están con las personas: el buscador (/seguridad/usuarios/12) abre a la suya en Catálogos */
const usuarioDeEnlace = createRoute({
  getParentRoute: () => conSesion,
  path: '/seguridad/usuarios/$id',
  beforeLoad: async ({ params }) => {
    const id = idDeEnlace(params.id)
    const usuario = id
      ? await api.get<UsuarioDeNexus>(`${API_PYU}/usuarios/${id}`).catch(() => null)
      : null
    throw redirect({
      to: '/configuracion/catalogos',
      search: {
        c: 'personas',
        q: usuario?.correo ?? usuario?.nombre,
        id: usuario?.personaId ?? undefined,
        u: usuario && !usuario.personaId ? usuario.id : undefined,
      },
      replace: true,
    })
  },
})

/** El aviso de que la sincronización con Microsoft se detuvo */
const usuariosDeAviso = createRoute({
  getParentRoute: () => conSesion,
  path: '/seguridad/usuarios',
  beforeLoad: () => {
    throw redirect({ to: '/configuracion/seguridad', search: { p: 'microsoft' }, replace: true })
  },
})

/** Los enlaces de los correos ya enviados (/inventario/actas/12, /inventario/actas/todas): abren la bandeja */
const actaDeCorreo = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/actas/$id',
  beforeLoad: ({ params, search }) => {
    const id = Number(params.id)
    const estado = (search as Record<string, unknown>).estado
    throw redirect({
      to: '/inventario/actas',
      search:
        Number.isInteger(id) && id > 0
          ? { a: id }
          : { vista: estado === 'PENDIENTE' ? 'PENDIENTE' : undefined },
      replace: true,
    })
  },
})

/** Mantenimientos: TI programa y atiende; cada usuario firma el informe de su equipo ("Míos") */
const mantenimientos = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/mantenimientos',
  validateSearch: validarBusquedaMantenimientos,
  component: BandejaMantenimientos,
})

/** Los enlaces de los avisos ya enviados (/mios, /{id}, /informes/{id}): abren la bandeja */
const mantenimientosMios = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/mantenimientos/mios',
  beforeLoad: () => {
    throw redirect({ to: '/inventario/mantenimientos', search: { vista: 'MIOS' }, replace: true })
  },
})
const programacionDeAviso = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/mantenimientos/$id',
  beforeLoad: ({ params }) => {
    const id = Number(params.id)
    throw redirect({
      to: '/inventario/mantenimientos',
      search: Number.isInteger(id) && id > 0 ? { p: id } : {},
      replace: true,
    })
  },
})
const informeDeAviso = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/mantenimientos/informes/$id',
  beforeLoad: ({ params }) => {
    const id = Number(params.id)
    throw redirect({
      to: '/inventario/mantenimientos',
      search: Number.isInteger(id) && id > 0 ? { i: id } : {},
      replace: true,
    })
  },
})

/** Informes de baja: TI ve todos; el gerente, los que debe firmar */
const bajas = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/bajas',
  validateSearch: validarBusquedaBajas,
  component: BandejaBajas,
})
const bajaDeAviso = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/bajas/$id',
  beforeLoad: ({ params }) => {
    const id = Number(params.id)
    throw redirect({
      to: '/inventario/bajas',
      search: Number.isInteger(id) && id > 0 ? { b: id } : {},
      replace: true,
    })
  },
})

/** Inventario › Líneas móviles: por estado, con reservas y lo que se paga al mes */
const lineas = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/lineas',
  validateSearch: validarBusquedaLineas,
  component: conPermiso('inventario.lineas.ver', 'Líneas móviles', BandejaLineas),
})

/** Inventario › Calidad de datos: lo que está mal o falta, para corregirlo ahí mismo */
const calidad = createRoute({
  getParentRoute: () => conSesion,
  path: '/inventario/calidad-datos',
  validateSearch: validarBusquedaCalidad,
  component: conPermiso('inventario.equipos.editar', 'Calidad de datos', CalidadDeDatos),
})

/** Inventario › Software y licencias: los programas con sus equipos y sus licencias */
const software = createRoute({
  getParentRoute: () => conSesion,
  path: '/software/licencias',
  validateSearch: validarBusquedaSoftware,
  component: conPermiso(
    ['inventario.aplicaciones.ver', 'inventario.sistemas-operativos.ver'],
    'Software y licencias',
    SoftwareYLicencias,
  ),
})

/** Operaciones › Compras: lo comprado y lo alquilado, con sus documentos y su garantía */
const compras = createRoute({
  getParentRoute: () => conSesion,
  path: '/operaciones/compras',
  validateSearch: validarBusquedaCompras,
  component: conPermiso('operaciones.compras.ver', 'Compras', Compras),
})

/** Los enlaces a una compra (el buscador) la abren en la lista */
const compraDeEnlace = createRoute({
  getParentRoute: () => conSesion,
  path: '/operaciones/compras/$id',
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/operaciones/compras',
      search: validarBusquedaCompras({ c: params.id }),
      replace: true,
    })
  },
})

/** Operaciones › Vacaciones: la pantalla decide qué ve cada uno (quien aprueba puede llegar solo a una solicitud) */
const vacaciones = createRoute({
  getParentRoute: () => conSesion,
  path: '/operaciones/vacaciones',
  validateSearch: validarBusquedaVacaciones,
  component: Vacaciones,
})

/** Los enlaces de los avisos ya enviados: a una solicitud, a las propias o a una propia */
const vacacionDeAviso = createRoute({
  getParentRoute: () => conSesion,
  path: '/operaciones/vacaciones/$id',
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/operaciones/vacaciones',
      search: validarBusquedaVacaciones(
        params.id === 'mias' ? { vista: 'mias' } : { v: params.id },
      ),
      replace: true,
    })
  },
})
const vacacionMiaDeAviso = createRoute({
  getParentRoute: () => conSesion,
  path: '/operaciones/vacaciones/mias/$id',
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/operaciones/vacaciones',
      search: validarBusquedaVacaciones({ vista: 'mias', v: params.id }),
      replace: true,
    })
  },
})

/** Operaciones › Firmas de correo: la plantilla de cada empresa y la firma de cada persona */
const firmasDeCorreo = createRoute({
  getParentRoute: () => conSesion,
  path: '/operaciones/firmas-correo',
  validateSearch: validarBusquedaFirmas,
  component: conPermiso('operaciones.firmas-correo.gestionar', 'Firmas de correo', FirmasDeCorreo),
})

/** Las pantallas ya construidas (no van a "en construcción") */
const CONSTRUIDAS = new Set([
  '/configuracion/areas',
  '/configuracion/catalogos',
  '/configuracion/seguridad',
  '/configuracion/formatos',
  '/configuracion/datos',
  '/',
  '/inventario/equipos',
  '/soporte/tickets',
  '/soporte/solicitudes',
  '/inventario/actas',
  '/inventario/mantenimientos',
  '/inventario/bajas',
  '/inventario/lineas',
  '/inventario/calidad-datos',
  '/software/licencias',
  '/operaciones/compras',
  '/operaciones/vacaciones',
  '/operaciones/firmas-correo',
])

/** Las pantallas del menú que aún no se construyen en la nueva versión (una por ruta; si una no pide permiso, la ruta tampoco) */
const enConstruccion = [
  ...new Set(PANTALLAS.map((p) => p.ruta).filter((ruta) => !CONSTRUIDAS.has(ruta))),
].map((ruta) => {
  const variantes = PANTALLAS.filter((p) => p.ruta === ruta)
  const permiso = variantes.some((p) => !p.permiso) ? undefined : variantes[0].permiso
  const titulo = variantes[0].titulo
  return createRoute({
    getParentRoute: () => conSesion,
    path: ruta,
    component: conPermiso(permiso, titulo, () => <EnConstruccion titulo={titulo} />),
  })
})

export const router = createRouter({
  routeTree: raiz.addChildren([
    ingresar,
    conSesion.addChildren([
      inicio,
      configuracion,
      asignacionDeEnlace,
      usuarioDeEnlace,
      usuariosDeAviso,
      equipos,
      fichaEquipo,
      tickets,
      ticketDeAviso,
      solicitudes,
      solicitudDeAviso,
      actas,
      actaDeCorreo,
      mantenimientos,
      mantenimientosMios,
      programacionDeAviso,
      informeDeAviso,
      bajas,
      bajaDeAviso,
      lineas,
      calidad,
      software,
      compras,
      compraDeEnlace,
      vacaciones,
      vacacionDeAviso,
      vacacionMiaDeAviso,
      firmasDeCorreo,
      areas,
      catalogos,
      seguridad,
      formatos,
      datos,
      ...enConstruccion,
    ]),
  ]),
  context: { queryClient },
  defaultPreload: 'intent',
  // Una ficha que aún no existe en la nueva versión (p. ej. desde el buscador): se dice, sin romper
  defaultNotFoundComponent: () => <EnConstruccion titulo="Pantalla en construcción" />,
  // El servidor no responde o la pantalla falló: nunca el aviso en inglés del enrutador
  defaultErrorComponent: ErrorDePantalla,
  // Al volver atrás, cada pantalla regresa a la misma posición (docs/guia-nueva-version.md § 1.2)
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
