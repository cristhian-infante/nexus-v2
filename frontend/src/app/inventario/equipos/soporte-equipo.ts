import { DatePipe } from '@angular/common';
import { computed, Component, OnDestroy, OnInit, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideImagePlus, lucidePencil, lucidePlus, lucideSearch, lucideTicket, lucideTrash2, lucideWrench, lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';

/**
 * Una atención de soporte del equipo: el problema que tuvo y la solución aplicada. Las de un ticket
 * resuelto traen el ticket; las registradas directo en el equipo traen su id y van sin ticket.
 */
export interface AtencionEquipo {
  id: number | null;
  ticketId: number | null;
  codigo: string | null;
  titulo: string | null;
  estado: string | null;
  estadoEtiqueta: string | null;
  problema: string;
  solucion: string | null;
  tecnico: string | null;
  fecha: string | null;
  /** Ids de las fotos (evidencias del equipo) de una atención sin ticket */
  fotos: number[];
}

/** Como las evidencias: el servidor acepta hasta 10 MB y revisa que sea una imagen */
const MAXIMO_FOTOS = 5;
const MAXIMO_MB = 8;
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/** Una foto elegida en el formulario, con su vista previa */
interface FotoElegida {
  archivo: File;
  vista: string;
}

/** Color del estado del ticket en el historial: cerrado (confirmado) en verde, resuelto en azul, reabierto en ámbar */
const CLASES_ESTADO: Record<string, string> = {
  cerrado: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  resuelto: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
};

/** Fecha y hora local para un input datetime-local: 2026-11-11T09:30 */
function ahoraLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/**
 * Historial de soporte del equipo: cada vez que un ticket suyo se resolvió, cuál fue el problema y
 * qué solución se aplicó, con el técnico y el ticket. TI también registra aquí lo que atendió sin
 * ticket (nadie lo reportó), y solo eso se puede borrar.
 */
@Component({
  selector: 'nx-soporte-equipo',
  imports: [
    DatePipe,
    Ver,
    NgIcon,
    FormsModule,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
  ],
  providers: [provideIcons({ lucideImagePlus, lucidePencil, lucidePlus, lucideSearch, lucideTicket, lucideTrash2, lucideWrench, lucideX })],
  template: `
    <section class="overflow-hidden rounded-xl border bg-card shadow-xs">
      <header class="flex flex-col gap-3 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex min-w-0 items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ng-icon name="lucideWrench" size="18" />
          </span>
          <div class="min-w-0">
            <h2 class="font-semibold text-balance">Atenciones de soporte</h2>
            @if (atenciones(); as todas) {
              <p class="text-xs text-muted-foreground tabular-nums">
                {{ todas.length }} {{ todas.length === 1 ? 'atención' : 'atenciones' }} · {{ conTicket() }} con ticket ·
                {{ todas.length - conTicket() }} sin ticket
              </p>
            }
          </div>
        </div>
        @if (puedeRegistrar()) {
          <button hlmBtn size="sm" class="w-full sm:w-auto" (click)="abrirRegistro()">
            <ng-icon name="lucidePlus" />Registrar soporte
          </button>
        }
      </header>

      @if (atenciones(); as todas) {
        @if (todas.length > porPagina) {
          <div class="flex flex-col gap-2 border-b bg-muted/30 px-5 py-3 sm:flex-row sm:items-center">
            <div class="relative w-full sm:max-w-xs">
              <ng-icon
                name="lucideSearch"
                size="16"
                class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                hlmInput
                type="search"
                class="h-9 w-full bg-background pl-8"
                placeholder="Buscar problema, solución, técnico o ticket"
                aria-label="Buscar en el historial de soporte"
                [ngModel]="busqueda()"
                (ngModelChange)="buscar($event)"
              />
            </div>
            <div class="inline-flex w-full rounded-lg border bg-background p-0.5 sm:ml-auto sm:w-auto" role="group" aria-label="Filtrar por origen">
              @for (opcion of origenes; track opcion.valor) {
                <button
                  type="button"
                  class="flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors sm:flex-none"
                  [class]="origen() === opcion.valor ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
                  [attr.aria-pressed]="origen() === opcion.valor"
                  (click)="filtrarOrigen(opcion.valor)"
                >
                  {{ opcion.etiqueta }}
                </button>
              }
            </div>
          </div>
        }

        <ul class="divide-y">
          @for (a of visibles(); track a.ticketId ? 't' + a.ticketId : 'a' + a.id) {
            <li class="group px-5 py-4 transition-colors hover:bg-muted/30">
              <div class="flex gap-3">
                <span
                  class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border"
                  [class]="a.ticketId ? 'bg-primary/5 text-primary' : 'bg-muted text-muted-foreground'"
                  [title]="a.ticketId ? 'Atención de un ticket' : 'Registrada sin ticket'"
                >
                  <ng-icon [name]="a.ticketId ? 'lucideTicket' : 'lucideWrench'" size="15" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-start gap-x-2 gap-y-1">
                    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                      @if (a.ticketId) {
                        <a class="font-mono text-sm font-semibold text-primary hover:underline" nxVer="ticket" [nxVerId]="a.ticketId">{{
                          a.codigo
                        }}</a>
                        <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" [class]="clase(a.estado)">{{
                          a.estadoEtiqueta
                        }}</span>
                      } @else {
                        <span class="text-sm font-semibold">Soporte directo</span>
                        <span class="rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Sin ticket</span>
                      }
                    </div>
                    @if (!a.ticketId && a.id && puedeRegistrar()) {
                      <div class="-my-1 flex shrink-0 items-center gap-0.5 sm:opacity-60 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                        <button hlmBtn size="icon-sm" variant="ghost" class="text-muted-foreground" title="Editar atención" (click)="abrirEdicion(a)">
                          <ng-icon name="lucidePencil" /><span class="sr-only">Editar atención</span>
                        </button>
                        <button
                          hlmBtn
                          size="icon-sm"
                          variant="ghost"
                          class="text-muted-foreground hover:text-destructive"
                          title="Borrar atención"
                          (click)="eliminar(a.id)"
                        >
                          <ng-icon name="lucideTrash2" /><span class="sr-only">Borrar atención</span>
                        </button>
                      </div>
                    }
                  </div>
                  <p class="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {{ a.fecha ? (a.fecha | date: "d MMM yyyy 'a las' HH:mm") : 'Sin fecha' }}{{ a.tecnico ? ' · ' + a.tecnico : '' }}
                  </p>
                  @if (a.titulo) {
                    <p class="mt-1 text-sm text-pretty text-muted-foreground">{{ a.titulo }}</p>
                  }

                  <dl class="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                    <div class="min-w-0 border-l-2 border-amber-400/70 pl-3">
                      <dt class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Problema</dt>
                      <dd class="mt-0.5 break-words whitespace-pre-line text-pretty" [class.line-clamp-3]="!expandida(a)">{{ a.problema }}</dd>
                    </div>
                    <div class="min-w-0 border-l-2 border-emerald-500/70 pl-3">
                      <dt class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Solución</dt>
                      <dd class="mt-0.5 break-words whitespace-pre-line text-pretty" [class.line-clamp-3]="!expandida(a)">{{ a.solucion ?? '—' }}</dd>
                    </div>
                  </dl>
                  @if (esLarga(a)) {
                    <button type="button" class="mt-1.5 text-xs font-medium text-primary hover:underline" (click)="alternar(a)">
                      {{ expandida(a) ? 'Ver menos' : 'Ver todo' }}
                    </button>
                  }

                  @if (a.fotos?.length || (!a.ticketId && a.id && puedeRegistrar())) {
                    <div class="mt-3 flex flex-wrap gap-2">
                      @for (foto of a.fotos; track foto; let i = $index) {
                        <div class="relative">
                          <a
                            [href]="urlFoto(foto)"
                            target="_blank"
                            rel="noopener"
                            class="block size-14 overflow-hidden rounded-lg outline-1 -outline-offset-1 outline-black/10 transition-opacity hover:opacity-80 dark:outline-white/10"
                            [title]="'Ver foto ' + (i + 1)"
                          >
                            <img [src]="urlFoto(foto)" [alt]="'Foto ' + (i + 1) + ' de la atención'" loading="lazy" class="size-full object-cover" />
                          </a>
                          @if (!a.ticketId && a.id && puedeRegistrar()) {
                            <button
                              type="button"
                              class="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-colors after:absolute after:-inset-2 hover:text-destructive"
                              [title]="'Quitar foto ' + (i + 1)"
                              [disabled]="subiendo() === a.id"
                              (click)="quitarFotoGuardada(a.id, foto)"
                            >
                              <ng-icon name="lucideX" size="11" /><span class="sr-only">Quitar foto {{ i + 1 }}</span>
                            </button>
                          }
                        </div>
                      }
                      @if (!a.ticketId && a.id && puedeRegistrar() && (a.fotos?.length ?? 0) < maximoFotos) {
                        <label
                          [for]="'agregar-fotos-' + a.id"
                          class="flex size-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed text-[10px] text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-primary"
                          [class.pointer-events-none]="subiendo() === a.id"
                          [class.opacity-60]="subiendo() === a.id"
                          [title]="'Agregar fotos (hasta ' + maximoFotos + ')'"
                        >
                          <ng-icon name="lucideImagePlus" size="16" />{{ subiendo() === a.id ? 'Subiendo' : 'Foto' }}
                        </label>
                        <input
                          [id]="'agregar-fotos-' + a.id"
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                          class="sr-only"
                          (change)="agregarFotos(a, $any($event.target))"
                        />
                      }
                    </div>
                  }
                </div>
              </div>
            </li>
          } @empty {
            <li class="flex flex-col items-center gap-2 px-5 py-10 text-center">
              <span class="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <ng-icon [name]="busqueda() || origen() !== 'todas' ? 'lucideSearch' : 'lucideWrench'" size="18" />
              </span>
              <p class="text-sm font-medium">
                {{ busqueda() || origen() !== 'todas' ? 'Sin resultados' : 'Sin atenciones todavía' }}
              </p>
              <p class="max-w-xs text-xs text-pretty text-muted-foreground">
                {{
                  busqueda() || origen() !== 'todas'
                    ? 'Ninguna atención coincide con el filtro. Prueba con otras palabras.'
                    : 'Aquí aparecerán los tickets resueltos de este equipo y el soporte registrado sin ticket.'
                }}
              </p>
            </li>
          }
        </ul>

        @if (filtradas().length > porPagina) {
          <footer class="flex flex-col items-center gap-2 border-t bg-muted/30 px-5 py-3 sm:flex-row sm:justify-between">
            <span class="text-xs text-muted-foreground tabular-nums">
              Mostrando {{ visibles().length }} de {{ filtradas().length }}
            </span>
            <div class="flex gap-2">
              @if (mostrados() > porPagina) {
                <button hlmBtn size="sm" variant="ghost" (click)="mostrados.set(porPagina)">Ver menos</button>
              }
              @if (filtradas().length > visibles().length) {
                <button hlmBtn size="sm" variant="outline" (click)="mostrados.update((n) => n + porPagina)">
                  Ver {{ Math.min(porPagina, filtradas().length - visibles().length) }} más
                </button>
              }
            </div>
          </footer>
        }
      } @else {
        <div class="space-y-4 p-5">
          @for (i of [1, 2, 3]; track i) {
            <div class="flex gap-3">
              <div class="size-8 animate-pulse rounded-full bg-muted"></div>
              <div class="flex-1 space-y-2">
                <div class="h-4 w-40 animate-pulse rounded bg-muted"></div>
                <div class="h-12 animate-pulse rounded bg-muted"></div>
              </div>
            </div>
          }
        </div>
      }
    </section>

    <hlm-dialog [state]="registrando() ? 'open' : 'closed'" (closed)="cerrarFormulario()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90vh] overflow-y-auto sm:max-w-lg"
      >
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() ? 'Editar soporte' : 'Registrar soporte' }}</h3>
            <p hlmDialogDescription>
              @if (editando()) {
                Corrige o completa lo que se registró: problema, solución, fecha y fotos.
              } @else {
                Lo que atendiste en este equipo sin que nadie generara un ticket. Queda a tu nombre en
                su historial de soporte.
              }
            </p>
          </hlm-dialog-header>
          <div class="space-y-1.5">
            <label hlmLabel for="atencion-problema">Problema</label>
            <textarea
              hlmInput
              id="atencion-problema"
              name="problema"
              rows="3"
              maxlength="2000"
              class="min-h-20 w-full py-2"
              placeholder="Qué tenía el equipo"
              [(ngModel)]="problema"
            ></textarea>
            @if (errores()['problema']) {
              <p class="text-sm text-destructive">{{ errores()['problema'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="atencion-solucion">Solución</label>
            <textarea
              hlmInput
              id="atencion-solucion"
              name="solucion"
              rows="3"
              maxlength="2000"
              class="min-h-20 w-full py-2"
              placeholder="Qué se hizo para solucionarlo"
              [(ngModel)]="solucion"
            ></textarea>
            @if (errores()['solucion']) {
              <p class="text-sm text-destructive">{{ errores()['solucion'] }}</p>
            }
          </div>
          <div class="space-y-1.5">
            <span hlmLabel>Fotos <span class="font-normal text-muted-foreground">(opcional, hasta {{ maximoFotos }})</span></span>
            <div class="flex flex-wrap gap-2">
              @for (foto of editando()?.fotos ?? []; track foto; let i = $index) {
                <div class="relative size-20 overflow-hidden rounded-md border">
                  <img [src]="urlFoto(foto)" [alt]="'Foto guardada ' + (i + 1)" class="size-full object-cover" />
                  <button
                    type="button"
                    class="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm hover:bg-background hover:text-destructive"
                    [title]="'Quitar foto guardada ' + (i + 1)"
                    (click)="quitarFotoGuardada(editando()!.id!, foto)"
                  >
                    <ng-icon name="lucideX" size="14" /><span class="sr-only">Quitar foto guardada</span>
                  </button>
                </div>
              }
              @for (f of fotos(); track f.vista; let i = $index) {
                <div class="relative size-20 overflow-hidden rounded-md border">
                  <img [src]="f.vista" [alt]="f.archivo.name" class="size-full object-cover" />
                  <button
                    type="button"
                    class="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm hover:bg-background"
                    [title]="'Quitar ' + f.archivo.name"
                    (click)="quitarFoto(i)"
                  >
                    <ng-icon name="lucideX" size="14" /><span class="sr-only">Quitar foto</span>
                  </button>
                </div>
              }
              @if (fotos().length + guardadas() < maximoFotos) {
                <label
                  for="atencion-fotos"
                  class="flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground transition-colors hover:bg-muted"
                >
                  <ng-icon name="lucideImagePlus" size="20" />Agregar
                </label>
                <input
                  id="atencion-fotos"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                  class="sr-only"
                  (change)="elegirFotos($any($event.target))"
                />
              }
            </div>
            @if (errores()['fotos']) {
              <p class="text-sm text-destructive">{{ errores()['fotos'] }}</p>
            } @else {
              <p class="text-xs text-muted-foreground">Por ejemplo, cómo estaba el equipo o la pantalla del error. JPG, PNG, WEBP o HEIC de hasta {{ maximoMb }} MB.</p>
            }
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="atencion-fecha">Fecha y hora</label>
            <input
              hlmInput
              id="atencion-fecha"
              name="fecha"
              type="datetime-local"
              class="w-full sm:w-64"
              [max]="maximo"
              [(ngModel)]="fecha"
            />
            @if (errores()['fecha']) {
              <p class="text-sm text-destructive">{{ errores()['fecha'] }}</p>
            } @else {
              <p class="text-xs text-muted-foreground">
                Cuándo se atendió; si fue antes, cámbiala.
              </p>
            }
          </div>
          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="cerrarFormulario()">
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="guardando()">
              {{ guardando() ? 'Guardando...' : editando() ? 'Guardar cambios' : 'Registrar' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class SoporteEquipo implements OnInit, OnDestroy {
  readonly etiqueta = input.required<string>();
  /** Técnicos de TI (soporte.tickets.atender): registran y borran lo atendido sin ticket */
  readonly puedeRegistrar = input(false);
  /** Cada vez que sube, abre el formulario (el botón "Registrar soporte" de la ficha o ?registrar=1) */
  readonly pedirRegistro = input(0);

  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  readonly maximoFotos = MAXIMO_FOTOS;
  readonly maximoMb = MAXIMO_MB;
  readonly fotos = signal<FotoElegida[]>([]);
  /** La atención a la que se le están subiendo o quitando fotos */
  readonly subiendo = signal<number | null>(null);
  /** El historial crece con cada ticket: se muestran de 5 en 5, con búsqueda */
  readonly porPagina = 5;
  readonly Math = Math;
  readonly mostrados = signal(5);
  readonly busqueda = signal('');
  readonly origenes = [
    { valor: 'todas', etiqueta: 'Todas' },
    { valor: 'ticket', etiqueta: 'Con ticket' },
    { valor: 'directa', etiqueta: 'Sin ticket' },
  ] as const;
  readonly origen = signal<'todas' | 'ticket' | 'directa'>('todas');
  readonly conTicket = computed(() => (this.atenciones() ?? []).filter((a) => a.ticketId).length);
  /** Atenciones con el texto completo a la vista (las demás se recortan a 3 líneas) */
  private readonly abiertas = signal<ReadonlySet<string>>(new Set());
  readonly filtradas = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const origen = this.origen();
    const lista = (this.atenciones() ?? []).filter(
      (a) => origen === 'todas' || (origen === 'ticket') === Boolean(a.ticketId),
    );
    if (!texto) {
      return lista;
    }
    return lista.filter((a) =>
      [a.codigo, a.titulo, a.problema, a.solucion, a.tecnico].some((campo) => campo?.toLowerCase().includes(texto)),
    );
  });
  readonly visibles = computed(() => this.filtradas().slice(0, this.mostrados()));
  /** La atención sin ticket que se está corrigiendo (null: se registra una nueva) */
  readonly editando = signal<AtencionEquipo | null>(null);
  /** Fotos que ya tiene la atención en edición (cuentan para el máximo) */
  readonly guardadas = computed(() => this.editando()?.fotos?.length ?? 0);
  private readonly confirmacion = inject(ConfirmacionService);
  readonly atenciones = signal<AtencionEquipo[] | null>(null);

  readonly registrando = signal(false);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});
  readonly problema = signal('');
  readonly solucion = signal('');
  readonly fecha = signal(ahoraLocal());
  maximo = ahoraLocal();

  constructor() {
    effect(() => {
      if (this.pedirRegistro() > 0 && this.puedeRegistrar()) {
        this.abrirRegistro();
      }
    });
  }

  private get url(): string {
    return `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/atenciones`;
  }

  async ngOnInit(): Promise<void> {
    try {
      this.atenciones.set(await this.http.get<AtencionEquipo[]>(this.url));
    } catch (error) {
      this.atenciones.set([]);
      avisos.error(error);
    }
  }

  ngOnDestroy(): void {
    this.limpiarFotos();
  }

  urlFoto(id: number): string {
    return `${this.apiUrl}/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/evidencias/${id}/archivo`;
  }

  elegirFotos(entrada: HTMLInputElement): void {
    const archivos = Array.from(entrada.files ?? []);
    entrada.value = '';
    const invalida = archivos.find((a) => (a.type && !TIPOS.includes(a.type)) || a.size > MAXIMO_MB * 1024 * 1024);
    if (invalida) {
      this.errores.update((e) => ({ ...e, fotos: `${invalida.name}: debe ser JPG, PNG, WEBP o HEIC de hasta ${MAXIMO_MB} MB.` }));
      return;
    }
    const libres = MAXIMO_FOTOS - this.guardadas() - this.fotos().length;
    if (archivos.length > libres) {
      this.errores.update((e) => ({ ...e, fotos: `Puedes subir como máximo ${MAXIMO_FOTOS} fotos.` }));
    } else {
      this.errores.update(({ fotos: _, ...resto }) => resto);
    }
    this.fotos.update((lista) => [
      ...lista,
      ...archivos.slice(0, Math.max(libres, 0)).map((archivo) => ({ archivo, vista: URL.createObjectURL(archivo) })),
    ]);
  }

  /** Fotos para una atención ya registrada (si no se subieron al registrarla) */
  async agregarFotos(atencion: AtencionEquipo, entrada: HTMLInputElement): Promise<void> {
    const archivos = Array.from(entrada.files ?? []);
    entrada.value = '';
    if (!archivos.length || !atencion.id) {
      return;
    }
    const invalida = archivos.find((a) => (a.type && !TIPOS.includes(a.type)) || a.size > MAXIMO_MB * 1024 * 1024);
    if (invalida) {
      avisos.error(`${invalida.name}: debe ser JPG, PNG, WEBP o HEIC de hasta ${MAXIMO_MB} MB.`);
      return;
    }
    const libres = MAXIMO_FOTOS - (atencion.fotos?.length ?? 0);
    if (archivos.length > libres) {
      avisos.error(`Esta atención admite ${libres} foto${libres === 1 ? '' : 's'} más (hasta ${MAXIMO_FOTOS}).`);
      return;
    }
    const datos = new FormData();
    archivos.forEach((archivo) => datos.append('fotos', archivo, archivo.name));
    this.subiendo.set(atencion.id);
    try {
      this.atenciones.set(await this.http.post<AtencionEquipo[]>(`${this.url}/${atencion.id}/fotos`, datos));
      avisos.exito(archivos.length === 1 ? 'Foto agregada.' : 'Fotos agregadas.');
    } catch (error) {
      avisos.error(error);
    } finally {
      this.subiendo.set(null);
    }
  }

  async quitarFotoGuardada(atencionId: number, fotoId: number): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Quitar foto',
      mensaje: '¿Quitar esta foto de la atención? También se quita de las evidencias del equipo.',
      textoConfirmar: 'Quitar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    this.subiendo.set(atencionId);
    try {
      this.atenciones.set(await this.http.delete<AtencionEquipo[]>(`${this.url}/${atencionId}/fotos/${fotoId}`));
      if (this.editando()?.id === atencionId) {
        this.editando.set(this.atenciones()?.find((a) => a.id === atencionId && !a.ticketId) ?? null);
      }
      avisos.exito('Foto quitada.');
    } catch (error) {
      avisos.error(error);
    } finally {
      this.subiendo.set(null);
    }
  }

  quitarFoto(indice: number): void {
    const quitada = this.fotos()[indice];
    if (quitada) {
      URL.revokeObjectURL(quitada.vista);
    }
    this.fotos.update((lista) => lista.filter((_, i) => i !== indice));
    this.errores.update(({ fotos: _, ...resto }) => resto);
  }

  filtrarOrigen(origen: 'todas' | 'ticket' | 'directa'): void {
    this.origen.set(origen);
    this.mostrados.set(this.porPagina);
  }

  private clave(a: AtencionEquipo): string {
    return a.ticketId ? `t${a.ticketId}` : `a${a.id}`;
  }

  expandida(a: AtencionEquipo): boolean {
    return this.abiertas().has(this.clave(a));
  }

  /** Texto que pasa de unas 3 líneas: se ofrece "Ver todo" */
  esLarga(a: AtencionEquipo): boolean {
    return [a.problema, a.solucion].some((t) => !!t && (t.length > 160 || t.split('\n').length > 3));
  }

  alternar(a: AtencionEquipo): void {
    const clave = this.clave(a);
    this.abiertas.update((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(clave)) {
        nuevo.delete(clave);
      } else {
        nuevo.add(clave);
      }
      return nuevo;
    });
  }

  buscar(texto: string): void {
    this.busqueda.set(texto);
    this.mostrados.set(this.porPagina);
  }

  cerrarFormulario(): void {
    this.registrando.set(false);
    this.editando.set(null);
    this.limpiarFotos();
  }

  private limpiarFotos(): void {
    this.fotos().forEach((f) => URL.revokeObjectURL(f.vista));
    this.fotos.set([]);
  }

  clase(estado: string | null): string {
    return (
      CLASES_ESTADO[estado ?? ''] ??
      'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
    );
  }

  /** Abre el formulario con lo registrado para corregirlo o completarlo */
  abrirEdicion(atencion: AtencionEquipo): void {
    this.errores.set({});
    this.problema.set(atencion.problema ?? '');
    this.solucion.set(atencion.solucion ?? '');
    this.limpiarFotos();
    this.maximo = ahoraLocal();
    this.fecha.set(atencion.fecha ? atencion.fecha.slice(0, 16) : '');
    this.editando.set(atencion);
    this.registrando.set(true);
  }

  abrirRegistro(): void {
    this.editando.set(null);
    this.errores.set({});
    this.problema.set('');
    this.solucion.set('');
    this.limpiarFotos();
    this.maximo = ahoraLocal();
    this.fecha.set(this.maximo);
    this.registrando.set(true);
  }

  async guardar(): Promise<void> {
    this.errores.set({});
    this.guardando.set(true);
    try {
      const fecha = this.fecha() ? `${this.fecha()}:00` : null;
      const enEdicion = this.editando();
      if (enEdicion?.id) {
        // Primero los datos; luego, si eligió fotos nuevas, se agregan
        this.atenciones.set(
          await this.http.put<AtencionEquipo[]>(`${this.url}/${enEdicion.id}`, { problema: this.problema(), solucion: this.solucion(), fecha }),
        );
        if (this.fotos().length) {
          const datos = new FormData();
          this.fotos().forEach((f) => datos.append('fotos', f.archivo, f.archivo.name));
          this.atenciones.set(await this.http.post<AtencionEquipo[]>(`${this.url}/${enEdicion.id}/fotos`, datos));
        }
        this.registrando.set(false);
        this.editando.set(null);
        this.limpiarFotos();
        avisos.exito('Atención actualizada.');
        return;
      }
      // Con fotos va como formulario (multipart); sin fotos, como siempre
      let cuerpo: FormData | object = { problema: this.problema(), solucion: this.solucion(), fecha };
      if (this.fotos().length) {
        const datos = new FormData();
        datos.append('problema', this.problema());
        datos.append('solucion', this.solucion());
        if (fecha) {
          datos.append('fecha', fecha);
        }
        this.fotos().forEach((f) => datos.append('fotos', f.archivo, f.archivo.name));
        cuerpo = datos;
      }
      this.atenciones.set(await this.http.post<AtencionEquipo[]>(this.url, cuerpo));
      this.registrando.set(false);
      this.limpiarFotos();
      avisos.exito('Soporte registrado en el historial del equipo.');
    } catch (error) {
      const api = ErrorApi.desde(error);
      if (api.estado === 422 && Object.keys(api.errores).length) {
        // El servidor marca la foto con su número (fotos.0): se muestra junto a las fotos
        const deFoto = Object.entries(api.errores).find(([campo]) => campo.startsWith('fotos.'));
        this.errores.set(deFoto ? { ...api.errores, fotos: `Foto ${Number(deFoto[0].split('.')[1]) + 1}: ${deFoto[1]}` } : api.errores);
      } else {
        avisos.error(api);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  async eliminar(id: number): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Borrar atención',
      mensaje: '¿Borrar esta atención registrada sin ticket? No se puede deshacer.',
      textoConfirmar: 'Borrar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    try {
      this.atenciones.set(await this.http.delete<AtencionEquipo[]>(`${this.url}/${id}`));
      avisos.exito('Atención borrada.');
    } catch (error) {
      avisos.error(error);
    }
  }
}
