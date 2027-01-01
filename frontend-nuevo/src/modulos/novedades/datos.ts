import {
  AppWindow,
  ArchiveRestore,
  ArrowLeftRight,
  Bell,
  Building2,
  CalendarDays,
  CardSim,
  DatabaseBackup,
  FilePenLine,
  FileSignature,
  History,
  House,
  Image,
  Laptop,
  LayoutPanelTop,
  Library,
  ListChecks,
  LogIn,
  Mail,
  Network,
  PackagePlus,
  PackageX,
  PanelRight,
  PlayCircle,
  ReceiptText,
  RefreshCw,
  ScanLine,
  ScanSearch,
  Search,
  ShieldCheck,
  Smartphone,
  UserRound,
  Wrench,
  UsersRound,
  Star,
  FileText,
} from 'lucide-react'
import { PUEDE_PAPELERA } from '@/modulos/configuracion/papelera/modelo'
import { ANTERIORES } from './anteriores'
import type { VersionPublicada } from './modelo'

/**
 * Lo que cambió en cada versión; la primera es la más reciente. Al publicar, cada cambio que se note agrega aquí el
 * suyo (con `desde` si es una corrección, p. ej. '4.0.1') y se pone la fecha. El número que corre lo da el backend.
 */
export const VERSIONES: VersionPublicada[] = [
  {
    version: '4.0',
    fecha: '2026-12-23',
    titulo: '{app}, completamente renovado',
    resumen: 'Pantallas nuevas, más rápidas y pensadas también para el celular.',
    cambios: [
      {
        tipo: 'mejorado',
        icono: Mail,
        texto:
          'Los correos cambiaron: dicen de un vistazo qué pasó, si te toca hacer algo y de qué equipo se trata.',
      },
      {
        tipo: 'nuevo',
        icono: ScanSearch,
        texto:
          'Antes de firmar un acta puedes comprobar que es tu equipo: ves su número de serie y dónde encontrarlo.',
      },
      {
        tipo: 'nuevo',
        icono: CardSim,
        texto:
          'Si te asignan una línea sin equipo, te llega un aviso con el número y tu plan, y la ves en tu inicio.',
      },
      {
        tipo: 'nuevo',
        icono: ArchiveRestore,
        texto:
          'Papelera: lo eliminado de todos los módulos está en un solo lugar y se restaura con un clic. Al eliminar algo, el aviso trae Deshacer.',
        permiso: PUEDE_PAPELERA,
        enlace: '/configuracion/papelera',
      },
      {
        tipo: 'nuevo',
        icono: History,
        texto:
          'Desde la auditoría puedes volver un registro a como estaba: ves cada dato de hoy junto al anterior y eliges los que vuelven.',
        permiso: 'seguridad.auditoria.ver',
        enlace: '/configuracion/seguridad',
      },
      {
        tipo: 'corregido',
        icono: FileSignature,
        texto:
          'Editar un acta por firmar vuelve a mostrar todos sus datos: precio, fechas, condición, accesorios y nombre de la PC.',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas',
      },
      {
        tipo: 'mejorado',
        icono: Wrench,
        texto:
          'Devolución por avería: indica si falló el equipo o lo dañó la persona, cuánto paga y completa el informe técnico en el mismo formulario.',
        permiso: 'inventario.asignaciones.devolver',
      },
      {
        tipo: 'corregido',
        icono: Search,
        texto:
          'En Equipos, Asignaciones, Actas y otras listas ya puedes buscar a una persona por nombre y apellido juntos.',
      },
      {
        tipo: 'corregido',
        icono: FileText,
        texto:
          'En el celular, los PDF (actas, informes, compras) se ven dentro del sistema y se pueden acercar.',
      },
      {
        tipo: 'mejorado',
        icono: Star,
        texto:
          'La foto de un equipo es la que marcas con la estrella en Evidencias; si no marcas ninguna, se usa la de su modelo.',
        permiso: 'inventario.equipos.editar',
      },
      {
        tipo: 'mejorado',
        icono: Building2,
        texto:
          'El proveedor de una compra o garantía se elige de tus empresas externas, con su logo. Si falta, se crea ahí mismo.',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras',
      },
      {
        tipo: 'nuevo',
        icono: PlayCircle,
        texto:
          'Un video enseña a usar {app}, paso a paso: está al ingresar, en el Inicio de los empleados y en el menú de tu foto. Muestra las pantallas de hoy, también cómo encontrar tu código de AnyDesk o RustDesk.',
        enlace: '/',
      },
      {
        tipo: 'nuevo',
        icono: Laptop,
        texto: 'Mi equipo: mira los datos de lo que tienes a tu cargo, por su modelo.',
        enlace: '/',
      },
      {
        tipo: 'nuevo',
        icono: PackagePlus,
        texto:
          'Registra uno o varios equipos escaneando sus códigos, con su compra o alquiler en el mismo paso.',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos?registrar=true',
      },
      {
        tipo: 'mejorado',
        icono: ReceiptText,
        texto:
          'Al registrar una compra, un equipo que aún no existe se registra ahí mismo: escribe o escanea su serie o su IMEI.',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras',
      },
      {
        tipo: 'nuevo',
        icono: ScanLine,
        texto:
          'Escanea la etiqueta, la serie o el IMEI desde el celular para abrir la ficha; también puedes usar una foto del código.',
        permiso: 'inventario.equipos.ver',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'nuevo',
        icono: FilePenLine,
        texto:
          'Arma los formatos de actas e informes en la misma hoja, elige dónde va cada firma y crea formatos propios.',
        permiso: 'configuracion.formatos.gestionar',
        enlace: '/configuracion/formatos',
      },
      {
        tipo: 'nuevo',
        icono: Smartphone,
        texto:
          'Reserva una línea para una persona, con equipo o sin él, y filtra las líneas por plan.',
        permiso: 'inventario.lineas.ver',
        enlace: '/inventario/lineas',
      },
      {
        tipo: 'nuevo',
        icono: UsersRound,
        texto: 'Elige quién atiende cada módulo de SIGA y cada aplicación.',
        permiso: 'soporte.catalogos.gestionar',
        enlace: '/configuracion/catalogos?c=reparto',
      },
      {
        tipo: 'nuevo',
        icono: DatabaseBackup,
        texto: 'Copias de seguridad de los datos y los archivos, también en una carpeta de red.',
        permiso: 'sistema.copias-seguridad',
        enlace: '/configuracion/datos',
      },
      {
        tipo: 'nuevo',
        icono: RefreshCw,
        texto: 'Trae a los usuarios y su puesto desde Microsoft.',
        permiso: 'seguridad.usuarios.ver',
        enlace: '/configuracion/seguridad?p=microsoft',
      },
      {
        tipo: 'mejorado',
        icono: LayoutPanelTop,
        texto: 'El menú está arriba, por áreas, y deja más espacio para trabajar.',
      },
      {
        tipo: 'mejorado',
        icono: House,
        texto:
          'Inicio más claro: accesos rápidos, lo que tienes que atender y en qué va lo que pediste. En el menú de tu foto, Configuración junta el tema, tus avisos y tu firma de correo.',
        enlace: '/',
      },
      {
        tipo: 'mejorado',
        icono: PanelRight,
        texto: 'Todo se abre en un panel al lado, sin perder la lista donde estabas.',
      },
      {
        tipo: 'mejorado',
        icono: Search,
        texto:
          'El buscador se abre con Ctrl K y encuentra tus tickets y tus actas. En el celular muestra primero a dónde ir; el teclado sale al tocar el campo.',
      },
      {
        tipo: 'mejorado',
        icono: Bell,
        texto: 'La campana te muestra los avisos en el momento en que llegan.',
      },
      {
        tipo: 'mejorado',
        icono: Smartphone,
        texto:
          'En el celular funciona como una app: barra abajo, listas en tarjetas y filtros en un panel.',
      },
      {
        tipo: 'mejorado',
        icono: LogIn,
        texto:
          'El ingreso y el logo de {app} son nuevos: la portada se mueve con el mouse y te ayuda a entrar.',
      },
      {
        tipo: 'mejorado',
        icono: UserRound,
        texto: 'Tu perfil se abre desde tu foto: tus datos, tus equipos y por dónde te avisamos.',
      },
      {
        tipo: 'mejorado',
        icono: FileSignature,
        texto: 'En Actas ves las que te toca firmar y también las que ya firmaste.',
        enlace: '/inventario/actas',
      },
      {
        tipo: 'mejorado',
        icono: UsersRound,
        texto: 'Personas y usuarios están en una sola lista, con sus roles y sus equipos.',
        permiso: 'organizacion.personas.ver',
        enlace: '/configuracion/catalogos?c=personas',
      },
      {
        tipo: 'mejorado',
        icono: ArrowLeftRight,
        texto:
          'Los equipos se asignan, devuelven y transfieren desde su ficha: ya no hay una pantalla aparte.',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'mejorado',
        icono: Library,
        texto:
          'Los catálogos están juntos en Administración, también los de soporte y solicitudes.',
        permiso: 'soporte.catalogos.gestionar',
        enlace: '/configuracion/catalogos',
      },
      {
        tipo: 'mejorado',
        icono: Building2,
        texto: 'Quién aprueba las vacaciones se elige en Áreas y aprobadores.',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/configuracion/areas',
      },
      {
        tipo: 'mejorado',
        icono: CalendarDays,
        texto: 'Los mantenimientos y sus informes están en una sola pantalla.',
        permiso: 'inventario.mantenimientos.ver',
        enlace: '/inventario/mantenimientos',
      },
      {
        tipo: 'mejorado',
        icono: PackageX,
        texto: 'El informe de baja se revisa y se firma sin salir de la lista.',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/bajas',
      },
      {
        tipo: 'mejorado',
        icono: AppWindow,
        texto: 'Programas y licencias están en una sola pantalla, y los repetidos se pueden unir.',
        permiso: ['inventario.aplicaciones.ver', 'inventario.sistemas-operativos.ver'],
        enlace: '/software/licencias',
      },
      {
        tipo: 'mejorado',
        icono: ListChecks,
        texto: 'Calidad de datos ordena lo que falta por urgencia y se corrige en la misma fila.',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
      },
      {
        tipo: 'mejorado',
        icono: ReceiptText,
        texto:
          'Completa el proveedor de varias compras a la vez y da la garantía a todos sus equipos.',
        permiso: 'operaciones.compras.ver',
        enlace: '/operaciones/compras',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto:
          'Restaurar un equipo a una versión anterior también deshace la devolución o la baja que vino después, y en su historial queda una sola línea.',
        permiso: 'seguridad.auditoria.ver',
        enlace: '/configuracion/seguridad',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto: 'Los permisos de cada rol se ven agrupados por módulo.',
        permiso: 'seguridad.roles.ver',
        enlace: '/configuracion/seguridad',
      },
      {
        tipo: 'corregido',
        icono: ListChecks,
        texto:
          'Nueva solicitud: muestra a quien de verdad la aprueba y, si no se puede enviar, dice por qué.',
        permiso: 'soporte.solicitudes.crear',
      },
      {
        tipo: 'corregido',
        icono: Smartphone,
        texto:
          'En el celular los formatos se ven completos y se amplían, y ningún botón ni menú se sale de la pantalla.',
      },
      {
        tipo: 'corregido',
        icono: Network,
        texto: 'La MAC y la IP se escriben siempre con su formato correcto.',
        permiso: 'inventario.equipos.editar',
      },
      {
        tipo: 'corregido',
        icono: Image,
        texto: 'La foto del equipo se ve entera y se amplía al tocarla.',
      },
    ],
  },
  ...ANTERIORES,
]
