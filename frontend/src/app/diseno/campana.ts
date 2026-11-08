import { Component, ElementRef, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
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
import { AvisosEnPantalla } from '../nucleo/avisos-en-pantalla';
import { TiempoRealService } from '../nucleo/tiempo-real.service';

interface Notificacion {
  id: string;
  tipo?: string;
  titulo?: string;
  mensaje?: string;
  /** Nombre del ícono de lucide en kebab-case ("file-up"), como lo guardan v1 y la v2 */
  icono?: string;
  url?: string;
  leida: boolean;
  creadaEn: string;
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
  const lucide = 'lucide' + nombre.split('-').map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1)).join('');

  return ICONOS_CONOCIDOS.has(lucide) ? lucide : 'lucideBell';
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
 * Campana del encabezado (notificaciones-campana de v1): cuántas faltan leer, las 20 más recientes,
 * marcar como leída al abrirla y "Marcar todas como leídas". Las notificaciones de v1 y de la v2 son
 * las mismas filas; su url se abre por la ruta, sin el dominio.
 */
@Component({
  selector: 'nx-campana',
  imports: [NgIcon],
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
          <span class="absolute top-0.5 right-0.5 min-w-[1.15rem] rounded-full bg-destructive px-1 text-center text-[10px] leading-[1.15rem] font-bold text-white ring-2 ring-background">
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
                <span class="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">{{ sinLeer() }} nuevas</span>
              }
            </div>
            <div class="flex items-center gap-3">
              @if (sinLeer() > 0) {
                <button type="button" class="flex items-center gap-1 text-xs font-medium text-primary hover:underline" (click)="leerTodas()">
                  <ng-icon name="lucideCheckCheck" size="14" /><span>Marcar todas</span>
                </button>
              }
              <button
                type="button"
                class="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                [title]="enPantalla.sonidoActivo() ? 'Silenciar el sonido de los avisos' : 'Activar el sonido de los avisos'"
                (click)="enPantalla.alternarSonido()"
              >
                <ng-icon [name]="enPantalla.sonidoActivo() ? 'lucideVolume2' : 'lucideVolumeX'" size="16" />
                <span class="sr-only">{{ enPantalla.sonidoActivo() ? 'Silenciar el sonido de los avisos' : 'Activar el sonido de los avisos' }}</span>
              </button>
            </div>
          </div>
          @if (enPantalla.permisoEscritorio() === 'default') {
            <button type="button" class="flex w-full items-center gap-3 border-b bg-primary/5 px-4 py-2.5 text-left text-xs hover:bg-primary/10" (click)="enPantalla.activarEscritorio()">
              <ng-icon name="lucideMonitorSmartphone" size="18" class="shrink-0 text-primary" />
              <span><span class="font-semibold">Activa los avisos en tu escritorio</span><span class="block text-muted-foreground">Te llegan aunque estés en otra ventana, como en WhatsApp.</span></span>
            </button>
          }
          <ul class="max-h-[min(28rem,70vh)] overflow-auto p-1.5">
            @for (n of notificaciones(); track n.id) {
              <li>
                <button
                  type="button"
                  class="flex w-full gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-muted"
                  [class]="n.leida ? '' : 'bg-primary/5'"
                  (click)="abrir(n)"
                >
                  <span class="relative grid size-9 shrink-0 place-items-center rounded-full" [class]="tono(n)">
                    <ng-icon [name]="icono(n)" size="17" />
                    @if (!n.leida) {
                      <span class="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-popover"></span>
                    }
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block text-sm leading-snug" [class]="n.leida ? 'font-medium text-muted-foreground' : 'font-semibold'">{{ n.titulo ?? 'Notificación' }}</span>
                    <span class="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{{ n.mensaje }}</span>
                    <span class="mt-1 block text-[11px] text-muted-foreground/80">{{ haceCuanto(n.creadaEn) }}</span>
                  </span>
                </button>
              </li>
            } @empty {
              <li class="flex flex-col items-center gap-2 px-3 py-10 text-center text-sm text-muted-foreground">
                <span class="grid size-12 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"><ng-icon name="lucideCheckCheck" size="22" /></span>
                Todo al día
              </li>
            }
          </ul>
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
  protected readonly haceCuanto = haceCuanto;
  private revision?: ReturnType<typeof setInterval>;

  private dejarDeEscuchar?: () => void;

  ngOnInit(): void {
    this.cargar();
    this.revision = setInterval(() => this.cargar(), INTERVALO_MS);
    this.dejarDeEscuchar = this.tiempoReal.escuchar((evento) => {
      if (evento.tipo === 'notificacion') {
        this.cargar();
        // El acuse de lo que uno mismo acaba de hacer solo actualiza la campana: la pantalla ya lo confirmó
        if (evento.datos['silencioso'] === true) {
          return;
        }
        this.enPantalla.mostrar({
          titulo: String(evento.datos['titulo'] || 'Nueva notificación'),
          mensaje: String(evento.datos['mensaje'] ?? ''),
          url: evento.datos['url'] ? String(evento.datos['url']) : null,
        });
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
    if (this.abierta() && objetivo instanceof Node && !this.elemento.nativeElement.contains(objetivo)) {
      this.abierta.set(false);
    }
  }

  icono(n: Notificacion): string {
    return iconoDeAviso(n.icono, n.tipo);
  }

  /** Color del círculo: rojo lo vencido o rechazado, verde lo resuelto o aprobado, el resto en la marca */
  tono(n: Notificacion): string {
    const icono = this.icono(n);
    if (['lucideTriangleAlert', 'lucideCircleX', 'lucideUserX', 'lucideFileWarning', 'lucideAlarmClock'].includes(icono)) {
      return 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300';
    }
    if (['lucideCircleCheck', 'lucideClipboardCheck', 'lucideUserCheck', 'lucidePartyPopper', 'lucideFileCheck'].includes(icono)) {
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300';
    }

    return 'bg-primary/10 text-primary';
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
        this.sinLeer.set((await this.http.post<{ sinLeer: number }>(`/api/notificaciones/${notificacion.id}/leer`)).sinLeer);
      } catch {
        // Si falla, igual se abre el enlace
      }
    }
    if (notificacion.url) {
      const destino = new URL(notificacion.url, window.location.origin);
      this.router.navigateByUrl(destino.pathname + destino.search);
    }
  }

  async leerTodas(): Promise<void> {
    await this.http.post('/api/notificaciones/leer-todas');
    await this.cargar();
  }

  private async cargar(): Promise<void> {
    try {
      const respuesta = await this.http.get<{ sinLeer: number; notificaciones: Notificacion[] }>('/api/notificaciones');
      this.sinLeer.set(respuesta.sinLeer);
      this.notificaciones.set(respuesta.notificaciones);
    } catch {
      // Sin conexión: se reintenta en la próxima revisión
    }
  }
}
