import { Component, ElementRef, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBell } from '@ng-icons/lucide';
import { ApiService } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { TiempoRealService } from '../nucleo/tiempo-real.service';

interface Notificacion {
  id: string;
  tipo?: string;
  titulo?: string;
  mensaje?: string;
  url?: string;
  leida: boolean;
  creadaEn: string;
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
  providers: [provideIcons({ lucideBell })],
  template: `
    <div class="relative">
      <button type="button" class="relative rounded-md p-2 hover:bg-muted" title="Notificaciones" (click)="alternar()">
        <ng-icon name="lucideBell" size="20" />
        @if (sinLeer() > 0) {
          <span class="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-destructive px-1 text-center text-[10px] leading-5 font-semibold text-white">
            {{ sinLeer() > 99 ? '99+' : sinLeer() }}
          </span>
        }
      </button>

      @if (abierta()) {
        <div class="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg">
          <div class="flex items-center justify-between border-b px-3 py-2">
            <span class="text-sm font-semibold">Notificaciones</span>
            @if (sinLeer() > 0) {
              <button type="button" class="text-xs text-primary hover:underline" (click)="leerTodas()">Marcar todas como leídas</button>
            }
          </div>
          <ul class="max-h-96 divide-y overflow-auto">
            @for (n of notificaciones(); track n.id) {
              <li>
                <button type="button" class="flex w-full gap-2 px-3 py-2 text-left hover:bg-muted" (click)="abrir(n)">
                  <span class="mt-1.5 size-2 shrink-0 rounded-full" [class]="n.leida ? 'bg-transparent' : 'bg-primary'"></span>
                  <span class="min-w-0">
                    <span class="block text-sm font-medium" [class.text-destructive]="n.tipo === 'vencido'">{{ n.titulo ?? 'Notificación' }}</span>
                    <span class="line-clamp-2 block text-xs text-muted-foreground">{{ n.mensaje }}</span>
                    <span class="block text-[11px] text-muted-foreground">{{ haceCuanto(n.creadaEn) }}</span>
                  </span>
                </button>
              </li>
            } @empty {
              <li class="px-3 py-8 text-center text-sm text-muted-foreground">Todo al día</li>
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
        avisos.info(String(evento.datos['titulo'] || 'Nueva notificación'));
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
