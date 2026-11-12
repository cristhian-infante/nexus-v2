import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAlarmClock,
  lucideArchive,
  lucideBell,
  lucideBellRing,
  lucideCalendarClock,
  lucideCalendarX,
  lucideCheckCheck,
  lucideCircleCheck,
  lucideCircleX,
  lucideClipboardCheck,
  lucideClipboardList,
  lucideClock,
  lucideFileCheck,
  lucideFileUp,
  lucideFileWarning,
  lucideHand,
  lucideInbox,
  lucideLock,
  lucideMessageCircleQuestion,
  lucideMessageSquare,
  lucideMonitorSmartphone,
  lucidePartyPopper,
  lucideRotateCcw,
  lucideTicket,
  lucideTriangleAlert,
  lucideUserCheck,
  lucideUserMinus,
  lucideUserX,
  lucideVolume2,
  lucideVolumeX,
} from '@ng-icons/lucide';
import { ApiService } from '../nucleo/api.service';
import { AvisosEnPantalla, rutaDe } from '../nucleo/avisos-en-pantalla';
import { TiempoRealService } from '../nucleo/tiempo-real.service';
import { MarcaPipe } from '../nucleo/marca';

interface Notificacion {
  id: string;
  tipo?: string;
  titulo?: string;
  mensaje?: string;
  /** Nombre del ícono de lucide en kebab-case ("file-up"), como lo guardan v1 y la v2 */
  icono?: string;
  url?: string;
  /** De qué módulo viene: ticket, solicitud, acta, baja, mantenimiento, vacacion, licencia o sistema */
  modulo?: string;
  leida: boolean;
  creadaEn: string;
}

