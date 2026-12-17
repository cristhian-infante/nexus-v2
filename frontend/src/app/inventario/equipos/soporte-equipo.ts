import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideImagePlus, lucidePlus, lucideTrash2, lucideWrench, lucideX } from '@ng-icons/lucide';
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
  providers: [provideIcons({ lucideImagePlus, lucidePlus, lucideTrash2, lucideWrench, lucideX })],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 class="flex items-center gap-2 font-semibold">
          <ng-icon name="lucideWrench" class="text-muted-foreground" /><span
            >Atenciones de soporte</span
          >
        </h2>
        @if (puedeRegistrar()) {
          <button hlmBtn size="sm" variant="outline" (click)="abrirRegistro()">
            <ng-icon name="lucidePlus" />Registrar soporte
          </button>
        }
      </div>
      @if (atenciones(); as lista) {
        <ol class="relative ml-2 border-l">
          @for (a of lista; track $index) {
            <li class="mb-6 ml-5 last:mb-0">
              <span
                class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-primary ring-4 ring-card"
              ></span>
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                @if (a.ticketId) {
                  <a
                    class="font-mono text-sm font-semibold text-primary hover:underline"
                    nxVer="ticket" [nxVerId]="a.ticketId"
                    >{{ a.codigo }}</a
                  >
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    [class]="clase(a.estado)"
                    >{{ a.estadoEtiqueta }}</span
                  >
                } @else {
                  <span
                    class="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground"
                    >Sin ticket</span
                  >
                }
                <span class="text-xs text-muted-foreground">
                  {{ a.fecha ? (a.fecha | date: 'd MMM yyyy, HH:mm') : 'Sin fecha'
                  }}{{ a.tecnico ? ' · ' + a.tecnico : '' }}
                </span>
                @if (!a.ticketId && a.id && puedeRegistrar()) {
                  <button
                    hlmBtn
                    size="icon-sm"
                    variant="ghost"
                    class="ml-auto text-muted-foreground hover:text-destructive"
                    title="Borrar atención"
                    (click)="eliminar(a.id)"
                  >
                    <ng-icon name="lucideTrash2" /><span class="sr-only">Borrar atención</span>
                  </button>
                }
              </div>
              @if (a.titulo) {
                <p class="mt-0.5 text-xs text-muted-foreground">{{ a.titulo }}</p>
              }
              <dl class="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                <div class="rounded-lg bg-muted/40 p-3">
                  <dt
                    class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                  >
                    Problema
                  </dt>
                  <dd class="mt-0.5 whitespace-pre-line">{{ a.problema }}</dd>
                </div>
                <div class="rounded-lg bg-muted/40 p-3">
                  <dt
                    class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                  >
                    Solución
                  </dt>
                  <dd class="mt-0.5 whitespace-pre-line">{{ a.solucion ?? '—' }}</dd>
                </div>
              </dl>
              @if (a.fotos?.length) {
                <div class="mt-2 flex flex-wrap gap-2">
                  @for (foto of a.fotos; track foto; let i = $index) {
                    <a
                      [href]="urlFoto(foto)"
                      target="_blank"
                      rel="noopener"
                      class="block size-16 overflow-hidden rounded-md border outline-1 -outline-offset-1 outline-black/10 transition-opacity hover:opacity-80 dark:outline-white/10"
                      [title]="'Ver foto ' + (i + 1)"
                    >
                      <img [src]="urlFoto(foto)" [alt]="'Foto ' + (i + 1) + ' de la atención'" loading="lazy" class="size-full object-cover" />
                    </a>
                  }
                </div>
              }
            </li>
          } @empty {
            <li class="ml-5 text-sm text-muted-foreground">
              Este equipo aún no tiene atenciones de soporte registradas.
            </li>
          }
        </ol>
      } @else {
        <div class="space-y-3">
          <div class="h-20 animate-pulse rounded-lg bg-muted"></div>
          <div class="h-20 animate-pulse rounded-lg bg-muted"></div>
        </div>
      }
    </section>

    <hlm-dialog [state]="registrando() ? 'open' : 'closed'" (closed)="registrando.set(false)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90vh] overflow-y-auto sm:max-w-lg"
      >
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Registrar soporte</h3>
            <p hlmDialogDescription>
              Lo que atendiste en este equipo sin que nadie generara un ticket. Queda a tu nombre en
              su historial de soporte.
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
              @if (fotos().length < maximoFotos) {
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
            <button hlmBtn type="button" variant="outline" (click)="registrando.set(false)">
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="guardando()">
              {{ guardando() ? 'Guardando...' : 'Registrar' }}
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
    const libres = MAXIMO_FOTOS - this.fotos().length;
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

  quitarFoto(indice: number): void {
    const quitada = this.fotos()[indice];
    if (quitada) {
      URL.revokeObjectURL(quitada.vista);
    }
    this.fotos.update((lista) => lista.filter((_, i) => i !== indice));
    this.errores.update(({ fotos: _, ...resto }) => resto);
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

  abrirRegistro(): void {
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
      // Con fotos va como formulario (multipart); sin fotos, como siempre
      const fecha = this.fecha() ? `${this.fecha()}:00` : null;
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
