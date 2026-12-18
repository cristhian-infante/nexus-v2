import {
  lucideArrowLeftRight,
  lucideBookOpen,
  lucideBox,
  lucideCalendarDays,
  lucideClipboardList,
  lucideDatabase,
  lucideHeadset,
  lucideLayoutGrid,
  lucidePackage,
  lucideShieldCheck,
  lucideShoppingCart,
  lucideWrench,
  lucideSmartphone,
} from '@ng-icons/lucide';

/**
 * Guía "Cómo funciona": pasos cortos por módulo, con los mismos nombres de botones y campos que las
 * pantallas. Cuando una pantalla cambie, se actualiza aquí su paso (y, si es algo nuevo, su nota en
 * novedades.datos.ts). Sin capturas: texto e íconos.
 */

/** Una tarea con sus pasos */
export interface TareaAyuda {
  titulo: string;
  pasos: string[];
  /** Solo la ve quien tiene este permiso (sin permiso, todos) */
  permiso?: string;
  /** La pantalla donde empieza */
  enlace?: string;
  /** Recorrido guiado ("Muéstrame cómo") por la pantalla real (ver recorridos.ts) */
  recorrido?: string;
}

export interface SeccionAyuda {
  /** Va en la dirección: /ayuda/{id} */
  id: string;
  titulo: string;
  icono: string;
  descripcion: string;
  /** Pantallas de esta sección: el botón "?" abre la sección de la pantalla actual (la ruta más larga que la contiene) */
  rutas: string[];
  tareas: TareaAyuda[];
}

export const ICONOS_AYUDA = {
  lucideArrowLeftRight,
  lucideBookOpen,
  lucideBox,
  lucideCalendarDays,
  lucideClipboardList,
  lucideDatabase,
  lucideHeadset,
  lucideLayoutGrid,
  lucidePackage,
  lucideShieldCheck,
  lucideShoppingCart,
  lucideWrench,
  lucideSmartphone,
};