/** Nombre y color de cada módulo (la etiqueta y el círculo del aviso) */
export const MODULOS_AVISO: Record<string, { nombre: string; clase: string }> = {
  ticket: { nombre: 'Ticket', clase: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
  solicitud: {
    nombre: 'Solicitud',
    clase: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  },
  acta: {
    nombre: 'Acta',
    clase: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  },
  baja: { nombre: 'Baja', clase: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' },
  mantenimiento: {
    nombre: 'Mantenimiento',
    clase: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
  },
  vacacion: {
    nombre: 'Vacaciones',
    clase: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  },
  licencia: {
    nombre: 'Licencia',
    clase: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300',
  },
  sistema: {
    nombre: 'Nexus',
    clase: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

/** "Hoy", "Ayer", "Esta semana" (los últimos 7 días) o "Antes" */
export function grupoDeFecha(fecha: string, ahora = new Date()): string {
  const dia = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.round((dia(ahora) - dia(new Date(fecha))) / 86_400_000);
  if (dias <= 0) {
    return 'Hoy';
  }
  if (dias === 1) {
    return 'Ayer';
  }

  return dias < 7 ? 'Esta semana' : 'Antes';
}

/** Las notificaciones en grupos por fecha, en el orden en que llegan (de la más reciente a la más antigua) */
export function agruparPorFecha<T extends { creadaEn: string }>(
  lista: T[],
  ahora = new Date(),
): { titulo: string; items: T[] }[] {
  const grupos: { titulo: string; items: T[] }[] = [];
  for (const item of lista) {
    const titulo = grupoDeFecha(item.creadaEn, ahora);
    const ultimo = grupos.at(-1);
    if (ultimo?.titulo === titulo) {
      ultimo.items.push(item);
    } else {
      grupos.push({ titulo, items: [item] });
    }
  }

  return grupos;
}

/** Íconos que pueden traer los avisos (los registrados en este componente) */
const ICONOS_CONOCIDOS = new Set([
  'lucideAlarmClock',
  'lucideArchive',
  'lucideBell',
  'lucideBellRing',
  'lucideCalendarClock',
  'lucideCalendarX',
  'lucideCheckCheck',
  'lucideCircleCheck',
  'lucideCircleX',
  'lucideClipboardCheck',
  'lucideClipboardList',
  'lucideClock',
  'lucideFileCheck',
  'lucideFileUp',
  'lucideFileWarning',
  'lucideHand',
  'lucideInbox',
  'lucideLock',
  'lucideMessageCircleQuestion',
  'lucideMessageSquare',
  'lucidePartyPopper',
  'lucideRotateCcw',
  'lucideTicket',
  'lucideTriangleAlert',
  'lucideUserCheck',
  'lucideUserMinus',
  'lucideUserX',
]);

/** El ícono guardado ("file-up") como nombre de ng-icons ("lucideFileUp"); "alerta" o un vencido, el triángulo; uno desconocido, la campana */
export function iconoDeAviso(icono: string | undefined, tipo?: string): string {
  const nombre = icono === 'alerta' || tipo === 'vencido' ? 'triangle-alert' : (icono ?? 'bell');
  const lucide =
    'lucide' +
    nombre
      .split('-')
      .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1))
      .join('');

  return ICONOS_CONOCIDOS.has(lucide) ? lucide : 'lucideBell';
}

interface RespuestaCampana {
  sinLeer: number;
  hayMas: boolean;
  notificaciones: Notificacion[];
}

/** Respaldo por si se corta el tiempo real: cada cuánto se revisa la campana */
const INTERVALO_MS = 60_000;

/** "hace 5 min", "hace 2 h", "hace 3 d" */
export function haceCuanto(fecha: string, ahora = new Date()): string {
  const minutos = Math.max(0, Math.round((ahora.getTime() - new Date(fecha).getTime()) / 60_000));
  if (minutos < 1) {
    return 'ahora';
  }
  if (minutos < 60) {
    return `hace ${minutos} min`;
  }
  const horas = Math.round(minutos / 60);

  return horas < 24 ? `hace ${horas} h` : `hace ${Math.round(horas / 24)} d`;
}

/**
 * Campana del encabezado (notificaciones-campana de v1): cuántas faltan leer, agrupadas por día (Hoy, Ayer, Esta
 * semana, Antes), con el módulo de cada una, "Todas" o "Sin leer", "Ver más" de 20 en 20, marcar como leída al
 * abrirla y "Marcar todas". Las notificaciones de v1 y de la v2 son las mismas filas; su url se abre por la ruta.
 */
@Component({
  selector: 'nx-campana',
  imports: [MarcaPipe, NgIcon],
  providers: [
    provideIcons({
      lucideAlarmClock,
      lucideArchive,
      lucideBell,
      lucideBellRing,
      lucideCalendarClock,
      lucideCalendarX,
      lucideCheckCheck,
      lucideCircleCheck,
      lucideCircleX,
      lucideClipboardCheck,
      lucideClipboardList,
      lucideClock,
      lucideFileCheck,
      lucideFileUp,
      lucideFileWarning,
      lucideHand,
      lucideInbox,
      lucideLock,
      lucideMessageCircleQuestion,
      lucideMessageSquare,
      lucideMonitorSmartphone,
      lucidePartyPopper,
      lucideRotateCcw,
      lucideTicket,
      lucideTriangleAlert,
      lucideUserCheck,
      lucideUserMinus,
      lucideUserX,
      lucideVolume2,
      lucideVolumeX,
    }),
  ],
  template: `
    <div class="relative">
      <button
        type="button"
        class="relative grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-accent-foreground md:size-9 md:rounded-lg"
        [attr.aria-expanded]="abierta()"
        [title]="sinLeer() > 0 ? sinLeer() + ' notificaciones sin leer' : 'Notificaciones'"
        (click)="alternar()"
      >
        <ng-icon [name]="sinLeer() > 0 ? 'lucideBellRing' : 'lucideBell'" size="20" />
        @if (sinLeer() > 0) {
          <span
            class="absolute top-0.5 right-0.5 min-w-[1.15rem] rounded-full bg-destructive px-1 text-center text-[10px] leading-[1.15rem] font-bold text-white ring-2 ring-background"
          >
            {{ sinLeer() > 99 ? '99+' : sinLeer() }}
          </span>
        }
        <span class="sr-only">Notificaciones</span>
      </button>

      @if (abierta()) {
        <div
          class="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-50 overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-2xl md:absolute md:inset-x-auto md:top-auto md:right-0 md:mt-2 md:w-96"
        >
          <div class="flex items-center justify-between gap-2 border-b px-4 py-3">
            <div class="flex items-center gap-2">
              <span class="text-sm font-semibold">Notificaciones</span>
              @if (sinLeer() > 0) {
                <span
                  class="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums"
                  >{{ sinLeer() }} nuevas</span
                >
              }
            </div>
            <div class="flex items-center gap-3">
              @if (sinLeer() > 0) {
                <button
                  type="button"
                  class="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  (click)="leerTodas()"
                >
                  <ng-icon name="lucideCheckCheck" size="14" /><span>Marcar todas</span>
                </button>
              }
              <button
                type="button"
                class="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                [title]="
                  enPantalla.sonidoActivo()
                    ? 'Silenciar el sonido de los avisos'
                    : 'Activar el sonido de los avisos'
                "
                (click)="enPantalla.alternarSonido()"
              >
                <ng-icon
                  [name]="enPantalla.sonidoActivo() ? 'lucideVolume2' : 'lucideVolumeX'"
                  size="16"
                />
                <span class="sr-only">{{
                  enPantalla.sonidoActivo()
                    ? 'Silenciar el sonido de los avisos'
                    : 'Activar el sonido de los avisos'
                }}</span>
              </button>
            </div>
          </div>
          <!-- Todas o solo las que faltan leer -->
          <div
            class="flex gap-1 border-b px-3 py-2"
            role="tablist"
            aria-label="Qué notificaciones ver"
          >
            @for (f of filtros; track f.clave) {
              <button
                type="button"
                role="tab"
                class="rounded-full px-3 py-1 text-xs font-medium transition"
                [class]="
                  filtro() === f.clave
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                "
                [attr.aria-selected]="filtro() === f.clave"
                (click)="filtrar(f.clave)"
              >
                {{ f.titulo
                }}{{ f.clave === 'sinLeer' && sinLeer() > 0 ? ' (' + sinLeer() + ')' : '' }}
              </button>
            }
          </div>
          @if (enPantalla.permisoEscritorio() === 'default') {
            <button
              type="button"
              class="flex w-full items-center gap-3 border-b bg-primary/5 px-4 py-2.5 text-left text-xs hover:bg-primary/10"
              (click)="enPantalla.activarEscritorio()"
            >
              <ng-icon name="lucideMonitorSmartphone" size="18" class="shrink-0 text-primary" />
              <span
                ><span class="font-semibold">Activa los avisos en tu escritorio</span
                ><span class="block text-muted-foreground"
                  >Te llegan aunque estés en otra ventana, como en WhatsApp.</span
                ></span
              >
            </button>
          }
          <div class="max-h-[min(30rem,70vh)] overflow-auto p-1.5">
            @for (g of grupos(); track g.titulo) {
              <p
                class="sticky top-0 z-10 bg-popover/95 px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase backdrop-blur"
              >
                {{ g.titulo }}
              </p>
              <ul>
                @for (n of g.items; track n.id) {
                  <li>
                    <button
                      type="button"
                      class="flex w-full gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-muted"
                      [class]="n.leida ? '' : 'bg-primary/5'"
                      (click)="abrir(n)"
                    >
                      <span
                        class="relative grid size-9 shrink-0 place-items-center rounded-full"
                        [class]="tono(n)"
                      >
                        <ng-icon [name]="icono(n)" size="17" />
                        @if (!n.leida) {
                          <span
                            class="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-popover"
                          ></span>
                        }
                      </span>
                      <span class="min-w-0 flex-1">
                        <span
                          class="block text-sm leading-snug"
                          [class]="n.leida ? 'font-medium text-muted-foreground' : 'font-semibold'"
                          >{{ n.titulo ?? 'Notificación' }}</span
                        >
                        <span class="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{{
                          n.mensaje
                        }}</span>
                        <span
                          class="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground/80"
                        >
                          <span
                            class="rounded px-1.5 py-px font-medium"
                            [class]="modulo(n).clase"
                            >{{ modulo(n).nombre | marca }}</span
                          >
                          {{ haceCuanto(n.creadaEn) }}
                        </span>
                      </span>
                    </button>
                  </li>
                }
              </ul>
            } @empty {
              <div
                class="flex flex-col items-center gap-2 px-3 py-10 text-center text-sm text-muted-foreground"
              >
                <span
                  class="grid size-12 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                  ><ng-icon name="lucideCheckCheck" size="22"
                /></span>
                {{ filtro() === 'sinLeer' ? 'No tienes notificaciones sin leer' : 'Todo al día' }}
              </div>
            }
            @if (hayMas()) {
              <button
                type="button"
                class="mt-1 w-full rounded-xl px-3 py-2 text-xs font-medium text-primary transition hover:bg-muted disabled:opacity-60"
                [disabled]="cargandoMas()"
                (click)="verMas()"
              >
                {{ cargandoMas() ? 'Cargando…' : 'Ver más' }}
              </button>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class Campana implements OnInit, OnDestroy {
  private readonly http = inject(ApiService);
  private readonly router = inject(Router);
  private readonly elemento = inject(ElementRef);
  private readonly tiempoReal = inject(TiempoRealService);
  protected readonly enPantalla = inject(AvisosEnPantalla);

  readonly sinLeer = signal(0);
  readonly notificaciones = signal<Notificacion[]>([]);
  readonly abierta = signal(false);
  /** Todas o solo las que faltan leer */
  readonly filtro = signal<'todas' | 'sinLeer'>('todas');
  protected readonly filtros = [
    { clave: 'todas' as const, titulo: 'Todas' },
    { clave: 'sinLeer' as const, titulo: 'Sin leer' },
  ];
  /** Hay más antiguas que las que se ven ("Ver más") */
  readonly hayMas = signal(false);
  readonly cargandoMas = signal(false);
  readonly grupos = computed(() => agruparPorFecha(this.notificaciones()));
  protected readonly haceCuanto = haceCuanto;
  private revision?: ReturnType<typeof setInterval>;

  private dejarDeEscuchar?: () => void;

  ngOnInit(): void {
    this.cargar();
    this.revision = setInterval(() => this.cargar(), INTERVALO_MS);
    this.dejarDeEscuchar = this.tiempoReal.escuchar((evento) => {
      if (evento.tipo === 'notificacion') {
        const cargada = this.cargar();
        // El acuse de lo que uno mismo acaba de hacer solo actualiza la campana: la pantalla ya lo confirmó
        if (evento.datos['silencioso'] === true) {
          return;
        }
        const url = evento.datos['url'] ? String(evento.datos['url']) : null;
        const donde = this.enPantalla.mostrar({
          titulo: String(evento.datos['titulo'] || 'Nueva notificación'),
          mensaje: String(evento.datos['mensaje'] ?? ''),
          url,
        });
        // Ya está viendo esa pantalla (el chat del ticket): el aviso queda leído, como en WhatsApp
        if (donde === 'nada' && url) {
          cargada.then(() => this.leerLasDe(url));
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.dejarDeEscuchar?.();
    clearInterval(this.revision);
  }

  /** Cerrar al hacer clic fuera */
  @HostListener('document:click', ['$event.target'])
  fuera(objetivo: EventTarget | null): void {
    if (
      this.abierta() &&
      objetivo instanceof Node &&
      !this.elemento.nativeElement.contains(objetivo)
    ) {
      this.abierta.set(false);
    }
  }

  icono(n: Notificacion): string {
    return iconoDeAviso(n.icono, n.tipo);
  }

  modulo(n: Notificacion): { nombre: string; clase: string } {
    return MODULOS_AVISO[n.modulo ?? 'sistema'] ?? MODULOS_AVISO['sistema'];
  }

  /** Color del círculo: rojo lo vencido o rechazado; si no, el color de su módulo (ticket, solicitud, acta…) */
  tono(n: Notificacion): string {
    const icono = this.icono(n);
    if (
      [
        'lucideTriangleAlert',
        'lucideCircleX',
        'lucideUserX',
        'lucideFileWarning',
        'lucideAlarmClock',
      ].includes(icono)
    ) {
      return 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300';
    }

    return this.modulo(n).clase;
  }

  filtrar(filtro: 'todas' | 'sinLeer'): void {
    if (this.filtro() !== filtro) {
      this.filtro.set(filtro);
      this.notificaciones.set([]);
      this.cargar();
    }
  }

  /** Trae las siguientes 20 (más antiguas) y las suma a la lista */
  async verMas(): Promise<void> {
    const ultima = this.notificaciones().at(-1);
    if (!ultima) {
      return;
    }
    this.cargandoMas.set(true);
    try {
      const respuesta = await this.http.get<RespuestaCampana>('/api/notificaciones', {
        ...this.parametros(),
        antesDe: ultima.creadaEn,
      });
      const vistas = new Set(this.notificaciones().map((n) => n.id));
      this.notificaciones.update((lista) => [
        ...lista,
        ...respuesta.notificaciones.filter((n) => !vistas.has(n.id)),
      ]);
      this.hayMas.set(respuesta.hayMas);
      this.sinLeer.set(respuesta.sinLeer);
    } catch {
      // Se puede volver a intentar con el mismo botón
    } finally {
      this.cargandoMas.set(false);
    }
  }

  private parametros(): Record<string, string> {
    return this.filtro() === 'sinLeer' ? { soloSinLeer: 'true' } : {};
  }

  alternar(): void {
    this.abierta.update((abierta) => !abierta);
    if (this.abierta()) {
      this.cargar();
    }
  }

  async abrir(notificacion: Notificacion): Promise<void> {
    this.abierta.set(false);
    if (!notificacion.leida) {
      try {
        this.sinLeer.set(
          (await this.http.post<{ sinLeer: number }>(`/api/notificaciones/${notificacion.id}/leer`))
            .sinLeer,
        );
      } catch {
        // Si falla, igual se abre el enlace
      }
    }
    if (notificacion.url) {
      const destino = new URL(notificacion.url, window.location.origin);
      this.router.navigateByUrl(destino.pathname + destino.search);
    }
  }

  /** Marca leídas las que llevan a esa pantalla y siguen sin leer */
  private async leerLasDe(url: string): Promise<void> {
    const ruta = rutaDe(url);
    for (const notificacion of this.notificaciones().filter(
      (n) => !n.leida && n.url && rutaDe(n.url) === ruta,
    )) {
      try {
        this.sinLeer.set(
          (await this.http.post<{ sinLeer: number }>(`/api/notificaciones/${notificacion.id}/leer`))
            .sinLeer,
        );
        this.notificaciones.update((lista) =>
          lista.map((n) => (n.id === notificacion.id ? { ...n, leida: true } : n)),
        );
      } catch {
        // Queda sin leer: se puede abrir desde la campana
      }
    }
  }

  async leerTodas(): Promise<void> {
    await this.http.post('/api/notificaciones/leer-todas');
    await this.cargar();
  }

  /**
   * Trae las 20 más recientes. Si ya se habían cargado más con "Ver más", las más antiguas se conservan debajo (así la
   * lista no se acorta mientras está abierta).
   */
  private async cargar(): Promise<void> {
    try {
      const respuesta = await this.http.get<RespuestaCampana>(
        '/api/notificaciones',
        this.parametros(),
      );
      this.sinLeer.set(respuesta.sinLeer);
      const nuevas = new Set(respuesta.notificaciones.map((n) => n.id));
      const masAntigua = respuesta.notificaciones.at(-1)?.creadaEn;
      const yaCargadas = masAntigua
        ? this.notificaciones().filter((n) => !nuevas.has(n.id) && n.creadaEn < masAntigua)
        : [];
      this.notificaciones.set([...respuesta.notificaciones, ...yaCargadas]);
      this.hayMas.set(yaCargadas.length ? this.hayMas() : respuesta.hayMas);
    } catch {
      // Sin conexión: se reintenta en la próxima revisión
    }
  }
}
