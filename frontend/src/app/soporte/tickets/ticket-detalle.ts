import { Component, ElementRef, Injector, OnDestroy, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { EnlaceRemotoPipe } from '../../compartido/enlace-remoto.pipe';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideBellRing,
  lucideCheck,
  lucideCircleCheckBig,
  lucideCircleDot,
  lucideCopy,
  lucideHand,
  lucideLock,
  lucideMonitor,
  lucidePencilLine,
  lucideRotateCcw,
  lucideSend,
  lucideFlag,
  lucideSparkles,
  lucideTimer,
  lucideUserPlus,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { TiempoRealService, agrupar } from '../../nucleo/tiempo-real.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { AvatarTicket, EstadoTicketInsignia, IconoCategoria, ListaAdjuntos, PlazoTicket, PrioridadTicketInsignia, SelectorAdjuntos } from './piezas';
import {
  API_TICKETS,
  Comentario,
  DetalleTicket,
  EquipoElegible,
  EstadoTicket,
  Historial,
  PRIORIDADES,
  RESPUESTA,
  duracion,
  errorDeAdjuntos,
  fechaHora,
  haceCuanto,
  imagenesPegadas,
  parteJson,
  revisarArchivos,
  textoEvento,
} from './tickets.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { Ver } from '../../compartido/vista-rapida/ver.directive';

/** Un elemento de la conversación: un mensaje o un evento del historial, en orden de fecha */
type ElementoConversacion = { tipo: 'mensaje'; fecha: string; mensaje: Comentario; continua: boolean } | { tipo: 'evento'; fecha: string; evento: Historial };

const PASOS: { estado: EstadoTicket; etiqueta: string }[] = [
  { estado: 'nuevo', etiqueta: 'Recibido' },
  { estado: 'en_progreso', etiqueta: 'En atención' },
  { estado: 'resuelto', etiqueta: 'Resuelto' },
  { estado: 'cerrado', etiqueta: 'Cerrado' },
];

const ICONOS_EVENTO: Record<string, string> = {
  estado: 'lucideCircleDot',
  prioridad: 'lucideFlag',
  asignado: 'lucideUserPlus',
  solucion: 'lucideCircleCheckBig',
  equipo: 'lucideMonitor',
  recordatorio: 'lucideBellRing',
};

/** Mensajes seguidos de la misma persona dentro de este margen se agrupan (sin repetir nombre) */
const MARGEN_GRUPO_MS = 5 * 60 * 1000;
const ACTUALIZAR_CADA_MS = 60_000;

/**
 * Ficha de un ticket (Show de v1): conversación con notas internas (solo para quien puede verlas),
 * panel de gestión, plazos, personas, detalles, y los botones Tomar, Confirmar y Reabrir.
 */
@Component({
  selector: 'nx-ticket-detalle',
  imports: [
    EnlaceRemotoPipe, SelectorBuscable,
    FormsModule,
    RouterLink,
    Ver,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    AvatarTicket,
    EstadoTicketInsignia,
    PrioridadTicketInsignia,
    PlazoTicket,
    IconoCategoria,
    ListaAdjuntos,
    SelectorAdjuntos,
  ],
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucideBellRing,
      lucideCheck,
      lucideCircleCheckBig,
      lucideCircleDot,
      lucideCopy,
      lucideHand,
      lucideLock,
      lucideMonitor,
      lucidePencilLine,
      lucideRotateCcw,
      lucideSend,
      lucideFlag,
      lucideSparkles,
      lucideTimer,
      lucideUserPlus,
    }),
  ],
  templateUrl: './ticket-detalle.html',
})
export class TicketDetalle implements OnDestroy {
  /** De la ruta /soporte/tickets/:id */
  readonly id = input.required<string>();

  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);

  protected readonly pasos = PASOS;
  protected readonly prioridades = PRIORIDADES;
  protected readonly respuesta = RESPUESTA;
  protected readonly fecha = fechaHora;
  protected readonly iconosEvento = ICONOS_EVENTO;
  protected readonly textoEvento = textoEvento;
  protected readonly duracionDe = duracion;

  readonly detalle = signal<DetalleTicket | null>(null);
  readonly error = signal<string | null>(null);
  readonly reloj = signal(Date.now());
  readonly ocupado = signal(false);

  // Gestión (se reinicia cuando el ticket cambia de estado, prioridad o equipo)
  readonly estadoElegido = signal<EstadoTicket>('nuevo');
  prioridadElegida = 'media';
  problema = '';
  solucion = '';
  readonly equipo = signal<EquipoElegible | null>(null);
  readonly busquedaEquipo = signal('');
  readonly equiposEncontrados = signal<EquipoElegible[]>([]);
  readonly erroresGestion = signal<Record<string, string>>({});
  private claveGestion = '';

  // Comentario
  cuerpo = '';
  readonly esInterno = signal(false);
  readonly adjuntos = signal<File[]>([]);
  readonly erroresComentario = signal<Record<string, string>>({});

  // Reabrir
  readonly reabriendo = signal(false);
  motivo = '';
  readonly errorMotivo = signal<string | undefined>(undefined);

  readonly ticket = computed(() => this.detalle()?.ticket ?? null);
  readonly puede = computed(() => this.detalle()?.puede ?? null);
  /** El responsable actual está entre los técnicos que se pueden elegir (si no, se muestra igual en el select) */
  readonly asignadoEnLaLista = computed(() => {
    const detalle = this.detalle();
    return !!detalle && detalle.tecnicos.some((tecnico) => tecnico.id === detalle.ticket.asignadoId);
  });
  /** El equipo del ticket con sus accesos remotos (AnyDesk, RustDesk…); null si no es de TI o no hay equipo */
  readonly conexionRemota = computed(() => this.detalle()?.conexionRemota ?? null);
  /** El código de acceso remoto recién copiado (para mostrar el check) */
  readonly codigoCopiado = signal<string | null>(null);

  /** El estado cambia solo con las acciones; a mano, el técnico solo lo resuelve (y quien reparte lo cierra) */
  readonly puedeResolver = computed(() => ['nuevo', 'en_progreso', 'esperando_usuario'].includes(this.ticket()?.estado ?? ''));

  marcarResuelto(): void {
    this.estadoElegido.set('resuelto');
  }

  cancelarResolucion(): void {
    this.estadoElegido.set(this.ticket()?.estado ?? 'nuevo');
  }
  readonly pideSolucion = computed(() => this.estadoElegido() === 'resuelto' || this.estadoElegido() === 'cerrado' || !!this.ticket()?.solucion);
  /** Al marcarlo Resuelto se describe también cuál fue el problema: queda como constancia en el equipo */
  readonly pideProblema = computed(() => this.estadoElegido() === 'resuelto' && this.ticket()?.estado !== 'resuelto');
  /** El técnico asignado "inicia la atención"; los demás "toman" el ticket */
  readonly textoTomar = computed(() => (this.ticket()?.asignadoId && this.ticket()?.asignadoId === this.sesion.usuario()?.id ? 'Atender' : 'Tomar ticket'));

  readonly indicePaso = computed(() => {
    const estado = this.ticket()?.estado;

    return estado === 'esperando_usuario' ? 1 : PASOS.findIndex((p) => p.estado === estado);
  });

  /** La caja con scroll de la conversación */
  private readonly cajaMensajes = viewChild<ElementRef<HTMLElement>>('mensajes');
  private readonly inyector = inject(Injector);
  /** Quien envía su propio mensaje siempre lo ve: se baja al final aunque estuviera leyendo arriba */
  private bajarAlFinal = false;

  readonly conversacion = computed<ElementoConversacion[]>(() => {
    const detalle = this.detalle();
    if (!detalle) {
      return [];
    }
    // "creado" ya se ve en el reporte original
    const eventos: ElementoConversacion[] = detalle.historial
      .filter((h) => h.campo !== 'creado')
      .map((h) => ({ tipo: 'evento', fecha: h.creadoEn, evento: h }));
    const mensajes: ElementoConversacion[] = detalle.comentarios.map((m) => ({ tipo: 'mensaje', fecha: m.creadoEn, mensaje: m, continua: false }));
    const todo = [...mensajes, ...eventos].sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());

    let anterior: ElementoConversacion | null = null;
    for (const elemento of todo) {
      if (elemento.tipo === 'mensaje' && anterior?.tipo === 'mensaje') {
        elemento.continua =
          anterior.mensaje.autor === elemento.mensaje.autor &&
          anterior.mensaje.esInterno === elemento.mensaje.esInterno &&
          new Date(elemento.fecha).getTime() - new Date(anterior.fecha).getTime() < MARGEN_GRUPO_MS;
      }
      anterior = elemento;
    }

    return todo;
  });

  readonly tardoEnResponder = computed(() => {
    const t = this.ticket();
    if (!t?.sla.respuesta.cumplidaEn) {
      return null;
    }

    return duracion(Math.round((new Date(t.sla.respuesta.cumplidaEn).getTime() - new Date(t.creadoEn).getTime()) / 1000));
  });

  readonly puedeVerEquipos = computed(() => this.sesion.puede('inventario.equipos.ver'));

  private temporizador = setInterval(() => {
    this.reloj.set(Date.now());
    if (document.visibilityState === 'visible' && !this.ocupado()) {
      this.cargar(false);
    }
  }, ACTUALIZAR_CADA_MS);
  private esperaBusqueda?: ReturnType<typeof setTimeout>;
  /** Con tiempo real el ticket se recarga cuando alguien lo cambia; el sondeo queda de respaldo */
  private readonly recargar = agrupar(() => {
    if (!this.ocupado()) {
      this.cargar(false);
    }
  });
  private readonly dejarDeEscuchar = inject(TiempoRealService).escuchar((evento) => {
    if (evento.tipo === 'ticket' && String(evento.datos['ticketId']) === String(this.id())) {
      this.recargar();
    }
  });

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.cargar(true));
    });

    // Como un chat: al abrir baja al último mensaje; si llega uno nuevo, baja solo si ya estaba
    // abajo (no interrumpe a quien subió a leer algo anterior)
    let mensajesAntes = 0;
    effect(() => {
      const total = this.conversacion().length;
      const caja = this.cajaMensajes()?.nativeElement;
      if (!caja || total === mensajesAntes) {
        return;
      }
      const estabaAbajo = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 120;
      const esLaPrimeraCarga = mensajesAntes === 0;
      mensajesAntes = total;
      if (esLaPrimeraCarga || estabaAbajo || this.bajarAlFinal) {
        this.bajarAlFinal = false;
        afterNextRender(() => caja.scrollTo({ top: caja.scrollHeight, behavior: esLaPrimeraCarga ? 'instant' : 'smooth' }), { injector: this.inyector });
      }
    });
  }

  ngOnDestroy(): void {
    this.dejarDeEscuchar();
    clearInterval(this.temporizador);
    clearTimeout(this.esperaBusqueda);
  }

  async cargar(mostrarError: boolean): Promise<void> {
    try {
      this.aplicar(await this.http.get<DetalleTicket>(`${API_TICKETS}/${this.id()}`));
    } catch (error) {
      if (mostrarError) {
        this.error.set(ErrorApi.desde(error).estado === 404 ? 'El ticket no existe.' : ErrorApi.desde(error).message);
      }
    }
  }

  descripcionEquipo(tipo: string | null, modelo: string | null): string {
    return [tipo, modelo].filter((parte) => !!parte).join(' · ');
  }

  hace(iso: string): string {
    this.reloj();

    return haceCuanto(iso);
  }

  // ── Acciones ───────────────────────────────────────────────────────────────

  async tomar(): Promise<void> {
    await this.ejecutar(() => this.http.post<DetalleTicket>(`${API_TICKETS}/${this.id()}/tomar`), (d) => `Tomaste el ticket ${d.ticket.codigo}.`);
  }

  async asignar(valor: string): Promise<void> {
    const asignadoId = valor ? Number(valor) : null;
    await this.ejecutar(
      () => this.http.post<DetalleTicket>(`${API_TICKETS}/${this.id()}/asignar`, { asignadoId }),
      (d) => (d.ticket.asignado ? `${d.ticket.codigo} asignado a ${d.ticket.asignado}.` : `Se quitó el responsable de ${d.ticket.codigo}.`),
    );
  }

  async confirmar(): Promise<void> {
    await this.ejecutar(() => this.http.post<DetalleTicket>(`${API_TICKETS}/${this.id()}/confirmar`), () => 'Gracias por confirmar. El ticket queda cerrado.');
  }

  abrirReabrir(): void {
    this.motivo = '';
    this.errorMotivo.set(undefined);
    this.reabriendo.set(true);
  }

  async reabrir(): Promise<void> {
    this.ocupado.set(true);
    try {
      this.aplicar(await this.http.post<DetalleTicket>(`${API_TICKETS}/${this.id()}/reabrir`, { motivo: this.motivo }));
      this.reabriendo.set(false);
      avisos.exito('Tu ticket fue reabierto. Un técnico lo revisará nuevamente.');
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      this.errorMotivo.set(errorApi.errores['motivo'] ?? errorApi.message);
    } finally {
      this.ocupado.set(false);
    }
  }

  async guardarGestion(): Promise<void> {
    const t = this.ticket();
    if (!t) {
      return;
    }
    const cambios: Record<string, unknown> = { prioridad: this.prioridadElegida, solucion: this.solucion };
    if (this.estadoElegido() !== t.estado) {
      cambios['estado'] = this.estadoElegido();
    }
    if (this.pideProblema()) {
      cambios['problema'] = this.problema;
    }
    if ((this.equipo()?.id ?? null) !== (t.equipo?.id ?? null)) {
      cambios['equipoId'] = this.equipo()?.id ?? null;
    }

    this.ocupado.set(true);
    this.erroresGestion.set({});
    try {
      this.aplicar(await this.http.patch<DetalleTicket>(`${API_TICKETS}/${this.id()}`, cambios), true);
      avisos.exito('Ticket actualizado.');
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      this.erroresGestion.set(errorApi.errores);
      avisos.error(errorApi);
    } finally {
      this.ocupado.set(false);
    }
  }

  buscarEquipos(texto: string): void {
    this.busquedaEquipo.set(texto);
    clearTimeout(this.esperaBusqueda);
    if (texto.trim().length < 2) {
      this.equiposEncontrados.set([]);
      return;
    }
    this.esperaBusqueda = setTimeout(async () => {
      try {
        this.equiposEncontrados.set(await this.http.get<EquipoElegible[]>(`${API_TICKETS}/equipos`, { q: texto }));
      } catch {
        this.equiposEncontrados.set([]);
      }
    }, 300);
  }

  elegirEquipo(equipo: EquipoElegible | null): void {
    this.equipo.set(equipo);
    this.busquedaEquipo.set('');
    this.equiposEncontrados.set([]);
  }

  async comentar(): Promise<void> {
    const detalle = this.detalle();
    if (!detalle) {
      return;
    }
    const errorArchivos = revisarArchivos(this.adjuntos(), detalle.limitesAdjuntos);
    if (errorArchivos) {
      this.erroresComentario.set({ adjuntos: errorArchivos });
      return;
    }
    if (!this.cuerpo.trim() && this.adjuntos().length === 0) {
      this.erroresComentario.set({ cuerpo: 'Escribe un comentario o adjunta un archivo.' });
      return;
    }

    const interno = this.esInterno();
    const envio = new FormData();
    envio.append('datos', parteJson({ cuerpo: this.cuerpo, esInterno: interno }));
    for (const archivo of this.adjuntos()) {
      envio.append('adjuntos', archivo, archivo.name);
    }

    this.ocupado.set(true);
    this.erroresComentario.set({});
    try {
      this.bajarAlFinal = true;
      this.aplicar(await this.http.post<DetalleTicket>(`${API_TICKETS}/${this.id()}/comentarios`, envio));
      this.cuerpo = '';
      this.adjuntos.set([]);
      // Sin aviso: el mensaje ya aparece en la conversación, como en un chat
      this.esInterno.set(false);
    } catch (error) {
      this.bajarAlFinal = false;
      const errorApi = ErrorApi.desde(error);
      this.erroresComentario.set(errorApi.errores);
      avisos.error(errorApi);
    } finally {
      this.ocupado.set(false);
    }
  }

  errorComentario(campo: string): string | undefined {
    return campo === 'adjuntos' ? errorDeAdjuntos(this.erroresComentario()) : this.erroresComentario()[campo];
  }

  /** Ctrl+V de una captura en el mensaje: la imagen se suma a los adjuntos (el texto se pega normal). */
  pegar(evento: ClipboardEvent): void {
    const imagenes = imagenesPegadas(evento.clipboardData);
    if (imagenes.length === 0) {
      return;
    }
    evento.preventDefault();
    this.adjuntos.update((actuales) => [...actuales, ...imagenes]);
    const limites = this.detalle()?.limitesAdjuntos;
    const error = limites ? revisarArchivos(this.adjuntos(), limites) : null;
    this.erroresComentario.set(error ? { adjuntos: error } : {});
  }

  // ── Auxiliares ─────────────────────────────────────────────────────────────

  private async ejecutar(accion: () => Promise<DetalleTicket>, mensaje: (detalle: DetalleTicket) => string): Promise<void> {
    this.ocupado.set(true);
    try {
      const detalle = await accion();
      this.aplicar(detalle);
      avisos.exito(mensaje(detalle));
    } catch (error) {
      avisos.error(error);
      await this.cargar(false);
    } finally {
      this.ocupado.set(false);
    }
  }

  /** Copia el código de AnyDesk, RustDesk… para pegarlo en la herramienta */
  async copiarCodigo(codigo: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(codigo);
      this.codigoCopiado.set(codigo);
      setTimeout(() => this.codigoCopiado.update((actual) => (actual === codigo ? null : actual)), 2000);
    } catch {
      avisos.error('No se pudo copiar. Selecciona el código y cópialo a mano.');
    }
  }

  /** Muestra el detalle; el formulario de gestión se reinicia si cambió lo que edita (o se pide) */
  private aplicar(detalle: DetalleTicket, reiniciarGestion = false): void {
    this.error.set(null);
    this.detalle.set(detalle);
    const t = detalle.ticket;
    const clave = `${t.id}-${t.estado}-${t.prioridad}-${t.equipo?.id ?? ''}-${t.solucion ?? ''}`;
    if (reiniciarGestion || clave !== this.claveGestion) {
      this.claveGestion = clave;
      this.estadoElegido.set(t.estado);
      this.prioridadElegida = t.prioridad;
      this.problema = '';
      this.solucion = t.solucion ?? '';
      this.equipo.set(t.equipo ? { id: t.equipo.id, etiqueta: t.equipo.etiqueta, descripcion: [t.equipo.tipo, t.equipo.modelo].filter(Boolean).join(' · ') } : null);
    }
  }
}