export const SECCIONES_AYUDA: SeccionAyuda[] = [
  {
    id: 'general',
    titulo: 'Lo básico',
    icono: 'lucideLayoutGrid',
    descripcion: 'El dashboard, el menú, las tablas, los avisos y tu perfil.',
    rutas: ['/', '/settings/profile', '/dashboard/equipos', '/novedades'],
    tareas: [
      {
        titulo: 'Entender el dashboard',
        enlace: '/',
        pasos: [
          'Al entrar ves "Esto es lo que tienes pendiente hoy": tus pendientes, tus equipos, tus tickets y tus solicitudes.',
          'Con "Reportar un problema" creas un ticket y con "Nueva solicitud" pides accesos o equipos.',
          'Haz clic en cualquier elemento para abrir su ficha.',
        ],
      },
      {
        titulo: 'Usar las tablas',
        pasos: [
          'Escribe en el buscador o usa los filtros de arriba de la tabla.',
          'Haz clic en el título de una columna para ordenar: un clic ascendente, otro descendente y otro quita el orden.',
          'Las acciones de cada fila (Ver, Editar, Asignar…) están en el botón "⋯" al final de la fila.',
          'Al volver de una ficha, la tabla queda con la misma búsqueda, filtros, página y orden.',
        ],
      },
      {
        titulo: 'Buscar desde cualquier pantalla',
        pasos: [
          'Pulsa Ctrl K (⌘ K en Mac) o el buscador de la barra de arriba.',
          'Escribe una etiqueta, un nombre o un código.',
          'Elige el resultado para abrirlo.',
        ],
      },
      {
        titulo: 'Ver tus avisos',
        pasos: [
          'La campana de la barra de arriba muestra tus avisos agrupados por día; un clic en uno abre la pantalla correspondiente.',
          'Con la pestaña "Sin leer" ves solo los pendientes, y con "Ver más" los anteriores.',
          'Con "Marcar todas" los das por leídos; también puedes silenciar el sonido.',
          'Con "Activa los avisos en tu escritorio" te llegan aunque Nexus esté en otra pestaña.',
        ],
      },
      {
        titulo: 'Elegir por dónde te llegan los avisos',
        enlace: '/settings/profile',
        pasos: [
          'Abre tu perfil (tu nombre, abajo del menú) y busca la sección Notificaciones.',
          'Correo y Teams valen para todos tus avisos: solicitudes, tickets, actas y mantenimientos. Se guardan al instante.',
          'Página activa los avisos emergentes en ese navegador o celular: se activa en cada dispositivo.',
          'La campana de Nexus siempre muestra tus avisos, elijas lo que elijas.',
        ],
      },
      {
        titulo: 'Instalar Nexus en el celular',
        pasos: [
          'Abre Nexus en el navegador del celular.',
          'En el menú del navegador elige "Instalar app" o "Agregar a la pantalla de inicio".',
          'Abajo tienes Inicio, tus accesos, el botón Escanear (QR de equipos) y Menú.',
        ],
      },
      {
        titulo: 'Ver tu perfil y la versión',
        pasos: [
          'Haz clic en tu nombre, al pie del menú lateral (debajo va tu correo): verás la portada con el logo de tu empresa, tu trabajo, a quién reportas (con su correo) y tu identificación, con los datos al día de RR.HH.',
          'Debajo de tu nombre, "Nexus v…" abre las Novedades de cada versión; un punto celeste junto a ella indica que hay novedades que aún no viste.',
          'El botón "?" de la barra de arriba abre esta guía en la sección de la pantalla en la que estás.',
        ],
      },
    ],
  },
  {
    id: 'tickets',
    titulo: 'Tickets',
    icono: 'lucideHeadset',
    descripcion: 'Reportar un problema a TI y atenderlo.',
    rutas: ['/soporte/tickets', '/soporte/reportes', '/soporte/catalogos'],
    tareas: [
      {
        titulo: 'Crear un ticket',
        recorrido: 'crear-ticket',
        permiso: 'soporte.tickets.crear',
        enlace: '/soporte/tickets/nuevo',
        pasos: [
          'Entra a Mesa de ayuda › Tickets y pulsa "Nuevo ticket" (o "Reportar un problema" en el dashboard).',
          'En "¿Con qué necesitas ayuda?" elige Soporte técnico o SIGA y aplicaciones, y luego la Categoría.',
          'Escribe el Título y la Descripción; puedes pegar capturas con Ctrl V y adjuntar archivos.',
          'Elige la Sede y, si aplica, el Equipo. Si no lo eliges, el técnico lo elegirá entre tus equipos.',
          'Pulsa "Enviar ticket". Si falta algo, se marca en rojo y te avisamos qué completar.',
          'Si elegiste una computadora, confirma el ID de tu programa de acceso remoto (RustDesk, AnyDesk…) o escríbelo si no aparece; lo ves al abrir el programa. Te avisaremos cuando TI responda.',
        ],
      },
      {
        titulo: 'Programas de acceso remoto (TI)',
        permiso: 'soporte.catalogos.gestionar',
        enlace: '/soporte/catalogos',
        pasos: [
          'Entra a Mesa de ayuda › Catálogos de soporte, pestaña "Acceso remoto".',
          'Con "Nuevo programa" agregas uno; el Orden define cuál se propone primero al reportar un ticket.',
          'Desactívalo para que deje de ofrecerse: los equipos que ya lo tienen lo conservan. Solo se elimina si ningún equipo lo usa.',
        ],
      },
      {
        titulo: 'Responsables de aplicaciones y módulos de SIGA (TI)',
        permiso: 'soporte.catalogos.gestionar',
        enlace: '/soporte/catalogos',
        pasos: [
          'Entra a Mesa de ayuda › Catálogos de soporte, pestaña de Módulos de SIGA o de Aplicaciones, y edita uno.',
          'En Responsables marca a uno o más técnicos: sus tickets le llegan al que esté disponible y tenga menos tickets en atención.',
          'Sin responsables, el ticket se reparte por zona y categoría según Técnicos y cobertura; si nadie coincide, lo reparte el jefe.',
        ],
      },
      {
        titulo: 'Registrar un soporte sin ticket (TI)',
        permiso: 'soporte.tickets.atender',
        enlace: '/inventario/equipos',
        pasos: [
          'Abre la ficha del equipo y pulsa "Registrar soporte" (o en la lista de equipos, menú ⋯ › "Registrar soporte").',
          'Escribe el problema, la solución y, si fue antes, la fecha y hora. Queda a tu nombre en la pestaña Soporte, marcado "Sin ticket".',
          'Si quieres, agrega hasta 5 fotos con "Agregar" (en el celular puedes tomarlas con la cámara). Se ven en el historial y entre las evidencias del equipo.',
          'Si te equivocaste o faltó información, pulsa el lápiz de esa atención: puedes corregir el problema, la solución, la fecha y agregar o quitar fotos (también con el recuadro "Foto" del historial).',
          'Si te equivocaste, bórralo con el tacho (también se borran sus fotos): solo se borran los registrados sin ticket.',
        ],
      },
      {
        titulo: 'Enviar un equipo a garantía (TI)',
        permiso: 'inventario.equipos.cambiar-estado',
        enlace: '/inventario/garantias',
        pasos: [
          'En la ficha del equipo pulsa "Enviar a garantía" (o en la lista, menú ⋯ › "Enviar a garantía"). El proveedor viene de la compra y te dice si la garantía está vigente.',
          'Escribe el N° de caso del proveedor y la falla. El usuario sigue usando el equipo (sigue asignado); no se puede abrir otro caso ni cambiar su estado a mano hasta cerrarlo.',
          'Cada vez que el técnico del proveedor venga, en Garantías en curso (pulsa el caso) o en la pestaña Soporte del equipo pulsa "Registrar intervención": anota qué hizo y si quedó solucionado. El equipo nunca deja de estar en uso.',
          'Si falta algo (una pieza, otra visita), elige qué falta, escríbelo ("pantalla nueva") y su fecha estimada: el caso sigue abierto con el mismo número y en la lista se ve "Falta: …". Cuando vuelva, registra otra intervención en el mismo caso.',
          'Si el proveedor se lo lleva, pulsa "Se lo llevó el proveedor": pasa a "En reparación" (sigue asignado) y desde esa fecha se cuentan los días fuera. Cuando vuelva, pulsa "El proveedor lo devolvió" (es la misma intervención: solucionado o falta algo).',
          'Cuando queda solucionado eliges: Reparado, Reemplazado (escribe la serie del nuevo: se registra, el anterior se devuelve con su acta y pasa a inactivo, y te lleva a asignar el nuevo a la misma persona) o Rechazado (si se lo habían llevado, queda inoperativo). Cada intervención puede llevar el formato del proveedor en PDF.',
          'Si no lo tenías al cerrar, en el caso pulsa "Subir formato (PDF)": se puede aunque ya esté cerrado, y "Ver formato de garantía" lo abre.',
          'En Inventario › Garantías en curso ves los casos abiertos: los que esperan al técnico y los que se llevó el proveedor; los de más de 15 días salen en rojo.',
        ],
      },
      {
        titulo: 'Seguir y cerrar tu ticket',
        recorrido: 'bandeja-tickets',
        pasos: [
          'Abre el ticket desde Tickets o desde el dashboard.',
          'Cuando TI te escribe, el ticket queda "Esperando usuario": respóndele en la Conversación. Si no respondes, te lo recordamos cada 4 horas de oficina (campana, correo y Teams).',
          'Cuando TI lo resuelva, responde "¿Se solucionó tu problema?": "Sí, cerrar ticket" o "No, sigue fallando".',
          'Un ticket cerrado se puede reabrir durante una semana; después, reporta uno nuevo.',
        ],
      },
      {
        titulo: 'Atender un ticket (TI)',
        permiso: 'soporte.tickets.ver-todos',
        pasos: [
          'Abre el ticket y pulsa "Atender" (o "Tomar ticket" si aún no tiene responsable): recién ahí pasa de En espera a En atención. Con Responsable lo asignas a otra persona.',
          'En la Conversación elige "Respuesta pública" o "Nota interna" y pulsa Enviar.',
          'En Gestión cambia el Estado y la Prioridad, y al resolver llena "¿Cuál fue el problema?" y "Solución aplicada".',
          'Pulsa "Guardar cambios".',
        ],
      },
      {
        titulo: 'Ver los reportes',
        permiso: 'soporte.reportes.ver',
        enlace: '/soporte/reportes',
        pasos: [
          'Entra a Mesa de ayuda › Reportes.',
          'Elige las fechas Desde y Hasta en los filtros de arriba.',
          'Revisa los tickets creados y resueltos, la carga por técnico y lo que se pide en las solicitudes; con "Exportar a Excel" los descargas.',
        ],
      },
    ],
  },
  {
    id: 'solicitudes',
    titulo: 'Solicitudes',
    icono: 'lucideClipboardList',
    descripcion: 'Pedir accesos, cuentas o equipos, y aprobarlos.',
    rutas: ['/soporte/solicitudes'],
    tareas: [
      {
        titulo: 'Crear una solicitud',
        recorrido: 'nueva-solicitud',
        permiso: 'soporte.solicitudes.crear',
        enlace: '/soporte/solicitudes/nueva',
        pasos: [
          'Entra a Mesa de ayuda › Solicitudes y pulsa "Nueva solicitud".',
          'Paso 1, "¿Para quién es?": elige "Para mí" o "Para un ingreso nuevo" (con sus datos: nombre, fecha de ingreso, cargo, jefe…) y pulsa Siguiente.',
          'Paso 2, "¿Qué necesita?": activa lo que pides: Correo y licencias, Accesos a SIGA, Acceso a SAP, Cuentas de IA o Equipos y telefonía.',
          'Paso 3, "Revisar y enviar": revisa el resumen (con "Cambiar" vuelves a un paso) y pulsa "Enviar solicitud".',
          'Lo que escribes queda como borrador en tu dispositivo: si sales sin enviar, al volver pulsa "Continuar donde la dejé".',
        ],
      },
      {
        titulo: 'Cómo se aprueba',
        pasos: [
          'Si el área tiene primer filtro, él la revisa primero; luego la aprueba tu gerente según RR.HH. (el que figura en tu ficha de Planillas) y al final TI la atiende. Tu área también sale de RR.HH. Un ingreso nuevo lo aprueba el gerente del área a la que entra la persona. El jefe no aprueba.',
          'Si te toca aprobar, en Solicitudes › "Por aprobar" cada fila tiene ✓ (Aprobar) y ✕ (Rechazar, con un motivo); también puedes abrirla y usar "Te toca aprobar esta solicitud".',
          'El botón "Revisar y aprobar" del correo o de Teams abre la solicitud con la ventana de aprobar lista.',
          'Si no respondes en un día de oficina, Nexus te lo recuerda (hasta 3 veces); con el último también avisa a TI.',
          'En la bandeja, la columna Avance dice en qué paso va, a quién espera y desde hace cuánto (en rojo desde 2 días de oficina).',
          'Mientras no se atienda, quien la pidió puede "Cancelar solicitud".',
        ],
      },
      {
        titulo: 'Atender una solicitud (TI)',
        permiso: 'soporte.solicitudes.atender',
        enlace: '/soporte/solicitudes',
        pasos: [
          'En Solicitudes › "Por atender" abre una aprobada y pulsa "Tomarla yo" (con el permiso Asignar, también puedes pasársela a otro técnico).',
          'En "Atención de TI" marca cada cosa a medida que la haces (crear el correo, dar los accesos). Cualquiera de TI marca lo suyo y queda quién lo hizo.',
          'En cada equipo pedido pulsa "Elegir laptop" (o el que sea): solo aparecen los de ese tipo; eliges uno y se asigna con su acta. "Cambiar" lo reemplaza mientras el acta no se firme.',
          'Si el equipo está en otra sede o en camino, pulsa "Por llegar" y pon la fecha estimada; te lo recordamos si vence sin entregarlo.',
          'Con algo listo y cosas pendientes, pulsa "Entregar lo listo": se avisa lo que ya tiene y se envían a firmar sus actas; queda Pendiente por completar.',
          'Cuando todo esté hecho, pulsa "Completar solicitud". Si hay que corregir algo después, quien tiene el permiso Reabrir la reabre con su motivo.',
        ],
      },
      {
        titulo: 'Importar las solicitudes de la lista de Microsoft (TI)',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/sistema/carga-inicial',
        pasos: [
          'Exporta la lista "Solicitudes" de Microsoft a CSV.',
          'En Sistema › Carga inicial abre la pestaña "Solicitudes", elige el CSV y pulsa "Importar": se crean con su número, su estado y sus vistos buenos (VB Administración es el primer filtro y VB Gerencia, el gerente). Las que ya están no se repiten.',
          'Las que no tenían quién las apruebe quedan en la tarjeta "Sin aprobador" de Solicitudes: ábrelas, elige su área y pulsa "Enviar a aprobar".',
          'Si subiste una lista desactualizada, pulsa "Borrar las importadas" en esa misma pestaña y vuelve a importar el CSV al día. Las creadas en Nexus, los equipos y sus asignaciones se quedan.',
        ],
      },
      {
        titulo: 'Atender una solicitud (TI)',
        permiso: 'soporte.solicitudes.configurar',
        pasos: [
          'Al aprobarse, el aviso le llega al responsable y al suplente de lo que pide (correo, SIGA, SAP, IA o equipos); si nadie está elegido, a todo TI.',
          'Abre la solicitud aprobada y pulsa "Tomarla yo" (cualquiera de TI puede, si el responsable está ocupado). Quien tiene el permiso de asignar, o el responsable o suplente de lo que pide, elige en "La atiende" a otro de TI y pulsa Asignar.',
          'Si pidió equipos, vincula los equipos entregados.',
          'Pulsa "Marcar como completada" y luego Completar.',
          'Los aprobadores de cada área (primer filtro y gerente) y los responsables por tipo de pedido (con su suplente) se configuran en Mesa de ayuda › Áreas y aprobadores.',
        ],
      },
    ],
  },
  {
    id: 'equipos',
    titulo: 'Equipos',
    icono: 'lucideBox',
    descripcion: 'Registrar equipos, imprimir sus etiquetas QR y mantener los datos en orden.',
    rutas: ['/inventario/equipos', '/inventario/calidad-datos'],
    tareas: [
      {
        titulo: 'Registrar un equipo',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos/nuevo',
        pasos: [
          'Entra a Inventario › Equipos y pulsa "Nuevo equipo".',
          'En Información básica llena los campos marcados con *: Empresa, Sede, Fabricante, Tipo de activo, Modelo, N° de serie y Color. Un celular o tablet pide su IMEI en vez del número de serie, y el IMEI 2 si es de doble SIM (15 dígitos). Si el equipo no tiene la serie a la vista, escribe N/A o «No visible»: se guarda sin serie.',
          'Al elegir la empresa y el tipo verás la etiqueta que tendrá y la última usada. Si sale un aviso, a la empresa o al tipo le falta su abreviatura: agrégala en Empresas o Tipos de activo.',
          'Los datos de red dependen del tipo: una computadora pide MAC WiFi, dominio y sistema operativo; un celular, una impresora o un módem no tienen dominio ni acceso remoto y sus datos de red son opcionales.',
          'Si quieres, agrega las fotos del registro inicial y pulsa "Crear equipo": se le asigna su etiqueta.',
          'En la ventana que sale, "Crear otro igual" deja todo puesto menos la serie, las MAC y el IMEI, para seguir con el siguiente.',
        ],
      },
      {
        titulo: 'Registrar muchos equipos de una vez (una compra)',
        permiso: 'inventario.equipos.crear',
        enlace: '/inventario/equipos/lote',
        pasos: [
          'En Inventario › Equipos pulsa "Crear varios" (o, en una compra, "Crear equipos nuevos").',
          'Elige una sola vez lo común: empresa, sede, fabricante, tipo, modelo, color, sistema y aplicaciones.',
          'Pulsa "Escanear con la cámara": se va equipo por equipo. Arriba dice qué toca ("Equipo 3 · Escanea la MAC WiFi"): primero la serie, luego su MAC, y pasa solo al siguiente equipo.',
          'Elige qué escanear de cada equipo con los botones "De cada equipo" (por ejemplo, agrega la MAC Ethernet). Si un equipo no tiene ese dato, pulsa Saltar; si leíste algo mal, Deshacer.',
          'El recuadro se pone verde al leer y rojo si lo leído no corresponde (una MAC donde va la serie, o algo que ya está en otro equipo): no se anota y vuelve a pedir el mismo dato.',
          'En la computadora también puedes pegar columnas de Excel o usar la pistola lectora: Enter pasa de la serie a la MAC del mismo equipo y luego al siguiente. Con varias cámaras (como DroidCam), elígela arriba a la derecha: queda recordada.',
          'Revisa las etiquetas y lo marcado en rojo (series repetidas o ya registradas) y pulsa "Crear". Al terminar puedes registrar la compra con esos equipos.',
          'Lo que avanzas queda guardado en el dispositivo: si la página se recarga o el celular cierra la pestaña, sigues donde lo dejaste. "Empezar de cero" lo borra.',
        ],
      },
      {
        titulo: 'Imprimir etiquetas QR',
        permiso: 'inventario.equipos.ver-detalle',
        enlace: '/inventario/equipos',
        pasos: [
          'En Equipos filtra los que quieres y pulsa "Etiquetas (N)"; para uno solo, usa "Imprimir etiqueta" en su ficha.',
          'Elige el Tamaño de la etiqueta y revisa la vista previa.',
          'Pulsa Imprimir.',
        ],
      },
      {
        titulo: 'Escanear el QR de un equipo',
        permiso: 'inventario.equipos.ver',
        pasos: [
          'En el celular toca "Escanear" (el botón del centro de abajo); en la computadora, "Escanear QR" en Equipos.',
          'Apunta la cámara a la etiqueta: se abre la ficha del equipo.',
        ],
      },
      {
        titulo: 'Revisar la ficha de un equipo',
        permiso: 'inventario.equipos.ver-detalle',
        pasos: [
          'Abre el equipo desde Equipos (botón "⋯" › Ver) o escaneando su QR.',
          'Las pestañas muestran Resumen, Software y configuración, Evidencias, Compra y licencias, Soporte e Historial (asignaciones y mantenimientos).',
          'Arriba están Asignar, Devolver, Cambiar estado y Editar, según tus permisos.',
        ],
      },
      {
        titulo: 'Reservar un equipo para alguien',
        permiso: 'inventario.equipos.cambiar-estado',
        pasos: [
          'En la ficha del equipo (o en el menú "⋯" de Equipos) pulsa "Cambiar estado" y elige Reservado.',
          'En "¿Para quién?" busca a la persona por DNI o nombre; en "¿Para qué?" elige el motivo (con "Otro", cuéntalo en el detalle).',
          'Si la reserva tiene fecha límite, ponla en "¿Hasta cuándo?". Pulsa "Cambiar estado".',
          'Para entregarlo, pulsa Asignar: la persona de la reserva ya viene elegida. Si ya no va, cambia el estado a Disponible para liberarlo.',
          'Las reservas vencidas y los equipos reservados sin persona aparecen en Calidad de datos › Reservas por revisar.',
        ],
      },
      {
        titulo: 'Dar de baja un equipo',
        permiso: 'inventario.equipos.dar-baja',
        enlace: '/inventario/bajas',
        pasos: [
          'En la ficha del equipo pulsa "Cambiar estado", elige Inactivo y pulsa "Continuar al informe de baja" (un equipo asignado primero se devuelve).',
          'Revisa los datos propuestos del informe (sucursal, ubicación, unidad funcional, usuario) y escribe el detalle de la revisión y el concepto técnico.',
          'En "Firma del gerente de área" escribe su DNI y elígelo.',
          'Pulsa "Dar de baja y enviar a firmar": el equipo queda inactivo y el gerente recibe el aviso para firmar el informe.',
          'Si la baja no necesita informe ni firma (robo, siniestro, devuelto al proveedor…), elige "Sin firma" arriba del formulario: solo pones el motivo y por qué, y queda registrada al instante como "Sin firma".',
        ],
      },
      {
        titulo: 'Firmar un informe de baja (gerente)',
        enlace: '/inventario/bajas',
        pasos: [
          'Abre el aviso de la campana o entra a Lo mío › Mis informes de baja (el número indica cuántos te esperan).',
          'Revisa el informe (o pulsa "Ver PDF") y pulsa Firmar; dibuja tu firma y confirma.',
          'Si algo no está bien, pulsa Rechazar y escribe el motivo: TI recibe el aviso, lo corrige con "Corregir y reenviar" y te vuelve a llegar para firmar.',
        ],
      },
      {
        titulo: 'Corregir la calidad de datos',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/calidad-datos',
        pasos: [
          'Entra a Inventario › Calidad de datos.',
          'Revisa cada sección: MAC incompletas o repetidas, números de serie repetidos, licencias con más instalaciones que puestos, equipos asignados sin acta firmada y software duplicado.',
          'En Ingresos sin equipo, si la persona no lleva equipo (un operario), pulsa No necesita equipo y escribe el motivo: deja de salir. Abajo ves a las marcadas y las quitas si cambia.',
          'Al pulsar un equipo, una persona o un acta se abre en un modal sin salir de la página. En Series repetidas, Corregir cambia solo la serie; en Sin acceso remoto, Agregar acceso remoto guarda uno o varios programas con su ID.',
        ],
      },
    ],
  },
  {
    id: 'asignaciones',
    titulo: 'Asignaciones y actas',
    icono: 'lucideArrowLeftRight',
    descripcion: 'Entregar un equipo, firmar el acta y recibirlo de vuelta.',
    rutas: ['/inventario/asignaciones', '/inventario/actas'],
    tareas: [
      {
        titulo: 'Asignar un equipo',
        recorrido: 'asignar-equipo',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/asignaciones/nueva',
        pasos: [
          'Entra a Operaciones › Asignaciones y pulsa "Asignar equipo". Desde Equipos (en el "⋯" de la fila o en la ficha) pulsa "Asignar": se abre en una ventana, sin salir de la lista ni perder tus filtros.',
          'Paso 1: busca el Equipo por etiqueta o modelo (o con "Escanear QR") y la Persona por DNI o nombre, y pulsa Siguiente.',
          'Si es un celular, tablet o módem, en Línea elige su número: viene propuesta la que ya tiene el equipo; si la tiene otra persona, solo se asigna forzando, con un motivo.',
          'Paso 2: indica si el equipo se entrega Nuevo o Usado, la Fecha de asignación, el Tipo, los Accesorios entregados y, si quieres, las Observaciones (salen en el acta).',
          'El Precio de reposición viene del modelo del equipo: puedes cambiarlo solo para esta entrega. Si dice que tiene más de un año, confírmalo o corrígelo (y actualízalo en el modelo).',
          'En computadoras llena el Nombre y Usuario del PC. En computadoras y celulares marca en el Checklist de configuración solo lo que hiciste: es lo único que sale con "x" en el acta (un celular no muestra Windows, USB ni VPN). Agrega fotos de la entrega y pulsa Siguiente.',
          'Paso 3: revisa el resumen y pulsa "Asignar equipo". Si sales antes, lo escrito (menos las fotos) queda como borrador para continuar.',
          'Se crea el acta de entrega y la persona recibe un aviso para firmarla.',
        ],
      },
      {
        titulo: 'Firmar o rechazar un acta',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/actas',
        pasos: [
          'Entra a Lo mío › Mis actas; las que esperan tu firma están en Pendientes.',
          'En el menú ⋯ del acta pulsa "Revisar y firmar" y revísala.',
          'Para aceptar, pulsa "Aprobar y firmar": lee los términos del acta hasta el final, marca "He leído y acepto" y pulsa "Aceptar y continuar".',
          'Dibuja tu firma completa (un toque o un punto no cuenta) y pulsa "Aprobar y firmar".',
          'Si algo no está bien, pulsa Rechazar y escribe el motivo: TI recibe el aviso.',
          'Si es la devolución de un equipo con avería y tiene informe técnico, primero pulsa "Ver informe" y luego "Validar y firmar informe" (o "Rechazar informe" con el motivo); recién después se firma el acta: son dos firmas.',
          'Si dice "Informe técnico en preparación", TI aún no lo hace: te llega un aviso cuando esté listo y recién entonces podrás firmar el acta.',
        ],
      },
      {
        titulo: 'Subir el acta firmada a mano (o cambiar el PDF)',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/actas',
        pasos: [
          'Imprime el acta, fírmala a mano y escanéala en PDF (sirve una app de escáner del celular).',
          'Abre el acta (o en Mis actas, ⋯ › Subir acta firmada), elige el PDF y la fecha en que se firmó.',
          'Si la subes tú, queda Por revisar hasta que TI vea que es el acta y que está firmada. Si la sube TI, queda aprobada.',
          '¿Subiste otro archivo por error? Pulsa Cambiar PDF firmado y elige el correcto. Ya aprobada, solo TI la cambia, con su motivo (en "Más acciones", junto a Editar, Cerrar sin firma y Reabrir).',
          'En una devolución por avería, el acta no se sube firmada hasta que tenga su informe técnico y el usuario lo haya validado (o TI suba el informe firmado en PDF).',
        ],
      },
      {
        titulo: 'Pedir que firme de nuevo (la firma salió vacía)',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas',
        pasos: [
          'Abre el acta firmada en el sistema cuya firma no se ve (o es solo un punto).',
          'En "Más acciones", pulsa "Pedir firma de nuevo" y escribe el motivo.',
          'La firma actual se da de baja (queda guardada para la auditoría), el acta vuelve a Pendiente y a la persona le llega el aviso con el motivo.',
          'Cuando vuelva a firmar, se generan de nuevo la huella y el PDF. No aplica a ventas ni a actas firmadas en papel.',
        ],
      },
      {
        titulo: 'Recordar a la persona que firme su acta',
        permiso: 'inventario.actas.regenerar',
        enlace: '/inventario/actas/todas',
        pasos: [
          'En Todas las actas, en el acta pendiente pulsa "⋯" › Recordar firma. Se puede una vez al día por acta.',
          'Para avisar a todos de una vez, pulsa "Recordar firma a todos": va a cada pendiente que aún no se recordó hoy.',
          'A la persona le llega en la campana, por correo y por Teams, según su perfil; si no tiene usuario en ORVEX, a su correo. Bajo "Pendiente" ves cuándo se recordó y cuántas veces.',
          'Si dice "Sin usuario ni correo", no hay cómo avisarle: agrega su correo en Personas o pídele que firme en papel.',
          'No hace falta estar encima: ORVEX lo recuerda solo cada 3 días mientras siga pendiente y, si pasa de 15 días, te avisa a ti (quien emitió el acta). Las devoluciones que esperan el informe técnico no se recuerdan.',
        ],
      },
      {
        titulo: 'Ver, descargar o imprimir el acta en PDF',
        permiso: 'inventario.actas.descargar-pdf',
        pasos: [
          'Abre el acta (o usa el botón "⋯" en Mis actas).',
          'Pulsa "Ver PDF": se abre dentro de Nexus.',
          'Para guardarlo pulsa "Descargar"; para imprimirlo, usa el botón de imprimir del visor.',
        ],
      },
      {
        titulo: 'Registrar una devolución',
        permiso: 'inventario.asignaciones.devolver',
        pasos: [
          'Pulsa Devolver en la ficha del equipo, en el "⋯" de la fila en Equipos o en el de la asignación. Desde Equipos se abre en una ventana: la lista se queda con sus filtros.',
          'Llena la Fecha de devolución y el Motivo (si es Avería, la causa y el costo de reparación).',
          'Indica el Estado físico, los Accesorios devueltos y, si quieres, notas y fotos.',
          'Si el equipo tenía línea, deja marcado "Devolver también la línea" o desmárcalo si la persona se queda con su número.',
          'Si es por Avería, en Informe técnico elige Redactar (el formato OSFC-TI-FT-01: problema y diagnóstico, uso de la PC, último día de uso) o Subir PDF; o Después, o Sin informe. Con Después, el usuario no firma el acta hasta que lo agregues: el aviso trae el botón "Hacer informe". Con Sin informe, el acta se firma sin él y no se te recuerda.',
          'Pulsa "Registrar devolución": se crea el acta de devolución y el equipo queda disponible (o inoperativo por avería).',
        ],
      },
      {
        titulo: 'Agregar o ver el informe técnico de una avería',
        permiso: 'inventario.asignaciones.devolver',
        pasos: [
          'Los que faltan están en Calidad de datos › Averías sin informe y en la ficha del equipo (Historial: "Informe técnico pendiente"). Pulsa "Hacer informe" o "Agregar" y se abre directo. También desde la misma acta de devolución: "Hacer informe técnico" (o "Corregir informe" si el usuario lo rechazó).',
          'Si pasan 2 días sin informe, a quien registró la devolución le llega un recordatorio (y otro cada 2 días mientras falte).',
          'O abre la asignación devuelta por avería: abajo está la sección Informe técnico.',
          'Pulsa "Agregar informe técnico" (o Reemplazar) y redáctalo o sube su PDF.',
          'El usuario lo valida y firma desde su acta de devolución antes de firmarla. Si lo rechaza, te llega el aviso: corrígelo con Reemplazar y se le envía de nuevo.',
          'Pulsa "Ver PDF" para verlo, descargarlo o imprimirlo: sale con tu firma registrada y la del usuario cuando lo valida.',
        ],
      },
    ],
  },
  {
    id: 'lineas',
    titulo: 'Líneas',
    icono: 'lucideSmartphone',
    descripcion:
      'Las líneas móviles: su plan, su contrato, en qué equipo está el chip y quién la tiene.',
    rutas: [
      '/inventario/lineas',
      '/inventario/operadores',
      '/inventario/planes-linea',
      '/inventario/contratos-linea',
    ],
    tareas: [
      {
        titulo: 'Registrar una línea',
        permiso: 'inventario.lineas.crear',
        enlace: '/inventario/lineas',
        pasos: [
          'Entra a Inventario › Líneas y pulsa "Nueva línea".',
          'Llena el Número y la Empresa; elige el Operador y luego su Plan (si el plan tiene descuento, marca "Aplica descuento").',
          'Si quieres, elige el Contrato, el chip (ICCID) y el equipo donde está, y pulsa Guardar.',
          'Si el plan o el contrato no existen, créalos antes en Registro maestro › Planes de líneas o Contratos de líneas.',
        ],
      },
      {
        titulo: 'Asignar o devolver una línea',
        permiso: 'inventario.lineas.asignar',
        enlace: '/inventario/lineas',
        pasos: [
          'Con un celular, la línea se asigna en "Asignar equipo" y se devuelve con el equipo.',
          'Sin equipo nuevo (solo chip): en Líneas, en el menú de acciones de la línea, pulsa "Asignar (solo chip)", elige a la persona y pulsa Asignar.',
          'Para devolverla, en el menú de acciones pulsa Devolver: queda disponible.',
          'Al pulsar el número de cada línea ves su historial: quién la tuvo, en qué equipo y si se forzó.',
        ],
      },
    ],
  },
  {
    id: 'mantenimientos',
    titulo: 'Mantenimientos',
    icono: 'lucideWrench',
    descripcion: 'Programar mantenimientos, llenar el informe y firmarlo.',
    rutas: ['/inventario/mantenimientos'],
    tareas: [
      {
        titulo: 'Programar un mantenimiento',
        permiso: 'inventario.mantenimientos.programar',
        enlace: '/inventario/mantenimientos/nueva',
        pasos: [
          'Entra a Inventario › Mantenimientos y pulsa "Programar mantenimiento".',
          'Llena el Nombre, el Tipo, el Técnico responsable y las fechas Desde y Hasta; si quieres, un mensaje para los usuarios.',
          'Busca los equipos y pulsa Agregar (o agrega todos los resultados de la página); ajusta la fecha de cada uno.',
          'Pulsa "Programar mantenimiento": se avisa a los usuarios y al técnico.',
        ],
      },
      {
        titulo: 'Llenar el informe (técnico)',
        permiso: 'inventario.mantenimientos.atender',
        pasos: [
          'Abre la programación y, en el botón "⋯" del equipo, pulsa "Hacer informe".',
          'Llena el Tipo de mantenimiento, marca las Tareas realizadas y escribe el Diagnóstico y las Acciones realizadas.',
          'En Evidencias fotográficas pulsa Agregar, elige la Categoría y las fotos y pulsa "Subir foto".',
          'Guardar deja un borrador; "Enviar a firma" lo manda al usuario (si el equipo no tiene usuario, "Enviar y cerrar").',
          'Sin señal puedes seguir llenándolo: se envía al volver la conexión.',
        ],
      },
      {
        titulo: 'Firmar o rechazar el informe de tu equipo',
        permiso: 'inventario.actas.ver',
        enlace: '/inventario/mantenimientos/mios',
        pasos: [
          'Entra a Actas › Mis mantenimientos; los que esperan tu firma salen primero.',
          'Abre el informe con "Revisar y firmar".',
          'Pulsa Firmar, dibuja tu firma y confirma con "Firmar informe".',
          'Si no estás de acuerdo, pulsa Rechazar y escribe el motivo: el técnico lo corrige y te lo vuelve a enviar.',
        ],
      },
      {
        titulo: 'Ver el historial de un equipo',
        permiso: 'inventario.equipos.ver-detalle',
        pasos: [
          'Abre la ficha del equipo y entra a la pestaña Historial.',
          'En Mantenimientos ves cada informe con su tipo, fecha, técnico y estado.',
          'En "Cambios en los datos" ves quién cambió qué y cuándo, con el valor anterior y el nuevo; pulsa "Ver más" para los más antiguos.',
        ],
      },
    ],
  },
  {
    id: 'vacaciones',
    titulo: 'Vacaciones',
    icono: 'lucideCalendarDays',
    descripcion: 'Solicitar tus vacaciones; Nexus genera el formato y la gerencia lo aprueba.',
    rutas: ['/operaciones/vacaciones'],
    tareas: [
      {
        titulo: 'Solicitar tus vacaciones',
        permiso: 'operaciones.vacaciones.colaborador',
        enlace: '/operaciones/vacaciones/mias',
        pasos: [
          'Entra a Operaciones › Mis vacaciones y pulsa "Solicitar vacaciones".',
          'Elige Desde y Hasta (verás los días y si algún compañero sale esos días) y, si hace falta, una observación. Si no tienes firma registrada, dibújala ahí mismo. Pulsa "Enviar solicitud".',
          'Nexus llena tu formato OSF-RH-FT-34 con tu empresa, cargo, DNI, fecha de ingreso, las fechas y tu firma. Tu gerencia recibe el aviso.',
          'Mientras no la aprueben, ábrela para "Corregir solicitud" (se genera de nuevo) o "Retirar solicitud". Si te la observan, corrígela y se envía otra vez.',
          'Sigue el estado: Por aprobar › Aprobado › Gozando › Gozado. Al aprobarse, descarga el formato firmado.',
        ],
      },
      {
        titulo: 'Ver el calendario del equipo',
        permiso: 'operaciones.vacaciones.colaborador',
        enlace: '/operaciones/vacaciones/mias',
        pasos: [
          'En Mis vacaciones (o en Vacaciones, si las gestionas) elige "Calendario del equipo": una fila por persona y una barra por vacaciones, mes a mes.',
          'Barra sólida: aprobada; verde: de vacaciones ahora; rayada: por aprobar. Pasa el mouse para ver fechas y días.',
          'De tus compañeros ves solo las aprobadas (nombre y fechas); quien gestiona ve también las que están por aprobar y abre su ficha con un clic.',
          'En el dashboard, "Vacaciones del equipo" muestra quién está fuera hoy (y cuándo vuelve) y quién sale en las próximas 2 semanas.',
        ],
      },
      {
        titulo: 'Revisar y aprobar (TI)',
        permiso: 'operaciones.vacaciones.editar',
        pasos: [
          'Abre las vacaciones Por revisar (te llega el aviso cuando alguien solicita) y pulsa "Ver formato" para revisarlo sin descargarlo.',
          'Pulsa Aprobar y elige cómo firmas: con tu firma registrada, dibujándola en el momento (si no tienes una) o subiendo el Excel ya firmado. Va en «Gerente del Área o Jefe de Área». Con Observar se la devuelves al colaborador para que la corrija.',
          'Si cambian las fechas, usa "Cambiar fechas": el colaborador recibe un aviso.',
        ],
      },
      {
        titulo: 'Elegir quién aprueba las vacaciones',
        permiso: 'soporte.solicitudes.configurar',
        enlace: '/soporte/solicitudes/areas',
        pasos: [
          'En Solicitudes pulsa "Áreas y aprobadores": la sección "Vacaciones del personal de TI" está debajo de los responsables.',
          'Elige a quien aprueba (por ejemplo, la gerencia de TI) y un suplente. Solo aparecen quienes tienen el permiso de editar vacaciones.',
          'Las solicitudes le llegan solo a quien aprueba, y solo ella ve Aprobar y Observar. El suplente aprueba las vacaciones de ella y las de todos mientras ella está de vacaciones.',
          'Sin nadie elegido, aprueba cualquiera con el permiso de editar vacaciones.',
        ],
      },
    ],
  },
  {
    id: 'compras',
    titulo: 'Compras y alquileres',
    icono: 'lucideShoppingCart',
    descripcion: 'Registrar la compra o el alquiler de equipos.',
    rutas: ['/operaciones/compras'],
    tareas: [
      {
        titulo: 'Registrar una compra o alquiler',
        permiso: 'operaciones.compras.crear',
        enlace: '/operaciones/compras/nueva',
        pasos: [
          'Entra a Operaciones › Compras y alquileres y pulsa "Registrar compra".',
          'Llena el N° de documento, la Fecha, el Tipo (Compra o Alquiler) y el Proveedor.',
          'En Montos y documentos elige la Moneda y llena el Subtotal y el IGV. En Documentos pega el enlace o pulsa "Subir PDF"; con el ojo lo ves antes de guardar.',
          'Agrega los equipos con su precio sin IGV (como en la orden de compra): su suma debe cuadrar con el Subtotal.',
          'Con varios modelos, en "Aplicar en bloque" elige el modelo en "A qué equipos", pon su precio y garantía y pulsa Aplicar; repite con cada modelo.',
          'Pulsa "Registrar compra". En la ficha ves hasta cuándo dura la garantía y dónde está hoy cada equipo.',
        ],
      },
    ],
  },
  {
    id: 'software',
    titulo: 'Software y licencias',
    icono: 'lucidePackage',
    descripcion: 'Sistemas operativos, aplicaciones y licencias con sus equipos.',
    rutas: ['/software'],
    tareas: [
      {
        titulo: 'Registrar una licencia',
        permiso: 'inventario.licencias.crear',
        enlace: '/software/licencias',
        pasos: [
          'Entra a Inventario › Software › Licencias y pulsa "Nueva licencia".',
          'Elige el Software y el Tipo, y llena la Cantidad de puestos, la Clave, el Proveedor y el Vencimiento.',
          'Pulsa Guardar. Te avisaremos cuando esté por vencer.',
        ],
      },
      {
        titulo: 'Asignar una licencia a equipos',
        permiso: 'inventario.licencias.editar',
        pasos: [
          'En Licencias, botón "⋯" › Ver.',
          'Pulsa "Asignar equipos", marca los equipos y pulsa Asignar.',
        ],
      },
      {
        titulo: 'Agregar un sistema operativo o una aplicación',
        permiso: 'inventario.aplicaciones.ver',
        pasos: [
          'Entra a Software › Sistemas operativos o Aplicaciones.',
          'Pulsa "Nuevo sistema operativo" o "Nueva aplicación", llena los datos y guarda.',
        ],
      },
    ],
  },
  {
    id: 'registro-maestro',
    titulo: 'Registro maestro y firmas',
    icono: 'lucideDatabase',
    descripcion: 'Fabricantes, tipos de activo, modelos y firmas de las actas.',
    rutas: [
      '/inventario/fabricantes',
      '/inventario/tipo-activos',
      '/inventario/modelos',
      '/inventario/firmas-usuarios',
      '/inventario/personas',
      '/inventario/empresas',
    ],
    tareas: [
      {
        titulo: 'Activar a una persona que no aparece al asignar',
        permiso: 'organizacion.personas.cambiar-estado',
        enlace: '/inventario/personas',
        pasos: [
          'Al asignar solo aparecen las personas activas. Entra a Registro maestro › Personas y filtra por "Inactivas".',
          'Búscala por nombre o DNI. En "Usuario de Nexus" verás si tiene usuario y si está activo: la persona sigue el estado de su usuario.',
          'Si su usuario está inactivo, actívalo en Seguridad › Usuarios y la persona se activa sola. Si no tiene usuario, pulsa ⋯ › Activar.',
        ],
      },
      {
        titulo: 'Registrar una persona nueva',
        permiso: 'organizacion.personas.crear',
        enlace: '/inventario/personas',
        pasos: [
          'Las personas con cuenta de Microsoft llegan solas con la sincronización. Esto es para quien no la tiene: un practicante, un externo al que le prestas un equipo.',
          'Entra a Registro maestro › Personas y pulsa "Nueva persona".',
          'Escribe el número de documento y pasa al siguiente campo: si RR.HH. lo tiene en Planillas, se llenan nombre, empresa, sede, cargo y área. Si ya existe alguien con ese documento, te avisa: búscalo en la lista.',
          'Completa lo que falte y pulsa Guardar. Queda activa y ya la puedes elegir al asignar.',
        ],
      },
      {
        titulo: 'Corregir los datos de una persona',
        permiso: 'organizacion.personas.editar',
        enlace: '/inventario/personas',
        pasos: [
          'Entra a Registro maestro › Personas y búscala por nombre o DNI.',
          'Pulsa ⋯ › Editar y corrige nombre, documento, correo, empresa, sede, cargo o área. Pulsa Guardar.',
          'Si tiene usuario, la sincronización con RR.HH. puede volver a escribir sus datos: corrígelos también allá para que no se pierdan.',
        ],
      },
      {
        titulo: 'Unir una persona duplicada',
        permiso: 'organizacion.personas.eliminar',
        enlace: '/inventario/personas',
        pasos: [
          'Si la misma persona está dos veces (una con el DNI errado), las ves en Inventario › Calidad de datos › Personas duplicadas.',
          'Las evidentes (una sin usuario que se llama igual que la que sí lo tiene) se unen de una vez con el botón Unir los evidentes: revisa la lista, desmarca las que no y confirma.',
          'Las demás, en Personas: en la del DNI errado pulsa ⋯ › Unir con otra persona y elige la correcta (te sugiere la que se llama igual).',
          'Sus equipos, líneas, mantenimientos y firmas pasan a la correcta con su fecha original, y el duplicado se elimina. Las actas ya generadas no cambian.',
        ],
      },
      {
        titulo: 'Transferir un equipo a otra persona',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/equipos',
        pasos: [
          'Abre el equipo, su asignación o la ficha de la persona que lo tiene (o el menú ⋯ de Equipos) y pulsa Transferir.',
          'Elige a quién pasa, la fecha y en qué estado lo entrega. Pulsa Transferir.',
          'Se registran la devolución de quien lo tenía y la entrega a la nueva persona, cada una con su acta para firmar. Sus líneas se quedan con quien las tenía.',
        ],
      },
      {
        titulo: 'Corregir una asignación o ponerle quién la tiene',
        permiso: 'inventario.asignaciones.asignar',
        enlace: '/inventario/calidad-datos',
        pasos: [
          'Si una asignación se registró a otra persona o con otra fecha, ábrela y pulsa Corregir: elige la persona o la fecha correcta y explica por qué. Solo se puede mientras su acta no esté firmada; firmada, se transfiere.',
          'Si un equipo figura asignado sin persona (vino así de la lista de Microsoft), pulsa Poner a cargo y elige quién lo tiene. Desde ahí ya se puede devolver o transferir.',
          'Los ves todos en Inventario › Calidad de datos › Equipos asignados sin persona.',
        ],
      },
      {
        titulo: 'Armar la firma de correo de una empresa (TI)',
        permiso: 'operaciones.firmas-correo.gestionar',
        enlace: '/operaciones/firmas-correo',
        pasos: [
          'En Illustrator, exporta en PNG el fondo de la firma con lo fijo (logo, líneas, íconos) y sin los datos de la persona.',
          'En Operaciones › Firmas de correo, elige la empresa, pulsa Subir fondo y sube también las fuentes de su diseño (TTF u OTF).',
          'Agrega los datos (Nombre, Cargo, Correo, Dirección, Teléfono y Web según su sede, o un Texto fijo) y arrástralos a su lugar: al acercar uno a otro se alinea solo con una línea guía. A la derecha cambias la fuente, el tamaño, el color, las mayúsculas y su ícono.',
          'Debajo de la firma, en «Dirección, teléfono y web por sede», escribe los de cada local y marca sus sedes. Elige una persona para ver cómo queda su firma, pon el Tamaño en el correo (el ancho de Illustrator, p. ej. 540) y pulsa Guardar: desde ese momento cada persona de la empresa la ve en su dashboard y la descarga.',
          'Si cambia un teléfono o una dirección, edítalo en la plantilla. El cargo y la sede salen de los datos de RR.HH.: al actualizarlos, la firma ya sale con lo nuevo.',
          'Si la firma de una sola persona sale mal, en Seguridad › Usuarios abre su ficha y pulsa Firma de correo: ves cómo le sale y con «¿Algo está mal? Editar esta firma» corriges su nombre, cargo, correo, celular, teléfono, web o dirección solo para ella (la plantilla y RR.HH. no cambian).',
        ],
      },
      {
        titulo: 'Cambiar la sede o el lugar de un equipo fijo',
        permiso: 'inventario.equipos.editar',
        enlace: '/inventario/sedes',
        pasos: [
          'En Tipos de activo, marca Equipo fijo en los que no van con una persona (impresoras, PCs, servidores, proyectores).',
          'En Sedes, ⋯ › Ubicaciones, agrega los lugares de la sede: Oficina de Administración, Almacén, Sala de reuniones…',
          'En Equipos, ⋯ › Cambiar ubicación (o en la ficha, Cambiar junto a la sede): eliges la sede y el lugar. Si se lleva a otra sede, se cambia aquí mismo. Si nadie lo tiene asignado, se ve En uso en ese lugar; en Equipos también se busca por la ubicación.',
          'En Calidad de datos › Equipos fijos sin ubicación, marca las notas de una sede y pulsa Ubicar equipos: elige una de sus ubicaciones o crea una nueva ahí mismo, y pulsa Ubicar aquí.',
        ],
      },
      {
        titulo: 'Ver los indicadores de la mesa de ayuda',
        permiso: 'dashboard.ver-inventario-global',
        enlace: '/',
        pasos: [
          'Entra al Dashboard: si ves el inventario global (TI y gerencia), debajo del resumen está la mesa de ayuda.',
          'Muestra los tickets de los últimos 30 días, el tiempo de respuesta y de solución, cuántos se resolvieron a tiempo, la tendencia de 6 meses y lo que más se pide.',
          'Quienes dejaron la empresa con equipos y los ingresos sin equipo aparecen en Lo que tienes que hacer.',
        ],
      },
      {
        titulo: 'Elegir las empresas de la pantalla de ingreso (TI)',
        permiso: 'inventario.empresas.editar',
        enlace: '/inventario/empresas',
        pasos: [
          'Entra a Registro maestro › Empresas y edita la empresa del grupo.',
          'Marca "Mostrar en la pantalla de ingreso" y pon su Orden (1 sale primero).',
          'Debe tener logo: súbelo en la misma ventana. Sin logo no sale, para no dejar huecos.',
        ],
      },
      {
        titulo: 'Agregar un fabricante, tipo de activo o modelo',
        permiso: 'inventario.modelos.ver',
        pasos: [
          'Entra a Inventario › Registro maestro y elige Fabricantes, Tipos de activo o Modelos.',
          'Pulsa "Nuevo…" y llena los datos (la Abreviatura del tipo de activo forma la etiqueta de los equipos).',
          'Pulsa Guardar.',
        ],
      },
      {
        titulo: 'Poner o revisar el precio de reposición de un modelo',
        permiso: 'inventario.modelos.editar',
        enlace: '/inventario/modelos',
        pasos: [
          'Entra a Registro maestro › Modelos, pulsa ⋯ › Editar en el modelo y escribe su Precio de reposición con su moneda. Pulsa Guardar.',
          'Para varios a la vez: en Calidad de datos › Modelos sin precio pulsa "Usar sugerido" (el promedio de sus últimas compras) o "Escribir precio"; o llena las columnas precio_reposicion y moneda_reposicion de la hoja modelos en la plantilla de carga.',
          'Desde ahí se propone al asignar cualquiera de sus equipos. Las asignaciones y actas ya hechas guardan su propio precio: cambiar el del modelo no las toca.',
          'Al año te llega un aviso y el modelo sale en Calidad de datos › Precios por revisar: pulsa "Actualizar precio" o, si no cambió, "Sigue vigente".',
        ],
      },
      {
        titulo: 'Registrar una firma',
        permiso: 'inventario.firmas-usuarios.crear',
        enlace: '/inventario/firmas-usuarios',
        pasos: [
          'Entra a Registro maestro › Firmas de usuarios y pulsa "Nueva firma".',
          'Busca el Usuario, llena el Nombre a mostrar y el Cargo y dibuja la Firma.',
          'Pulsa Guardar: sale en las actas que emite y en los formatos de vacaciones que aprueba.',
        ],
      },
    ],
  },
  {
    id: 'seguridad',
    titulo: 'Seguridad',
    icono: 'lucideShieldCheck',
    descripcion: 'Usuarios, roles y permisos, auditoría y la carga inicial.',
    rutas: ['/seguridad', '/sistema'],
    tareas: [
      {
        titulo: 'Traer los usuarios de Microsoft',
        permiso: 'seguridad.usuarios.crear',
        enlace: '/seguridad/usuarios',
        pasos: [
          'Las personas entran con su cuenta de Microsoft; sus datos de trabajo vienen de RR.HH.',
          'En Seguridad › Usuarios pulsa "Sincronizar con Microsoft".',
          'Pulsa Simular para ver los cambios y luego "Aplicar cambios".',
        ],
      },
      {
        titulo: 'Cambiar los roles o permisos de un usuario',
        permiso: 'seguridad.permisos.asignar',
        pasos: [
          'Abre la ficha del usuario.',
          'Pulsa "Cambiar roles" o "Cambiar permisos", marca los que correspondan y guarda.',
        ],
      },
      {
        titulo: 'Editar un rol',
        permiso: 'seguridad.roles.ver',
        enlace: '/seguridad/roles',
        pasos: [
          'Entra a Seguridad › Roles y permisos.',
          'Pulsa "Nuevo rol" o, en el botón "⋯", "Editar permisos".',
          'Busca y marca los permisos y pulsa Guardar.',
        ],
      },
      {
        titulo: 'Revisar quién cambió un dato',
        permiso: 'seguridad.auditoria.ver',
        enlace: '/seguridad/auditoria',
        pasos: [
          'Entra a Seguridad › Auditoría.',
          'Filtra por tipo de dato (Equipo, Asignación…), usuario o fechas, o busca por usuario, valor o etiqueta.',
          'Pulsa una fila para ver cada campo con su valor anterior y el nuevo; el enlace del registro abre su pantalla.',
          '"Sistema" son los cambios que hace Nexus solo (tareas programadas, cargas).',
        ],
      },
      {
        titulo: 'Hacer la carga inicial',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
        pasos: [
          'Si es la primera carga (sin equipos), en "Desde las listas de Microsoft" elige los CSV de Inventario de Equipos y de Líneas, pulsa Revisar y luego Cargar: se cruzan con lo que trajo la sincronización. Revisa "Lo que conviene saber".',
          'Después, para corregir o agregar, entra a Seguridad › Carga inicial y pulsa "Descargar plantilla".',
          'Llena el Excel, elígelo y pulsa Revisar: se listan los errores sin guardar nada.',
          'Cuando no haya errores, pulsa "Cargar datos".',
        ],
      },
      {
        titulo: 'Corregir datos con la carga',
        permiso: 'sistema.carga-inicial',
        enlace: '/sistema/carga-inicial',
        pasos: [
          'Descarga la plantilla: trae lo que ya está en Nexus.',
          'En empresas, sedes, personas, modelos y equipos, cambia las celdas en amarillo claro. Lo gris (el id y la etiqueta, razón social, nombre o documento) no se cambia.',
          'Una celda vacía no borra nada: el dato queda como estaba.',
          'Para traer quién y cuándo creó o modificó cada registro (p. ej. desde una lista de Microsoft), llena created_at, creado_por, updated_at y actualizado_por: la fecha como dd/mm/aaaa hh:mm y el usuario por su correo o su nombre en Nexus.',
          'Pulsa Revisar: la tabla "Correcciones que se aplicarán" muestra cada cambio (antes y después) sin guardar nada.',
          'Pulsa "Cargar datos": se aplican las correcciones y quedan en la auditoría con tu usuario.',
        ],
      },
    ],
  },
];
