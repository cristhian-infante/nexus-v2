import {
  ArrowUpDown,
  BadgeCheck,
  BellRing,
  Bookmark,
  Box,
  Bug,
  Building2,
  CalendarClock,
  Camera,
  CircleCheck,
  ClipboardPen,
  Ellipsis,
  FileCheck,
  FileSpreadsheet,
  FileText,
  FileX,
  Filter,
  Headset,
  History,
  Image,
  LayoutDashboard,
  LayoutGrid,
  Mail,
  MapPin,
  Merge,
  MoveRight,
  Pencil,
  Percent,
  ScreenShare,
  Search,
  ShieldCheck,
  ShoppingCart,
  Signature,
  Smartphone,
  Sparkles,
  Tags,
  Undo2,
  UserRound,
  WifiOff,
  Wrench,
} from 'lucide-react'
import type { VersionPublicada } from './modelo'

/** Lo publicado antes de la 4.0. Los enlaces llevan a donde está hoy cada cosa. */
export const ANTERIORES: VersionPublicada[] = [
  {
    version: '3.0',
    fecha: '2026-11-17',
    titulo: 'Nace {app}',
    resumen:
      'El sistema estrena nombre y logo: {app}. Cada persona tiene un solo registro, los equipos se transfieren en un paso y el inicio te dice qué hacer.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: Bookmark,
        texto:
          'Reserva un equipo para alguien: eliges para quién, para qué y hasta cuándo, y al asignarlo esa persona ya viene elegida. Las reservas vencidas salen en Calidad de datos.',
        permiso: 'inventario.equipos.cambiar-estado',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.11',
      },
      {
        tipo: 'nuevo',
        icono: UserRound,
        texto:
          'Cada tipo de solicitud (correo, SIGA, SAP, IA, equipos) puede tener un responsable y un suplente: el aviso les llega a ellos en vez de a todo TI.',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/configuracion/areas',
        desde: '3.0.11',
      },
      {
        tipo: 'nuevo',
        icono: ShieldCheck,
        texto:
          'La garantía del equipo es más clara: proveedor, número de caso, intervenciones numeradas y cuándo se cerró. Los casos cerrados quedan plegados.',
        permiso: 'inventario.equipos.ver',
        desde: '3.0.11',
      },
      {
        tipo: 'nuevo',
        icono: FileSpreadsheet,
        texto:
          'Botón Excel en Usuarios y en Personas: descarga todo el listado con la búsqueda (y, en Personas, el estado) que tengas puesta, con su persona, documento, empresa, sede, cargo, roles o equipos asignados.',
        permiso: 'organizacion.personas.ver',
        enlace: '/configuracion/catalogos?c=personas',
        desde: '3.0.11',
      },
      {
        tipo: 'nuevo',
        icono: BellRing,
        texto:
          'Recuerda a una persona, o a todas, que firme su acta pendiente. Además se recuerda solo cada 3 días, y a los 15 se avisa a quien la emitió.',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas',
        desde: '3.0.11',
      },
      {
        tipo: 'nuevo',
        icono: Tags,
        texto:
          'Pon el precio de reposición una vez en el modelo y se propone al asignar sus equipos. Pasado un año se pide revisarlo; las actas ya hechas no cambian.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/configuracion/catalogos?c=modelos',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: FileCheck,
        texto:
          'En una devolución por avería puedes elegir "Sin informe": el acta se firma sin esperarlo. Si después hace falta, se agrega.',
        permiso: 'inventario.asignaciones.devolver',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: FileCheck,
        texto:
          'Informe técnico en las devoluciones por avería: redáctalo con el formato OSFC-TI-FT-01 o sube su PDF. El usuario lo valida con su firma antes de firmar el acta.',
        permiso: 'inventario.asignaciones.devolver',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: BellRing,
        texto:
          'El informe técnico puede quedar para después: el acta espera, el usuario recibe el aviso cuando está listo y los pendientes salen en Calidad de datos.',
        permiso: 'inventario.asignaciones.devolver',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: Undo2,
        texto:
          'Asigna y devuelve un equipo desde la lista o desde su ficha, sin cambiar de pantalla y sin perder tus filtros.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: LayoutGrid,
        texto:
          'Vista rápida: equipos, personas, actas, líneas, tickets y solicitudes se abren encima de donde estás, sin perder tu lugar.',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: ClipboardPen,
        texto:
          'En una solicitud, cada equipo pedido es su propia tarea: al elegirlo solo aparecen los de ese tipo, y se puede cambiar mientras no se firme.',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: MoveRight,
        texto:
          'Entregas por partes: avisa lo que ya está listo, marca lo que está por llegar con su fecha y la solicitud se completa al entregar lo último.',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: Undo2,
        texto:
          'Reabrir una solicitud completada, con su motivo, para corregir lo entregado (permiso Reabrir).',
        permiso: 'soporte.solicitudes.reabrir',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: UserRound,
        texto:
          'Nueva persona: registra en Personas a quien no llega por Microsoft ni por RR.HH. (un practicante, un externo al que le prestas un equipo). Al escribir el DNI, si está en Planillas se llenan sus datos.',
        permiso: 'organizacion.personas.crear',
        enlace: '/configuracion/catalogos?c=personas',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: FileX,
        texto:
          'Eliminar o anular un acta desde Todas las actas: la pendiente o rechazada se elimina con su motivo; la firmada se anula y queda visible con su PDF.',
        permiso: 'inventario.actas.eliminar',
        enlace: '/inventario/actas',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: FileX,
        texto: 'Cierra sin firma, desde la misma lista, un acta que nadie va a firmar.',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: Bug,
        texto:
          'Al publicarse una versión nueva con {app} abierto, los menús ya no se quedan sin responder: la pantalla se recarga sola con la versión nueva.',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: Search,
        texto:
          'Las listas desplegables largas (técnicos, sedes, empresas, motivos) tienen buscador: escribe y filtra.',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: Filter,
        texto:
          'Las tablas recuerdan cómo las dejaste: la búsqueda, la página, el orden y los filtros quedan en la dirección. Al recargar, abrir el enlace en otra pestaña o compartirlo con un compañero, se ve exactamente lo mismo.',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: MoveRight,
        texto:
          'Transferir un equipo pide el precio de reposición: viene el que tenía, para confirmarlo o actualizarlo, y va en el acta de entrega de la nueva persona.',
        permiso: 'inventario.asignaciones.asignar',
        desde: '3.0.10',
      },
      {
        tipo: 'nuevo',
        icono: UserRound,
        texto:
          'Tu foto de Microsoft (la de Outlook y Teams) sale en el menú y en las fichas de las personas; si no tienes, tus iniciales.',
        desde: '3.0.9',
      },
      {
        tipo: 'nuevo',
        icono: ScreenShare,
        texto:
          'Acceso remoto en un clic: en la ficha del equipo, el código de AnyDesk o RustDesk abre el programa y se conecta; al lado, Copiar.',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
        desde: '3.0.9',
      },
      {
        tipo: 'nuevo',
        icono: Smartphone,
        texto:
          'Celulares con IMEI: al registrar un celular o tablet se pide su IMEI en vez del número de serie, y un IMEI 2 si es de doble SIM.',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos',
        desde: '3.0.9',
      },
      {
        tipo: 'nuevo',
        icono: Mail,
        texto:
          'Tu firma de correo, en tu dashboard: con el diseño de tu empresa, tu cargo y la dirección de tu sede al día. La descargas y la pones en Outlook.',
        enlace: '/',
      },
      {
        tipo: 'nuevo',
        icono: Mail,
        texto:
          'Firmas de correo para TI: sube el fondo de cada empresa (hecho en Illustrator), sus fuentes, y acomoda encima el nombre, el cargo, el correo, la dirección y el teléfono.',
        permiso: 'operaciones.firmas-correo.gestionar',
        enlace: '/operaciones/firmas-correo',
      },
      {
        tipo: 'nuevo',
        icono: MoveRight,
        texto:
          'Transferir un equipo de una persona a otra en un paso: se registran la devolución y la entrega, cada una con su acta.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'nuevo',
        icono: MapPin,
        texto:
          'Ubicación de los equipos fijos, como impresoras y PC: eliges la sede y el lugar, y si está en uso ahí.',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'nuevo',
        icono: FileText,
        texto:
          'Subir el acta firmada a mano en PDF (en el acta o en Mis actas › ⋯). TI la revisa y la acepta; si se subió otro archivo, Cambiar PDF firmado lo reemplaza.',
        enlace: '/inventario/actas',
      },
      {
        tipo: 'nuevo',
        icono: Merge,
        texto:
          'Unir los evidentes: en Calidad de datos › Personas duplicadas, une de una vez a cada persona sin usuario con la que se llama igual.',
        permiso: 'organizacion.personas.eliminar',
        enlace: '/inventario/calidad-datos',
      },
      {
        tipo: 'nuevo',
        icono: Pencil,
        texto:
          'Corregir una asignación mal registrada (persona o fecha) mientras su acta no esté firmada, y cerrar sin firma un acta que nadie firmará.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/calidad-datos',
      },
      {
        tipo: 'nuevo',
        icono: BadgeCheck,
        texto:
          'La ficha de cada persona muestra sus equipos y líneas con sus acciones: asignar, transferir, devolver y corregir.',
        permiso: 'organizacion.personas.ver',
        enlace: '/configuracion/catalogos?c=personas',
      },
      {
        tipo: 'nuevo',
        icono: BellRing,
        texto:
          'Calidad de datos avisa quién dejó la empresa con equipos, quién entró sin equipo y qué equipos fijos no tienen lugar.',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
      },
      {
        tipo: 'nuevo',
        icono: LayoutDashboard,
        texto:
          'Para TI y gerencia, el dashboard muestra cómo atiende la mesa de ayuda: tiempos, tickets a tiempo y tendencia de 6 meses.',
        permiso: 'dashboard.ver-inventario-global',
        enlace: '/',
      },
      {
        tipo: 'nuevo',
        icono: CalendarClock,
        texto:
          'Calendario de vacaciones del equipo de TI, mes a mes. Al solicitar y al aprobar se avisa si alguien más sale esos días.',
        permiso: 'operaciones.vacaciones.colaborador',
        enlace: '/operaciones/vacaciones',
        desde: '3.0.11',
      },
      {
        tipo: 'nuevo',
        icono: Signature,
        texto:
          'Si una firma salió vacía o es solo un punto, TI la devuelve con "Pedir firma de nuevo". Un toque suelto ya no cuenta como firma.',
        permiso: 'inventario.actas.regenerar',
        desde: '3.0.11',
      },
      {
        tipo: 'nuevo',
        icono: Wrench,
        texto:
          'Al crear varios equipos, el escaneo va uno por uno y te dice qué toca. No acepta una MAC donde va la serie, y tiene Deshacer y Saltar.',
        permiso: 'inventario.equipos.crear',
        desde: '3.0.11',
      },
      {
        tipo: 'nuevo',
        icono: CalendarClock,
        texto:
          'Vacaciones: ahora las aprueba una sola persona (con su suplente para sus propias vacaciones y cuando ella está de vacaciones). Se elige en Solicitudes › Áreas y aprobadores, junto a los demás aprobadores.',
        permiso: 'operaciones.vacaciones.editar',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: FileSpreadsheet,
        texto:
          'Cada colaborador de TI solicita sus vacaciones y su formato se llena solo. La gerencia lo revisa y firma sin descargarlo.',
        permiso: 'operaciones.vacaciones.colaborador',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: Wrench,
        texto:
          'Al registrar un soporte puedes adjuntar hasta 5 fotos, y las atenciones sin ticket se pueden corregir después.',
        permiso: 'soporte.tickets.atender',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: CircleCheck,
        texto:
          'Los avisos de Teams llegan como "Mesa de ayuda" y aclaran que se responde con el botón del aviso, no en ese chat.',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: CircleCheck,
        texto:
          'Al publicar una versión nueva ya no sale "Bad Gateway": aparece el aviso "Estamos actualizando {app}", que revisa solo cada pocos segundos y se quita cuando el sistema vuelve, sin perder lo que tenías escrito.',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: Wrench,
        texto:
          'Las garantías se llevan por intervenciones: anotas qué hizo el proveedor y si falta algo. El caso se cierra cuando queda solucionado.',
        permiso: 'inventario.equipos.cambiar-estado',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: ClipboardPen,
        texto:
          'Al generar un acta desde Calidad de datos ves todo lo que llevará y lo corriges ahí mismo.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: ShoppingCart,
        texto:
          'La ficha de la compra agrupa los equipos por modelo, resalta lo que cambia en cada uno y dice cuánto suman de más o de menos.',
        permiso: 'operaciones.compras.ver',
        enlace: '/operaciones/compras',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: Filter,
        texto:
          'Editar una compra › Aplicar en bloque: al elegir un modelo en "A qué equipos", la tabla muestra solo sus equipos y se proponen su empresa, precio y garantía.',
        permiso: 'operaciones.compras.editar',
        enlace: '/operaciones/compras',
        desde: '3.0.11',
      },
      {
        tipo: 'mejorado',
        icono: CircleCheck,
        texto:
          'Un equipo sin serie a la vista se guarda con N/A, S/N o «No visible», y cada modelo solo pide los datos de su tipo.',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: CircleCheck,
        texto:
          'Calidad de datos es más corta: corriges series repetidas y accesos remotos sin salir de la página.',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: Tags,
        texto:
          'Códigos que no se confunden con las etiquetas: actas ENT-2026-0001, DEV-… y VEN-…; tickets TIC-… y APP-…; solicitudes SOL-00001. Se buscan también por el código de antes.',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: LayoutDashboard,
        texto:
          'La solicitud se reordenó: el trabajo de TI al centro, y la persona y lo pedido a la derecha. El acta se envía al entregar.',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: Pencil,
        texto:
          'Editar un acta pendiente corrige también el precio de reposición, la condición, la fecha, el tipo, los accesorios y el nombre del PC, y se abre en un modal desde Todas las actas sin entrar a la ficha.',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto:
          'Asignar una solicitud a otro técnico es un permiso aparte (Asignar); con solo Atender, cada uno la toma para sí. Y ya no se puede asignar dos veces a quien ya la atiende.',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: Box,
        texto:
          'Crea varios equipos a la vez: los datos comunes una vez y las series pegadas de Excel, con la pistola lectora o con la cámara.',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: Tags,
        texto:
          'En la lista de Equipos, junto a un estado que no es «Asignado» (Reservado, En reparación, Inoperativo…) hay un ícono: al pasar el mouse dice por qué está así, quién lo puso y cuándo.',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: MoveRight,
        texto:
          'Al asignar o devolver un equipo desde Equipos (la lista o su ficha), al terminar te quedas en Equipos y no te lleva a Asignaciones.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: Tags,
        texto:
          'Si al crear un equipo elegiste mal la empresa o el tipo, al corregirlos en «Editar» también se corrige su etiqueta (si aún no tiene asignaciones ni actas). Luego reimprime su QR.',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: Box,
        texto:
          'Al crear un equipo, «Crear otro igual» deja todo puesto menos la serie, las MAC y el IMEI; también «Crear otro desde cero» o «Crear varios a la vez».',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: LayoutGrid,
        texto:
          'Las ventanas con mucha información son más anchas y en dos columnas, y los checklists tienen «Marcar todo».',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: UserRound,
        texto:
          'Tipo de documento en una lista (DNI, CARNÉ EXT., PASAPORTE, RUC), igual que viene de RR.HH.',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: ShoppingCart,
        texto:
          'En Compras, los precios van sin IGV, como en la orden, y se pueden aplicar a todos los equipos de un modelo a la vez.',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: FileText,
        texto:
          'Documentos de la compra: además del enlace, sube el PDF de la orden o la factura, y mira cualquiera de los dos antes de guardar.',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: LayoutDashboard,
        texto:
          'La ficha de la compra, renovada: el proveedor arriba, el total con su IGV, hasta cuándo dura la garantía (vigente, por vencer o vencida) y dónde está hoy cada equipo: a quién está asignado, disponible o en garantía.',
        permiso: 'operaciones.compras.ver-detalles',
        enlace: '/operaciones/compras',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: Signature,
        texto: 'En Mis actas, «Revisar y firmar» está en el menú ⋯ con las demás acciones.',
        enlace: '/inventario/actas',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: Mail,
        texto:
          'Firma de correo de cada persona: en su ficha de usuario, «Firma de correo» muestra cómo le sale y, si algo está mal, se corrige solo su firma sin tocar la plantilla de la empresa ni RR.HH.',
        permiso: 'operaciones.firmas-correo.gestionar',
        enlace: '/configuracion/catalogos?c=personas',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: FileX,
        texto:
          'Dar de baja sin firma: al dar de baja eliges si lleva el informe técnico que firma el gerente o solo el motivo y el porqué (robo, siniestro, devuelto al proveedor…), sin que nadie firme.',
        permiso: 'inventario.equipos.dar-baja',
        enlace: '/inventario/bajas',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: ScreenShare,
        texto:
          'En el ticket, el código de AnyDesk o RustDesk de la conexión remota abre el programa y se conecta.',
        enlace: '/soporte/tickets',
        desde: '3.0.10',
      },
      {
        tipo: 'mejorado',
        icono: CircleCheck,
        texto:
          'Ingresos sin equipo: marca a quien no lleva equipo (un operario) con su motivo y deja de salir; las marcadas se ven y se quitan abajo.',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.9',
      },
      {
        tipo: 'mejorado',
        icono: MapPin,
        texto:
          'Equipos fijos sin ubicación: marca sus notas, pulsa Ubicar equipos y elige una ubicación de la sede o créala ahí mismo.',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        desde: '3.0.9',
      },
      {
        tipo: 'mejorado',
        icono: ScreenShare,
        texto: 'Los íconos de AnyDesk y RustDesk salen junto a su código en la ficha del equipo.',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
        desde: '3.0.9',
      },
      {
        tipo: 'mejorado',
        icono: CircleCheck,
        texto:
          'Las Configuraciones de la ficha del equipo son las mismas del checklist del acta de entrega y toman lo marcado en su última acta.',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'mejorado',
        icono: History,
        texto:
          'La auditoría dice qué se hizo en una frase («Ubicación: Almacén (PIURA)», «Cargó imagen») y muestra nombres en vez de números o rutas de archivos.',
        permiso: 'seguridad.auditoria.ver',
        enlace: '/configuracion/seguridad?p=auditoria',
      },
      {
        tipo: 'mejorado',
        icono: Mail,
        texto:
          'Firma manual: elige la empresa, toma su plantilla, escribe o corrige los datos y descárgala (para quien aún no está en {app}).',
        permiso: 'operaciones.firmas-correo.gestionar',
        enlace: '/operaciones/firmas-correo',
      },
      {
        tipo: 'mejorado',
        icono: LayoutGrid,
        texto:
          'La ficha del equipo muestra solo la acción que toca (Asignar, Transferir, Devolver) y lo demás en Más acciones. Desde la tabla también se cambia el estado y se vende, sin entrar al equipo.',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'mejorado',
        icono: Wrench,
        texto:
          'Un equipo disponible que ya no funciona se marca Inoperativo con la falla en el motivo; si TI lo arregla, vuelve a Disponible.',
        permiso: 'inventario.equipos.cambiar-estado',
      },
      {
        tipo: 'mejorado',
        icono: Smartphone,
        texto:
          'El celular muestra en su ficha el número de su línea con el logo del operador (se sube en Operadores); el logo también sale en Líneas.',
        permiso: 'inventario.equipos.ver-detalle',
      },
      {
        tipo: 'mejorado',
        icono: Headset,
        texto:
          'Tickets: un ticket queda En espera hasta que su técnico pulsa Atender (recién ahí pasa a En atención). Nuevas tarjetas: Por resolver y En espera.',
        enlace: '/soporte/tickets',
      },
      {
        tipo: 'mejorado',
        icono: Tags,
        texto:
          'Imprimir etiquetas por rango: escribe desde qué etiqueta hasta cuál (PLXCMP0012 a PLXCMP0024) y desmarca las que no quieras.',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'mejorado',
        icono: Image,
        texto:
          'Los programas de acceso remoto llevan su ícono y las aplicaciones su imagen, al crearlas o editarlas.',
        permiso: 'inventario.equipos.editar',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto:
          'El caso de garantía guarda el formato del proveedor en PDF: se adjunta al cerrarlo o después, aunque ya esté cerrado.',
        permiso: 'inventario.equipos.cambiar-estado',
      },
      {
        tipo: 'mejorado',
        icono: Sparkles,
        texto:
          'Nuevo nombre y logo, también en la app instalada: si el navegador te pide revisar la actualización, pulsa Actualizar.',
      },
      {
        tipo: 'mejorado',
        icono: LayoutDashboard,
        texto:
          'El dashboard te dice "Lo que tienes que hacer": actas por firmar, solicitudes por aprobar y tickets que esperan tu respuesta.',
        enlace: '/',
      },
      {
        tipo: 'mejorado',
        icono: Search,
        texto:
          'El buscador (Ctrl+K) también hace cosas: escribe «asignar» o «nuevo ticket» y te lleva directo.',
      },
      {
        tipo: 'mejorado',
        icono: Pencil,
        texto:
          'En Personas, ⋯ › Asignar usuario; la empresa, la sede y el cargo se buscan escribiendo.',
        permiso: 'organizacion.personas.editar',
        enlace: '/configuracion/catalogos?c=personas',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto:
          'Al sincronizar con Microsoft se corrige el DNI de quien ya estaba con otro, y los duplicados se reconocen aunque el nombre esté en otro orden o sin tildes.',
        permiso: 'organizacion.personas.ver',
      },
      {
        tipo: 'corregido',
        icono: FileSpreadsheet,
        texto:
          'Carga inicial en una base nueva: una fila podía rechazarse diciendo que su id "ya es de" otra fila de la misma hoja recién creada (por ejemplo, un área hija antes que su área padre). Ya no pasa.',
        permiso: 'sistema.carga-inicial',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: BellRing,
        texto:
          'Los avisos de error quedaban detrás de la ventana abierta. Ahora siempre se ven por encima.',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: FileText,
        texto:
          'Un acta de devolución sin informe técnico quedaba trabada. Ahora TI puede hacer el informe o seguir sin él desde la misma acta.',
        permiso: 'inventario.asignaciones.devolver',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: MapPin,
        texto:
          'Un equipo asignado sin persona, como una impresora, ya se puede dejar inoperativo o dar de baja.',
        permiso: 'inventario.equipos.cambiar-estado',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: FileX,
        texto:
          'Al dar de baja un equipo se guarda también el porqué que escribiste y el código del informe.',
        permiso: 'inventario.equipos.cambiar-estado',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: Pencil,
        texto:
          'En Mis actas, quien administra actas ve "Editar" en el menú ⋯ de sus actas pendientes, sin tener que entrar al acta.',
        permiso: 'inventario.actas.regenerar',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: FileText,
        texto:
          'La constancia de entrega dice NUEVO o USADO y lista los accesorios según lo que se entregó.',
        permiso: 'inventario.actas.ver',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: Signature,
        texto:
          'Quien emite el acta sale con el nombre de su cuenta de Microsoft. Las actas firmadas quedan como se firmaron.',
        permiso: 'inventario.actas.ver',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: Mail,
        texto:
          'Las actas llevan el correo de la empresa, no el personal. Las firmadas quedan como se firmaron.',
        permiso: 'inventario.actas.ver-todas',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: FileText,
        texto:
          'Los PDF de las órdenes de compra salían en blanco en el visor: venían con un enlace http y el navegador los bloqueaba. Ahora se abren por https.',
        permiso: 'operaciones.compras.ver',
        desde: '3.0.11',
      },
      {
        tipo: 'corregido',
        icono: MapPin,
        texto:
          'La sede que le pones a una persona ya no se pierde al abrir su ficha. Con "Sin sede" vuelve a tomar la de RR.HH.',
        permiso: 'seguridad.usuarios.editar',
        enlace: '/configuracion/catalogos?c=personas',
        desde: '3.0.10',
      },
    ],
  },
  {
    version: '2.9',
    fecha: '2026-11-16',
    titulo: 'Un dashboard y un perfil nuevos',
    resumen:
      'El dashboard estrena diseño y te dice qué atender primero; tu perfil, el de cada usuario y el de cada persona muestran la misma ficha con los datos al día de RR.HH.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: BadgeCheck,
        texto:
          'En Personas, el nombre abre su ficha: su empresa, su trabajo, a quién reporta (con el correo de su jefe y de su gerente) y su usuario, si tiene.',
        permiso: 'organizacion.personas.ver',
        enlace: '/configuracion/catalogos?c=personas',
        desde: '2.9.0',
      },
      {
        tipo: 'nuevo',
        icono: Merge,
        texto:
          'Une personas duplicadas: sus equipos, líneas y firmas pasan a la correcta con su fecha original.',
        permiso: 'organizacion.personas.eliminar',
        enlace: '/inventario/calidad-datos',
        desde: '2.9.1',
      },
      {
        tipo: 'mejorado',
        icono: LayoutDashboard,
        texto:
          'Nuevo diseño del dashboard: un saludo más grande con la fecha, un mensaje que te dice qué atender primero y un banner con el nombre del sistema.',
        enlace: '/',
        desde: '2.9.0',
      },
      {
        tipo: 'mejorado',
        icono: BadgeCheck,
        texto:
          'Mi perfil se rediseñó: la portada con el logo de tu empresa, tu trabajo, a quién reportas con su correo y tu identificación, con los datos al día de RR.HH. Abajo del menú ahora ves tu correo en vez de tu rol.',
        desde: '2.9.0',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto:
          'El detalle de un usuario muestra la misma ficha que Mi perfil, con el correo de su jefe y de su gerente; sus roles y permisos quedan uno al lado del otro.',
        permiso: 'seguridad.usuarios.ver',
        enlace: '/configuracion/catalogos?c=personas',
        desde: '2.9.0',
      },
    ],
  },
  {
    version: '2.8',
    fecha: '2026-11-10',
    titulo: 'Un menú más ordenado y datos más completos',
    resumen:
      'Lo tuyo (actas, mantenimientos y vacaciones) está junto en "Lo mío", tu equipo se ve con su foto y su nombre, y Calidad de datos ayuda a completar fotos, accesos remotos y gerentes.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: FileX,
        texto:
          'Un informe de baja rechazado se corrige y se reenvía con el mismo código, y guarda su historial.',
        permiso: 'inventario.equipos.dar-baja',
        enlace: '/inventario/bajas',
        desde: '2.8.10',
      },
      {
        tipo: 'nuevo',
        icono: FileX,
        texto:
          'Si te toca firmar informes de baja como gerente, los tienes en Lo mío › Mis informes de baja, con el número de los que te esperan.',
        enlace: '/inventario/bajas',
        desde: '2.8.10',
      },
      {
        tipo: 'nuevo',
        icono: ShieldCheck,
        texto:
          'Envía un equipo a garantía desde su ficha y registra si lo repararon, lo reemplazaron o rechazaron el caso.',
        permiso: 'inventario.equipos.cambiar-estado',
        desde: '2.8.7',
      },
      {
        tipo: 'nuevo',
        icono: Wrench,
        texto:
          'Registrar soporte: lo que TI atendió en un equipo sin que nadie generara un ticket queda en su pestaña Soporte, con el problema, la solución y la fecha.',
        permiso: 'soporte.tickets.atender',
        enlace: '/inventario/equipos',
        desde: '2.8.7',
      },
      {
        tipo: 'nuevo',
        icono: Image,
        texto:
          'Calidad de datos revisa tres cosas más: modelos sin foto (con "Subir foto" en la misma lista), computadoras sin acceso remoto y áreas sin gerente.',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        desde: '2.8.0',
      },
      {
        tipo: 'mejorado',
        icono: Building2,
        texto:
          '"Actualizar áreas" primero muestra lo que cambiaría (áreas nuevas, gerentes y jefes con el de antes y el nuevo, y los gerentes de RR.HH. que aún no tienen usuario) y solo se guarda al pulsar "Aplicar cambios".',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/configuracion/areas',
        desde: '2.8.18',
      },
      {
        tipo: 'mejorado',
        icono: Building2,
        texto:
          'La ficha de una empresa muestra sus sedes según dónde tiene equipos y personas, con cuántos de cada uno; ya no se vinculan a mano. La hoja empresa_sede salió de la plantilla de Carga inicial.',
        permiso: 'inventario.empresas.ver',
        enlace: '/configuracion/catalogos?c=empresas',
        desde: '2.8.13',
      },
      {
        tipo: 'mejorado',
        icono: Pencil,
        texto:
          'En Registro maestro › Personas puedes corregir los datos de una persona con ⋯ › Editar (nombre, documento, correo, empresa, sede, cargo y área), y la lista muestra el nombre completo de la empresa.',
        permiso: 'organizacion.personas.editar',
        enlace: '/configuracion/catalogos?c=personas',
        desde: '2.8.11',
      },
      {
        tipo: 'mejorado',
        icono: FileCheck,
        texto:
          'El checklist del acta depende del equipo: 17 puntos para una computadora, solo los suyos para un celular y ninguno para un periférico.',
        permiso: 'inventario.asignaciones.asignar',
        desde: '2.8.10',
      },
      {
        tipo: 'mejorado',
        icono: BellRing,
        texto:
          'Si tienes abierto el chat de un ticket, sus respuestas ya no salen como aviso emergente ni suman en la campana: solo suena.',
        enlace: '/soporte/tickets',
        desde: '2.8.10',
      },
      {
        tipo: 'mejorado',
        icono: BellRing,
        texto:
          'Eliges por dónde te llegan los avisos: en tu perfil, la sección Notificaciones tiene Correo, Teams y Página (avisos emergentes en el navegador o celular). La solicitud ya no pregunta "¿Cómo te avisamos?".',
        desde: '2.8.9',
      },
      {
        tipo: 'mejorado',
        icono: ClipboardPen,
        texto:
          'Un ingreso nuevo pide nombre, documento, cargo, empresa, sede, área y fecha de ingreso, y lo aprueba el gerente del área a la que entra la persona. Ya no se repite quién aprueba.',
        enlace: '/soporte/solicitudes',
        desde: '2.8.9',
      },
      {
        tipo: 'mejorado',
        icono: Building2,
        texto:
          'Las empresas de la pantalla de ingreso se eligen en Registro maestro › Empresas con "Mostrar en la pantalla de ingreso" y su orden; las que no tienen logo no salen.',
        permiso: 'inventario.empresas.editar',
        enlace: '/configuracion/catalogos?c=empresas',
        desde: '2.8.9',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto:
          'En una garantía atendida en el sitio, el usuario sigue usando el equipo. Los días fuera se cuentan solo si el proveedor se lo lleva.',
        permiso: 'inventario.equipos.cambiar-estado',
        desde: '2.8.8',
      },
      {
        tipo: 'mejorado',
        icono: Headset,
        texto:
          'Al reportar un ticket, los tipos y las categorías explican mejor qué va en cada una (por ejemplo, Red: sin internet, WiFi o VPN). Los accesos nuevos al SIGA se piden por Solicitudes.',
        enlace: '/soporte/tickets',
        desde: '2.8.8',
      },
      {
        tipo: 'mejorado',
        icono: FileSpreadsheet,
        texto:
          'Si subiste una lista de solicitudes desactualizada, en Carga inicial › Solicitudes puedes borrar solo las importadas y volver a importar la lista al día. Las creadas en {app}, los equipos y sus asignaciones no se tocan.',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/configuracion/datos',
        desde: '2.8.6',
      },
      {
        tipo: 'mejorado',
        icono: Headset,
        texto:
          'Los módulos de SIGA tienen responsables: el ticket le llega al disponible con menos tickets en atención.',
        permiso: 'soporte.catalogos.gestionar',
        enlace: '/configuracion/catalogos?c=reportar',
        desde: '2.8.5',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto:
          'Tus solicitudes las aprueba tu gerente según RR.HH., y tu área también sale de ahí.',
        enlace: '/soporte/solicitudes',
        desde: '2.8.4',
      },
      {
        tipo: 'mejorado',
        icono: Box,
        texto:
          'Al registrar un equipo ves la etiqueta que tendrá, y el formulario solo pide los datos de su tipo.',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos',
        desde: '2.8.4',
      },
      {
        tipo: 'mejorado',
        icono: Sparkles,
        texto:
          'Las novedades ya no salen en una ventana al entrar: púlsalas en la versión del menú ("{app} v…"). Un punto celeste te indica que hay novedades que aún no viste.',
        desde: '2.8.3',
      },
      {
        tipo: 'mejorado',
        icono: ShieldCheck,
        texto:
          'Las solicitudes las aprueba solo el gerente del área (antes, el primer filtro si el área lo tiene): el jefe ya no aprueba. Las que esperaban al jefe pasaron al gerente.',
        enlace: '/soporte/solicitudes',
        desde: '2.8.2',
      },
      {
        tipo: 'mejorado',
        icono: Headset,
        texto:
          'Nuevo ticket: el acceso remoto se pide solo si eliges una computadora, y al enviar te dice qué falta completar. Si no eliges el equipo, el técnico lo elige entre los tuyos.',
        enlace: '/soporte/tickets',
        desde: '2.8.2',
      },
      {
        tipo: 'mejorado',
        icono: Wrench,
        texto:
          'Los programas de acceso remoto (RustDesk, AnyDesk…) se administran en Catálogos de soporte › Acceso remoto: agrega, ordena o desactiva sin cambiar el sistema.',
        permiso: 'soporte.catalogos.gestionar',
        enlace: '/configuracion/catalogos?c=reportar',
        desde: '2.8.2',
      },
      {
        tipo: 'mejorado',
        icono: BellRing,
        texto:
          'La campana agrupa tus avisos por día (Hoy, Ayer, Esta semana), con pestañas "Todas" y "Sin leer", el módulo de cada aviso con su color y "Ver más" para los anteriores.',
        desde: '2.8.1',
      },
      {
        tipo: 'mejorado',
        icono: ClipboardPen,
        texto:
          '"Nueva solicitud" y "Asignar equipo" van por pasos y terminan con un resumen para revisar. Lo que escribes queda como borrador en tu dispositivo: si sales, puedes continuar donde lo dejaste.',
        enlace: '/soporte/solicitudes',
        desde: '2.8.1',
      },
      {
        tipo: 'mejorado',
        icono: LayoutGrid,
        texto:
          'Todas las pantallas usan el mismo ancho y el mismo encabezado; en pantallas medianas la columna lateral pasa debajo para no apretar el formulario.',
        desde: '2.8.1',
      },
      {
        tipo: 'mejorado',
        icono: LayoutDashboard,
        texto:
          'La ficha de tu equipo muestra su foto y su nombre (por ejemplo, Lenovo ThinkPad E15), la etiqueta para copiarla y el botón "Tiene un problema".',
        enlace: '/',
        desde: '2.8.0',
      },
      {
        tipo: 'mejorado',
        icono: Headset,
        texto:
          'Reportes de soporte: las cifras de arriba se leen mejor (en dos filas) y los promedios dicen si son en tiempo corrido o en horas de oficina.',
        permiso: 'soporte.reportes.ver',
        desde: '2.8.0',
      },
      {
        tipo: 'mejorado',
        icono: MoveRight,
        texto:
          'Mis actas, Mis mantenimientos y Mis vacaciones ahora están juntas en el grupo "Lo mío" del menú, debajo del Dashboard.',
        enlace: '/inventario/actas',
        desde: '2.8.0',
      },
      {
        tipo: 'mejorado',
        icono: MoveRight,
        texto:
          'Carga inicial pasó al grupo "Sistema". "Compra / Alquiler" ahora se llama "Compras y alquileres" y "Áreas de solicitudes", "Áreas y aprobadores".',
        permiso: 'sistema.carga-inicial',
        enlace: '/configuracion/datos',
        desde: '2.8.0',
      },
      {
        tipo: 'corregido',
        icono: Building2,
        texto:
          'Los gerentes y jefes de las áreas salen solo de RR.HH.: si RR.HH. no tiene gerente para un área, queda sin gerente. Ya no se propone al jefe de Microsoft, que no está al día.',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/configuracion/areas',
        desde: '2.8.19',
      },
      {
        tipo: 'corregido',
        icono: Building2,
        texto:
          'Una solicitud ya no va a otro gerente cuando el tuyo aún no tiene usuario: se te avisa.',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/configuracion/areas',
        desde: '2.8.17',
      },
      {
        tipo: 'corregido',
        icono: FileSpreadsheet,
        texto:
          'Carga inicial: la plantilla descargada trae las fechas de las hojas de líneas como fecha. Antes Excel las guardaba como número y, al volver a subirla sin tocarla, la hoja asignaciones_lineas daba un error por fila.',
        permiso: 'sistema.carga-inicial',
        enlace: '/configuracion/datos',
        desde: '2.8.16',
      },
      {
        tipo: 'corregido',
        icono: Image,
        texto:
          'Al subir, tomar o quitar la foto de un modelo o el logo de una empresa ya no sale un aviso detrás de la ventana: el cambio se ve ahí mismo y el aviso queda para cuando guardas.',
        permiso: 'inventario.modelos.editar',
        enlace: '/configuracion/catalogos?c=modelos',
        desde: '2.8.15',
      },
      {
        tipo: 'corregido',
        icono: Smartphone,
        texto:
          'En Carga inicial › Listas de Microsoft, si ya cargaste el inventario de equipos puedes subir después el de líneas: cada lista se carga por separado y la ya cargada se marca como tal.',
        permiso: 'sistema.carga-inicial',
        enlace: '/configuracion/datos',
        desde: '2.8.14',
      },
      {
        tipo: 'corregido',
        icono: Camera,
        texto:
          'En el celular, "Tomar foto" abre la cámara trasera dentro de {app} (antes algunos celulares abrían la frontal). En la misma ventana puedes cambiar de cámara o usar la cámara del sistema.',
        desde: '2.8.12',
      },
      {
        tipo: 'corregido',
        icono: FileCheck,
        texto:
          'El acta de devolución dice cómo regresó el equipo: INOPERATIVO si fue por avería (antes decía "Usado") o su estado físico. Su checklist repite el de la entrega, y un celular ya no aparece con "Activación de Windows".',
        permiso: 'inventario.actas.ver-todas',
        enlace: '/inventario/actas',
        desde: '2.8.10',
      },
      {
        tipo: 'corregido',
        icono: FileX,
        texto:
          'Inventario › Actas › Informes de baja ya no aparece en el menú de los empleados: es de TI.',
        desde: '2.8.10',
      },
    ],
  },
  {
    version: '2.7',
    fecha: '2026-11-09',
    titulo: 'Solicitudes que no se quedan trabadas',
    resumen:
      'La bandeja de solicitudes dice en qué paso va cada una y cuánto lleva esperando, se aprueba con un clic desde la lista o el correo, {app} le recuerda al aprobador que no responde y TI atiende con una lista de tareas.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: Headset,
        texto:
          'Acceso remoto al reportar: antes de enviar un ticket confirmas el ID de tu RustDesk, AnyDesk u otro programa (o lo escribes si no lo tenía); queda en la ficha de tu equipo para que TI se conecte sin preguntarte.',
        enlace: '/soporte/tickets',
        desde: '2.7.1',
      },
      {
        tipo: 'nuevo',
        icono: CircleCheck,
        texto:
          'Aprobar con un clic: en "Por aprobar" cada solicitud trae los botones Aprobar y Rechazar, y el botón del correo o de Teams abre la solicitud con la ventana de aprobar lista.',
        enlace: '/soporte/solicitudes',
        desde: '2.7.0',
      },
      {
        tipo: 'nuevo',
        icono: BellRing,
        texto:
          'Recordatorios al aprobador: si una solicitud espera un día de oficina sin respuesta, {app} se lo recuerda por campana, correo y Teams (hasta 3 veces); con el último también avisa a TI.',
        desde: '2.7.0',
      },
      {
        tipo: 'nuevo',
        icono: ClipboardPen,
        texto:
          'Tareas de TI: al tomar una solicitud se arma una tarea por cada cosa pedida (correo, SIGA, SAP, IA, equipos); al marcar la última, la solicitud se completa sola y se avisa a quien la pidió.',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
        desde: '2.7.0',
      },
      {
        tipo: 'nuevo',
        icono: Box,
        texto:
          'Asignar el equipo desde la solicitud: "Asignar equipo" abre la asignación con la persona ya puesta; la asignación y su acta quedan vinculadas a la solicitud.',
        permiso: 'inventario.asignaciones.asignar',
        desde: '2.7.0',
      },
      {
        tipo: 'nuevo',
        icono: LayoutDashboard,
        texto:
          'Reportes de soporte: cuánto tarda cada paso de las solicitudes (filtro, jefe, gerencia, TI) y una tabla de aprobadores con lo que tardan y lo que tienen pendiente; también en el Excel.',
        permiso: 'soporte.reportes.ver',
        desde: '2.7.0',
      },
      {
        tipo: 'mejorado',
        icono: History,
        texto:
          'El menú muestra la versión exacta de {app} (por ejemplo, v2.7.4) y en Novedades cada cambio dice en qué versión llegó.',
        desde: '2.7.4',
      },
      {
        tipo: 'mejorado',
        icono: LayoutGrid,
        texto:
          'Las solicitudes se separan en bandejas: por aprobar, sin aprobador, por atender, en atención, completadas y las tuyas.',
        enlace: '/soporte/solicitudes',
        desde: '2.7.3',
      },
      {
        tipo: 'mejorado',
        icono: FileSpreadsheet,
        texto:
          'Carga inicial ordenada en pestañas: Inventario, Listas de Microsoft, Solicitudes (aquí está ahora "Importar lista") y Limpieza.',
        permiso: 'sistema.carga-inicial',
        enlace: '/configuracion/datos',
        desde: '2.7.3',
      },
      {
        tipo: 'mejorado',
        icono: LayoutDashboard,
        texto:
          'Tus equipos salen en el inicio con su foto y su nombre, y desde ahí reportas un problema.',
        enlace: '/',
        desde: '2.7.2',
      },
      {
        tipo: 'mejorado',
        icono: LayoutGrid,
        texto:
          'La bandeja de solicitudes es más clara: dice qué se pide y para quién, una línea con los pasos (Filtro, Jefe, Gerencia, TI) marca en cuál va, a quién espera y desde hace cuánto (en rojo desde 2 días).',
        enlace: '/soporte/solicitudes',
        desde: '2.7.0',
      },
      {
        tipo: 'mejorado',
        icono: Wrench,
        texto:
          'Tickets: el estado cambia solo (al responder o al marcar como resuelto) y el panel Gestión muestra los equipos de quien reportó para elegirlos con un clic.',
        permiso: 'soporte.tickets.atender',
        enlace: '/soporte/tickets',
        desde: '2.7.0',
      },
      {
        tipo: 'mejorado',
        icono: Filter,
        texto:
          'Sincronizar con Microsoft: al pulsar una tarjeta (nuevos, actualizados, omitidos…) la tabla muestra solo esas cuentas.',
        permiso: 'seguridad.usuarios.crear',
        desde: '2.7.0',
      },
      {
        tipo: 'corregido',
        icono: Search,
        texto:
          'Al crear o editar un área de solicitudes, el buscador de usuarios (primer filtro, jefe y gerente) vuelve a filtrar por nombre o correo.',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/configuracion/areas',
        desde: '2.7.0',
      },
    ],
  },
  {
    version: '2.6',
    fecha: '2026-11-07',
    titulo: 'Avisos por correo y Teams, tickets más claros y guías paso a paso',
    resumen:
      'Los avisos de tickets y solicitudes llegan también por correo y al chat de Teams (en el celular), los tickets esperan y recuerdan tu respuesta, y la Ayuda te muestra en la pantalla real dónde hacer clic.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: BellRing,
        texto:
          'Avisos por correo y Teams: cuando tu ticket o solicitud avanza (en atención, te respondieron, aprobada, resuelta…) te llega un correo de {app} y un mensaje en tu chat de Teams, también en el celular.',
      },
      {
        tipo: 'nuevo',
        icono: Sparkles,
        texto:
          '"Muéstrame cómo" te guía paso a paso en la pantalla real, resaltando dónde hacer clic.',
      },
      {
        tipo: 'nuevo',
        icono: Headset,
        texto:
          'Tickets "Esperando usuario": cuando TI te escribe, el ticket espera tu respuesta y te lo recuerda cada 4 horas de oficina (hasta 3 veces); si no respondes, se avisa al técnico.',
        enlace: '/soporte/tickets',
      },
      {
        tipo: 'nuevo',
        icono: LayoutGrid,
        texto:
          'Tickets: nueva tarjeta "Cerrados" y un botón ⓘ en cada tarjeta que explica qué tickets cuenta.',
        enlace: '/soporte/tickets',
      },
      {
        tipo: 'mejorado',
        icono: ArrowUpDown,
        texto:
          'La prioridad del ticket se muestra con flechas (baja ↓, media =, alta ↑, crítica ⚠) en vez de barras que parecían señal de celular.',
        enlace: '/soporte/tickets',
      },
      {
        tipo: 'mejorado',
        icono: Undo2,
        texto:
          'Un ticket cerrado se puede reabrir durante una semana; después queda como constancia y se reporta uno nuevo.',
        enlace: '/soporte/tickets',
      },
      {
        tipo: 'mejorado',
        icono: CalendarClock,
        texto: 'Los plazos ("Vence en…", "A tiempo") solo los ve TI.',
        enlace: '/soporte/tickets',
      },
      {
        tipo: 'corregido',
        icono: Bug,
        texto:
          'Al crear un ticket o una solicitud ya no salen dos avisos en pantalla, ni al técnico que recibe el ticket.',
      },
    ],
  },
  {
    version: '2.5',
    fecha: '2026-11-06',
    titulo:
      'Primer filtro e importación de solicitudes, eliminar del registro maestro y Excel de líneas',
    resumen:
      'Las solicitudes pasan primero por un primer filtro antes del jefe y el gerente y se importan desde la lista de Microsoft, las sedes y los catálogos de líneas que nada usa se pueden eliminar y las líneas se exportan a Excel.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: ShieldCheck,
        texto:
          'Solicitudes: cada área puede tener un primer filtro que aprueba antes que el jefe y el gerente (3 aprobaciones). Se configura en Áreas de solicitudes, y con un clic se pone en todas las áreas.',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/configuracion/areas',
      },
      {
        tipo: 'nuevo',
        icono: BadgeCheck,
        texto:
          'Si eres el primer filtro de un área, sus solicitudes te llegan primero: las ves en "Por aprobar" y, al aprobarlas, pasan al jefe del área.',
        enlace: '/soporte/solicitudes',
      },
      {
        tipo: 'nuevo',
        icono: ClipboardPen,
        texto:
          'Importa las solicitudes de la lista de Microsoft con su número, su estado y sus vistos buenos.',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/soporte/solicitudes',
      },
      {
        tipo: 'nuevo',
        icono: FileSpreadsheet,
        texto:
          'Líneas: botón Excel para descargar todas las líneas de la búsqueda y los filtros que tengas puestos.',
        permiso: 'inventario.lineas.ver',
        enlace: '/inventario/lineas',
      },
      {
        tipo: 'mejorado',
        icono: MapPin,
        texto:
          'Sedes: además de desactivarlas, ahora se pueden eliminar las que no usa nada (sin equipos, personas, solicitudes ni tickets); si algo la usa, {app} dice qué.',
        permiso: 'inventario.sedes.eliminar',
        enlace: '/configuracion/catalogos?c=sedes',
      },
      {
        tipo: 'mejorado',
        icono: Smartphone,
        texto:
          'Operadores, Planes y Contratos de líneas también se pueden eliminar si nada los usa (sin planes, contratos ni líneas).',
        permiso: 'inventario.operadores.eliminar',
        enlace: '/configuracion/catalogos?c=operadores',
      },
      {
        tipo: 'mejorado',
        icono: BadgeCheck,
        texto:
          'Registro Maestro › Personas: quién está activo y quién no, con el estado de su usuario. Solo las activas salen al asignar; su estado sigue al de su usuario y las que no tienen usuario se activan aquí.',
        permiso: 'organizacion.personas.ver',
        enlace: '/configuracion/catalogos?c=personas',
        desde: '2.5.1',
      },
    ],
  },
  {
    version: '2.4',
    fecha: '2026-11-05',
    titulo: 'Líneas móviles, informe de baja y la primera carga desde las listas de Microsoft',
    resumen:
      'Las líneas se registran y se entregan con el celular, dar de baja un equipo genera su informe para que lo firme el gerente y la primera carga se hace directo con las listas de Microsoft.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: Smartphone,
        texto:
          'Líneas: quién tiene cada número, en qué equipo está el chip, su plan, su precio (con descuento si aplica) y su contrato. Se registran, se asignan "solo chip", se devuelven y tienen su historial.',
        permiso: 'inventario.lineas.ver',
        enlace: '/inventario/lineas',
      },
      {
        tipo: 'nuevo',
        icono: Smartphone,
        texto:
          'Al asignar un celular, tablet o módem se elige su línea: {app} propone la que ya tiene el equipo y avisa si la línea está en otro equipo o la tiene otra persona (solo se quita forzando, con motivo). Sale en el acta.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'nuevo',
        icono: FileText,
        texto:
          'Registro Maestro: Operadores, Planes de líneas (con su precio con descuento) y Contratos de líneas, para que una línea nueva no se escriba a mano con otro nombre u otro precio.',
        permiso: 'inventario.operadores.ver',
        enlace: '/configuracion/catalogos?c=planes',
      },
      {
        tipo: 'nuevo',
        icono: FileX,
        texto:
          'Informe técnico de baja (OSFC-TI-FT-03): al dar de baja un equipo se llena el formato y se envía al gerente del área, elegido por su DNI, para que lo firme. Se ven en Actas › Informes de baja.',
        permiso: 'inventario.equipos.dar-baja',
        enlace: '/inventario/bajas',
      },
      {
        tipo: 'nuevo',
        icono: Signature,
        texto:
          'Si te toca firmar un informe de baja como gerente, te llega el aviso: revísalo en Actas › Informes de baja y fírmalo o recházalo con un motivo.',
        enlace: '/inventario/bajas',
      },
      {
        tipo: 'nuevo',
        icono: FileSpreadsheet,
        texto:
          'La primera carga se hace con las listas de Microsoft, cruzadas con lo que trajo la sincronización.',
        permiso: 'sistema.carga-inicial',
        enlace: '/configuracion/datos',
      },
      {
        tipo: 'mejorado',
        icono: ClipboardPen,
        texto:
          'Asignar equipo se adapta al tipo de equipo: el nombre y usuario del PC y el checklist solo en computadoras. Además se indica si el equipo se entrega nuevo o usado y los accesorios entregados; ambos salen en el acta.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'mejorado',
        icono: Tags,
        texto:
          'Tipo de activo tiene categoría (Cómputo, Móvil, Conectividad o Periférico): decide qué se pide al asignar sus equipos.',
        permiso: 'inventario.tipo-activos.ver',
        enlace: '/configuracion/catalogos?c=tipos',
      },
      {
        tipo: 'mejorado',
        icono: Filter,
        texto:
          'Las listas desplegables tienen el diseño de {app} en todas las pantallas (con buscador cuando son largas).',
      },
      {
        tipo: 'mejorado',
        icono: ShoppingCart,
        texto:
          'Compras: se quitó el tipo de cambio (queda la moneda). Las compras cargadas desde la lista ya muestran el número de la orden y su total.',
        permiso: 'operaciones.compras.ver',
        enlace: '/operaciones/compras',
      },
      {
        tipo: 'mejorado',
        icono: Building2,
        texto:
          'Empresas: además de desactivarlas, ahora se pueden eliminar las que no usa nada (sin equipos, personas, líneas, compras ni solicitudes); si algo la usa, {app} dice qué.',
        permiso: 'inventario.empresas.eliminar',
        enlace: '/configuracion/catalogos?c=empresas',
      },
    ],
  },
  {
    version: '2.3',
    fecha: '2026-11-04',
    titulo: 'Empresas y Sedes, fotos con la cámara y la carga de datos que corrige',
    resumen:
      'Empresas y sedes se administran en {app}, las fotos se toman desde la cámara, las etiquetas se imprimen a medida y la carga de datos corrige lo que ya está en {app}.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: Building2,
        texto:
          'Empresas en el Registro Maestro: crear, editar y activar o desactivar, con su logo para las etiquetas. Al hacer clic en la razón social se abre su ficha con sus datos y sus sedes, que se vinculan o desvinculan ahí mismo.',
        permiso: 'inventario.empresas.ver',
        enlace: '/configuracion/catalogos?c=empresas',
      },
      {
        tipo: 'nuevo',
        icono: Building2,
        texto:
          'Las empresas que no pertenecen al holding (leasing, alquiler) se marcan como externas: sus equipos salen como "Alquilado" en Equipos y en el filtro Modalidad.',
        permiso: 'inventario.empresas.ver',
        enlace: '/configuracion/catalogos?c=empresas',
      },
      {
        tipo: 'nuevo',
        icono: MapPin,
        texto:
          'Sedes en el Registro Maestro: crear, editar y activar o desactivar, con cuántos equipos y personas tiene cada una.',
        permiso: 'inventario.sedes.ver',
        enlace: '/configuracion/catalogos?c=sedes',
      },
      {
        tipo: 'nuevo',
        icono: Camera,
        texto:
          '"Tomar foto": en el celular abre la cámara y en la computadora la cámara web, en las fotos del acta, las evidencias del equipo, el informe de mantenimiento y los adjuntos de tickets.',
      },
      {
        tipo: 'nuevo',
        icono: Tags,
        texto:
          'Etiquetas: marca los equipos que quieras y imprime solo sus etiquetas, o escribe una etiqueta a mano con vista previa. Ahora llevan la marca y el modelo, y el logo de su empresa.',
        permiso: 'inventario.equipos.ver',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'nuevo',
        icono: FileSpreadsheet,
        texto:
          'La carga de datos también corrige lo que ya existe, y muestra cada cambio antes de guardarlo.',
        permiso: 'sistema.carga-inicial',
        enlace: '/configuracion/datos',
      },
      {
        tipo: 'mejorado',
        icono: LayoutDashboard,
        texto:
          'Dashboard más limpio: un saludo sencillo, un resumen con las cifras que importan y "Requiere tu atención" al lado. {app} trae su propia letra (Inter), igual en todas las computadoras y celulares.',
      },
      {
        tipo: 'mejorado',
        icono: FileSpreadsheet,
        texto:
          'Carga de datos: una barra de progreso muestra en qué hoja y fila va la revisión o la carga, y cuánto tiempo lleva.',
        permiso: 'sistema.carga-inicial',
        enlace: '/configuracion/datos',
      },
      {
        tipo: 'mejorado',
        icono: MapPin,
        texto:
          'En Empresas y Sedes, los equipos que se cuentan son los que están en uso o disponibles: ya no se suman los inactivos.',
        permiso: 'inventario.sedes.ver',
      },
    ],
  },
  {
    version: '2.2',
    fecha: '2026-11-03',
    titulo: 'Más cómoda en el celular, actas más claras y compras más rápidas',
    resumen:
      'Filtros que se ajustan solos, actas que se leen antes de firmar, documentos sin salir de {app} y compras más fáciles de llenar.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: Filter,
        texto:
          'Filtros en cascada en Equipos: cada filtro solo muestra lo que tiene equipos con los demás filtros (al elegir "Impresora", solo sus fabricantes, modelos y sedes) y cuántos hay de cada uno.',
        permiso: 'inventario.equipos.ver',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'nuevo',
        icono: Signature,
        texto:
          'Antes de firmar un acta se leen sus términos (lo que aceptas con tu firma) y se aceptan; recién después se firma.',
      },
      {
        tipo: 'nuevo',
        icono: FileText,
        texto:
          'Los documentos y PDF (actas, informes, compras, licencias, adjuntos de tickets) se ven dentro de {app}, sin abrir otra pestaña, con "Descargar" a mano.',
      },
      {
        tipo: 'nuevo',
        icono: Pencil,
        texto:
          'Un acta que aún no se firma se puede editar: corregir sus datos y agregar o quitar fotos. Desde Calidad de datos, "Editar acta (agregar fotos)".',
        permiso: 'inventario.actas.regenerar',
      },
      {
        tipo: 'nuevo',
        icono: ShoppingCart,
        texto:
          'Compras: "Aplicar a todos" pone la misma empresa, precio o garantía (meses) en todos los equipos de una vez.',
        permiso: 'operaciones.compras.editar',
        enlace: '/operaciones/compras',
      },
      {
        tipo: 'nuevo',
        icono: Percent,
        texto: 'Compras: el IGV se ingresa como porcentaje (18 % por defecto) o como monto.',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras',
      },
      {
        tipo: 'mejorado',
        icono: Smartphone,
        texto:
          'En el celular: las listas cargan solas al bajar, el botón "+" se encoge al desplazarte, los filtros y el menú "⋯" se abren como hojas desde abajo y puedes jalar hacia abajo para actualizar.',
      },
      {
        tipo: 'mejorado',
        icono: FileCheck,
        texto:
          'La ficha del acta dice claro en qué estado está y qué falta, muestra la foto del equipo y ya no repite datos; en el celular, firmar y rechazar quedan siempre a mano.',
        permiso: 'inventario.actas.ver',
      },
      {
        tipo: 'mejorado',
        icono: LayoutGrid,
        texto:
          'Las tarjetas de resumen filtran la tabla al tocarlas (Todas las actas) y los conteos de Mesa de ayuda del Dashboard abren Tickets con esa bandeja.',
      },
      {
        tipo: 'mejorado',
        icono: ShoppingCart,
        texto:
          'Detalle de una compra: los equipos van de a 10 con buscador y con su serie; al editar, "Volver" y "Guardar" regresan al detalle, y la suma de los equipos frente al total se ve siempre.',
        permiso: 'operaciones.compras.ver-detalles',
        enlace: '/operaciones/compras',
      },
      {
        tipo: 'mejorado',
        icono: Headset,
        texto:
          'En la conversación de un ticket se lee "tomó el ticket" o "reasignó el ticket de X a Y".',
      },
      {
        tipo: 'mejorado',
        icono: FileText,
        texto:
          'Los PDF se abren con "Ver PDF" (antes "Imprimir / PDF"): para imprimir, usa el botón de imprimir del visor.',
        permiso: 'inventario.actas.descargar-pdf',
      },
      {
        tipo: 'mejorado',
        icono: Smartphone,
        texto:
          'En el celular, Equipos ya no repite el botón de escanear arriba: está en la barra de abajo. Los filtros están en el botón junto al buscador.',
        permiso: 'inventario.equipos.ver',
      },
      {
        tipo: 'corregido',
        icono: Bug,
        texto:
          'Compras: el aviso "la suma de los equipos supera el total" ya no aparece cuando la suma es igual al total.',
        permiso: 'operaciones.compras.editar',
      },
    ],
  },
  {
    version: '2.1',
    fecha: '2026-11-02',
    titulo: 'Mantenimientos programados y una app más cómoda',
    resumen:
      'Programa mantenimientos con informe y firma, encuentra todo con Ctrl K e instala {app} en tu celular.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: Wrench,
        texto:
          'Mantenimientos programados: programa los equipos y el técnico, avisa a los usuarios, llena el informe con fotos y recibe la firma o el rechazo, con PDF e historial en la ficha del equipo.',
        permiso: 'inventario.mantenimientos.ver',
        enlace: '/inventario/mantenimientos',
      },
      {
        tipo: 'nuevo',
        icono: ClipboardPen,
        texto:
          '"Mis mantenimientos": revisa y firma (o rechaza) los informes de mantenimiento de tus equipos.',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/mantenimientos/mios',
      },
      {
        tipo: 'nuevo',
        icono: Search,
        texto:
          'Búsqueda global: pulsa Ctrl K (o ⌘ K) para encontrar equipos, personas, tickets y pantallas desde cualquier lugar.',
      },
      {
        tipo: 'nuevo',
        icono: Smartphone,
        texto:
          '{app} se instala como app en el celular o la computadora y te avisa con notificaciones.',
      },
      {
        tipo: 'nuevo',
        icono: WifiOff,
        texto:
          'El informe de mantenimiento se puede llenar sin conexión: se guarda en el equipo y se envía al volver la señal.',
        permiso: 'inventario.mantenimientos.atender',
      },
      {
        tipo: 'nuevo',
        icono: Image,
        texto:
          'Foto de cada modelo (Registro maestro › Modelos): la ficha del equipo muestra su propia foto o, si no tiene, la de su modelo.',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/configuracion/catalogos?c=modelos',
      },
      { tipo: 'nuevo', icono: BellRing, texto: 'Aviso cuando te reasignan un ticket.' },
      {
        tipo: 'nuevo',
        icono: CalendarClock,
        texto: 'Aviso cuando cambian las fechas de tus vacaciones.',
        permiso: 'operaciones.vacaciones.colaborador',
      },
      {
        tipo: 'nuevo',
        icono: BellRing,
        texto: 'Aviso de licencias por vencer.',
        permiso: 'inventario.licencias.ver',
        enlace: '/software/licencias',
      },
      {
        tipo: 'nuevo',
        icono: FileCheck,
        texto: 'TI recibe un aviso cuando un acta se firma o se rechaza.',
        permiso: 'inventario.actas.ver-todas',
      },
      {
        tipo: 'nuevo',
        icono: ShoppingCart,
        texto: 'Aviso al usuario cuando se anula la venta de su equipo.',
      },
      {
        tipo: 'nuevo',
        icono: FileCheck,
        texto:
          'Equipos asignados sin acta firmada (Calidad de datos): genera el acta para que el usuario la firme, una por una o varias a la vez con el tipo y el precio de reposición, o sube el PDF del acta firmada en papel.',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/calidad-datos',
      },
      {
        tipo: 'nuevo',
        icono: History,
        texto:
          'Historial de cambios del equipo: en la pestaña Historial de su ficha, "Cambios en los datos" muestra quién cambió qué y cuándo, con el valor anterior y el nuevo.',
        permiso: 'inventario.equipos.ver-detalle',
      },
      {
        tipo: 'nuevo',
        icono: History,
        texto:
          'Auditoría (Seguridad › Auditoría): todos los cambios en los datos de {app}, con usuario, fecha, valor anterior y nuevo; filtra por tipo de dato, usuario y fechas.',
        permiso: 'seguridad.auditoria.ver',
        enlace: '/configuracion/seguridad?p=auditoria',
      },
      {
        tipo: 'mejorado',
        icono: ArrowUpDown,
        texto: 'Las tablas se ordenan con un clic en el título de cada columna.',
      },
      {
        tipo: 'mejorado',
        icono: Undo2,
        texto:
          'Al volver de una ficha, la tabla queda como estaba: misma búsqueda, filtros, página y orden.',
      },
      {
        tipo: 'mejorado',
        icono: LayoutGrid,
        texto: 'El dashboard muestra los mantenimientos pendientes.',
        permiso: 'inventario.mantenimientos.ver',
        enlace: '/',
      },
      {
        tipo: 'mejorado',
        icono: Signature,
        texto: 'Las actas guardan la firma de TI con la que se emitieron, para auditoría.',
        permiso: 'inventario.actas.ver-todas',
      },
      {
        tipo: 'mejorado',
        icono: Ellipsis,
        texto:
          'Las acciones de cada fila de las tablas (Ver, Editar, etc.) ahora están en el botón "⋯" al final de la fila.',
      },
      {
        tipo: 'mejorado',
        icono: ClipboardPen,
        texto: '"Mis mantenimientos" está en el menú Actas, junto a "Mis Actas".',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/mantenimientos/mios',
      },
      {
        tipo: 'corregido',
        icono: Bug,
        texto: 'Al editar un equipo se ven su tipo y su modelo.',
        permiso: 'inventario.equipos.editar',
      },
      { tipo: 'corregido', icono: Bug, texto: 'El RUC de las empresas se muestra correctamente.' },
      {
        tipo: 'corregido',
        icono: Bug,
        texto: 'El estado "ACTIVO O SUBSIDIADO" de RR.HH. cuenta como activo.',
        permiso: 'seguridad.usuarios.ver',
      },
    ],
  },
  {
    version: '2.0',
    fecha: '2026-10-21',
    titulo: 'La nueva {app}',
    resumen:
      '{app} renovada: más rápida, se ve bien en el celular y entras con tu cuenta de Microsoft.',
    cambios: [
      {
        tipo: 'nuevo',
        icono: LayoutGrid,
        texto: 'Dashboard con tus pendientes, tus equipos, tus tickets y tus solicitudes.',
        enlace: '/',
      },
      {
        tipo: 'nuevo',
        icono: Headset,
        texto:
          'Mesa de ayuda: tickets con conversación y archivos, solicitudes con aprobación del jefe y la gerencia, reportes y catálogos.',
        enlace: '/soporte/tickets',
      },
      {
        tipo: 'nuevo',
        icono: Box,
        texto:
          'Inventario: equipos con QR y etiquetas, calidad de datos, software y licencias, registro maestro y firmas de usuarios.',
        permiso: 'inventario.equipos.ver',
        enlace: '/inventario/equipos',
      },
      {
        tipo: 'nuevo',
        icono: FileCheck,
        texto: 'Actas de entrega y devolución con firma en pantalla y PDF.',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/actas',
      },
      {
        tipo: 'nuevo',
        icono: BadgeCheck,
        texto:
          'Operaciones: asignaciones y devoluciones de equipos, vacaciones con formato en Excel y firma, y compras o alquileres.',
        permiso: 'inventario.asignaciones.ver',
      },
      {
        tipo: 'nuevo',
        icono: CalendarClock,
        texto: 'Mis vacaciones: sube tu formato y sigue su estado.',
        permiso: 'operaciones.vacaciones.colaborador',
        enlace: '/operaciones/vacaciones',
      },
      {
        tipo: 'nuevo',
        icono: ShieldCheck,
        texto:
          'Seguridad: usuarios desde Microsoft y RR.HH., roles y permisos, y carga inicial desde Excel.',
        permiso: 'seguridad.usuarios.ver',
        enlace: '/configuracion/catalogos?c=personas',
      },
    ],
  },
]
