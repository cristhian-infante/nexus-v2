import { HttpClient } from '@angular/common/http';
import {
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideDownload,
  lucideImageUp,
  lucidePlus,
  lucideTrash2,
  lucideType,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import {
  CajaCampo,
  CampoFirma,
  DatosFirma,
  PlantillaFirma,
  TIPOS_CAMPO,
  IconoFirma,
  TipoCampo,
  UbicacionFirma,
  cargarRecursos,
  ICONOS_FIRMA,
  descargarPng,
  dibujarFirma,
  nombreDelArchivo,
  precargarIconos,
} from './firma-correo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

const API = '/api/operaciones/firmas-correo';

/** El arrastre del límite de los textos (no es un dato) */
const LIMITE = '__limite';

const ICONO_INICIAL: Partial<Record<TipoCampo, IconoFirma>> = {
  icono: 'linkedin',
  telefono: 'telefono',
  web: 'web',
  celular: 'celular',
  correo: 'correo',
};

/**
 * Editor de la plantilla de firma de una empresa: el fondo (lo fijo, hecho en Illustrator) y encima los campos que
 * cambian por persona. Los campos se arrastran sobre la firma; a la derecha se cambia su letra, tamaño y color. Con
 * una persona elegida se ve su firma tal como la descargará.
 */
@Component({
  selector: 'nx-plantilla-firma',
  imports: [
    SelectorBuscable,
    FormsModule,
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    BuscarPersona,
  ],
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucideDownload,
      lucideImageUp,
      lucidePlus,
      lucideTrash2,
      lucideType,
    }),
  ],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <a
            routerLink="/operaciones/firmas-correo"
            class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ng-icon name="lucideArrowLeft" size="14" />Firmas de correo
          </a>
          <h1 class="text-2xl font-bold tracking-tight">
            {{ plantilla()?.empresa ?? 'Plantilla' }}
          </h1>
          <p class="text-sm text-muted-foreground">
            Arrastra cada dato a su lugar sobre la firma. Lo fijo (logo, líneas, íconos) va en el
            fondo.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            hlmBtn
            variant="outline"
            type="button"
            [disabled]="subiendo()"
            (click)="selectorFondo.click()"
          >
            <ng-icon name="lucideImageUp" />{{
              plantilla()?.fondoUrl ? 'Cambiar fondo' : 'Subir fondo'
            }}
          </button>
          <input
            #selectorFondo
            type="file"
            accept="image/png,image/jpeg"
            class="hidden"
            (change)="subirFondo($event)"
          />
          @if (fondo()) {
            <button hlmBtn variant="outline" type="button" (click)="descargar()">
              <ng-icon name="lucideDownload" />Descargar ejemplo
            </button>
          }
          <button hlmBtn type="button" [disabled]="guardando() || !fondo()" (click)="guardar()">
            {{ guardando() ? 'Guardando...' : cambios() ? 'Guardar cambios' : 'Guardado' }}
          </button>
        </div>
      </div>

      <div
        class="grid items-start gap-5 xl:grid-cols-[minmax(0,240px)_minmax(0,1fr)_minmax(0,270px)]"
      >
        <!-- Campos que se pueden agregar y las fuentes del diseño -->
        <aside class="min-w-0 space-y-5 rounded-xl border bg-card p-4 shadow-xs">
          <div class="space-y-2">
            <h2 class="text-sm font-semibold">Agregar dato</h2>
            @for (t of tipos; track t.tipo) {
              <button
                hlmBtn
                variant="outline"
                size="sm"
                type="button"
                class="h-auto min-h-8 w-full justify-start py-1.5 text-left whitespace-normal"
                [disabled]="!fondo()"
                (click)="agregar(t.tipo)"
              >
                <ng-icon name="lucidePlus" />{{ t.nombre }}
              </button>
            }
          </div>
          <div class="space-y-2">
            <h2 class="text-sm font-semibold">Fuentes del diseño</h2>
            @for (f of plantilla()?.fuentes ?? []; track f.id) {
              <div class="flex items-center gap-2 text-sm">
                <ng-icon name="lucideType" size="14" class="shrink-0 text-muted-foreground" />
                <span class="min-w-0 flex-1 truncate" [style.font-family]="familia(f.id)">{{
                  f.nombre
                }}</span>
                <button
                  type="button"
                  class="text-muted-foreground hover:text-destructive"
                  [attr.aria-label]="'Quitar ' + f.nombre"
                  (click)="quitarFuente(f.id)"
                >
                  <ng-icon name="lucideTrash2" size="14" />
                </button>
              </div>
            } @empty {
              <p class="text-xs text-muted-foreground">Sin fuentes: se usa Arial.</p>
            }
            <button
              hlmBtn
              variant="ghost"
              size="sm"
              type="button"
              class="h-auto min-h-8 w-full justify-start py-1.5 text-left whitespace-normal"
              [disabled]="subiendo()"
              (click)="selectorFuente.click()"
            >
              <ng-icon name="lucidePlus" />Subir fuente
            </button>
            <p class="text-xs text-muted-foreground">TTF, OTF o WOFF, las mismas del diseño.</p>
            <input
              #selectorFuente
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              class="hidden"
              (change)="subirFuente($event)"
            />
          </div>
          <div class="space-y-1.5">
            <h2 class="text-sm font-semibold">Límite de los textos</h2>
            <label class="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="size-4 accent-primary"
                [disabled]="!fondo()"
                [ngModel]="limiteTexto() !== null"
                (ngModelChange)="alternarLimite($event)"
              />
              Que no se monten sobre el diseño
            </label>
            <p class="text-xs text-muted-foreground">
              Sale una línea naranja sobre la firma: ponla antes de la barra o del logo. Si un
              nombre o cargo largo pasa de ahí, su letra se achica.
            </p>
          </div>
          <div class="space-y-1.5">
            <h2 class="text-sm font-semibold">Tamaño en el correo</h2>
            <div class="flex items-center gap-2">
              <input
                hlmInput
                id="ancho-final"
                type="number"
                min="100"
                max="3000"
                class="w-24"
                placeholder="540"
                aria-label="Ancho de la firma en el correo"
                [ngModel]="anchoFinal()"
                (ngModelChange)="anchoFinal.set(+$event || null); cambios.set(true)"
              />
              <span class="text-sm text-muted-foreground">px de ancho</span>
            </div>
            <p class="text-xs text-muted-foreground">
              El ancho de la firma en Illustrator (p. ej. 540). Sube el fondo más grande para que se
              vea nítido: al descargar se achica a este ancho.
            </p>
          </div>
          <div class="min-w-0 space-y-1.5">
            <h2 class="text-sm font-semibold">Ver con una persona</h2>
            <nx-buscar-persona idEntrada="firma-persona" [(elegida)]="persona" />
            <p class="text-xs text-muted-foreground">Sin persona se ven datos de ejemplo.</p>
          </div>
        </aside>

        <!-- La firma: el dibujo real y encima las cajas para elegir y mover cada dato -->
        <section class="rounded-xl border bg-muted/40 p-4">
          @if (fondo()) {
            <div
              #lienzo
              class="relative w-full touch-none select-none"
              (pointermove)="mover($event)"
              (pointerup)="soltar()"
              (pointerleave)="soltar()"
            >
              <canvas #canvas class="block h-auto w-full bg-white shadow-sm"></canvas>
              @for (caja of cajas(); track caja.id) {
                <div
                  class="absolute cursor-move rounded-sm outline-1 outline-dashed hover:outline-primary"
                  [class.outline-primary]="caja.id === elegido()"
                  [class.outline-transparent]="caja.id !== elegido()"
                  [class.bg-primary/5]="caja.id === elegido()"
                  [style.left.%]="(caja.x / ancho()) * 100"
                  [style.top.%]="(caja.y / alto()) * 100"
                  [style.width.%]="(caja.ancho / ancho()) * 100"
                  [style.height.%]="(caja.alto / alto()) * 100"
                  (pointerdown)="tomar($event, caja.id)"
                ></div>
              }
              <!-- El límite de los textos: se arrastra; lo que pase de ahí se achica -->
              @if (limiteTexto() !== null) {
                <div
                  class="absolute inset-y-0 z-10 w-3 -translate-x-1/2 cursor-col-resize"
                  [style.left.%]="(limiteTexto()! / ancho()) * 100"
                  title="Límite de los textos: arrástralo"
                  (pointerdown)="tomarLimite($event)"
                >
                  <div class="mx-auto h-full w-0 border-l-2 border-dashed border-amber-500"></div>
                </div>
              }
              @if (guias().x !== null) {
                <div
                  class="pointer-events-none absolute inset-y-0 w-px bg-fuchsia-500"
                  [style.left.%]="(guias().x! / ancho()) * 100"
                ></div>
              }
              @if (guias().y !== null) {
                <div
                  class="pointer-events-none absolute inset-x-0 h-px bg-fuchsia-500"
                  [style.top.%]="(guias().y! / alto()) * 100"
                ></div>
              }
            </div>
            <p class="mt-2 text-xs text-muted-foreground">
              Tamaño del fondo: {{ ancho() }} × {{ alto() }} px. Elige un dato y muévelo con el
              mouse o con las flechas del teclado. Al acercarlo a otro, se alinea solo y sale una
              línea guía.
            </p>

            <!-- Dirección, teléfono y web por sede: cada persona recibe los de su sede -->
            <div class="mt-4 space-y-3 rounded-lg border bg-card p-4">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="min-w-0">
                  <h2 class="text-sm font-semibold">Dirección, teléfono y web por sede</h2>
                  <p class="text-xs text-muted-foreground">
                    Escríbelos y marca las sedes que los usan. Salen en los datos «Dirección»,
                    «Teléfono» y «Web (según su sede)».
                  </p>
                </div>
                <button
                  hlmBtn
                  variant="outline"
                  size="sm"
                  type="button"
                  (click)="agregarUbicacion()"
                >
                  <ng-icon name="lucidePlus" />Agregar dirección
                </button>
              </div>
              @for (u of ubicaciones(); track u.id; let i = $index) {
                <div class="grid gap-3 rounded-lg border p-3 lg:grid-cols-2">
                  <div class="min-w-0 space-y-2">
                    <textarea
                      hlmInput
                      rows="2"
                      maxlength="300"
                      class="w-full py-1.5"
                      placeholder="Av. Ramón Mujica Nro. 108 Urb. El Chipe - Piura"
                      [attr.aria-label]="'Dirección ' + (i + 1)"
                      [ngModel]="u.direccion ?? ''"
                      (ngModelChange)="cambiarUbicacion(u.id, { direccion: $event })"
                    ></textarea>
                    <div class="grid grid-cols-2 gap-2">
                      <input
                        hlmInput
                        maxlength="100"
                        class="w-full"
                        placeholder="+073 - 326112"
                        [attr.aria-label]="'Teléfono ' + (i + 1)"
                        [ngModel]="u.telefono ?? ''"
                        (ngModelChange)="cambiarUbicacion(u.id, { telefono: $event })"
                      />
                      <input
                        hlmInput
                        maxlength="150"
                        class="w-full"
                        placeholder="www.empresa.com.pe"
                        [attr.aria-label]="'Web ' + (i + 1)"
                        [ngModel]="u.web ?? ''"
                        (ngModelChange)="cambiarUbicacion(u.id, { web: $event })"
                      />
                    </div>
                  </div>
                  <div class="min-w-0 space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-medium"
                        >Sedes que la usan ({{ u.sedeIds.length }})</span
                      >
                      <button
                        type="button"
                        class="text-muted-foreground hover:text-destructive"
                        [attr.aria-label]="'Quitar la dirección ' + (i + 1)"
                        (click)="quitarUbicacion(u.id)"
                      >
                        <ng-icon name="lucideTrash2" size="14" />
                      </button>
                    </div>
                    <div class="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                      @for (s of plantilla()?.sedes ?? []; track s.id) {
                        <label
                          class="flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
                          [class.border-primary]="u.sedeIds.includes(s.id)"
                          [class.bg-primary/10]="u.sedeIds.includes(s.id)"
                          [class.opacity-40]="sedeEnOtra(s.id, u.id)"
                          [title]="sedeEnOtra(s.id, u.id) ? 'Ya está en otra dirección' : ''"
                        >
                          <input
                            type="checkbox"
                            class="size-3.5 accent-primary"
                            [checked]="u.sedeIds.includes(s.id)"
                            [disabled]="sedeEnOtra(s.id, u.id)"
                            (change)="alternarSede(u.id, s.id)"
                          />
                          {{ s.nombre }}
                        </label>
                      }
                    </div>
                  </div>
                </div>
              } @empty {
                <p class="text-xs text-muted-foreground">
                  Aún no hay direcciones: agrega una por cada local (por ejemplo, Piura y Lima) y
                  marca sus sedes.
                </p>
              }
            </div>
          } @else {
            <div class="grid place-items-center gap-2 py-16 text-center">
              <ng-icon name="lucideImageUp" size="32" class="text-muted-foreground" />
              <p class="max-w-sm text-sm text-muted-foreground">
                {{
                  cargando()
                    ? 'Cargando...'
                    : 'Sube el fondo de la firma: expórtalo de Illustrator en PNG con lo fijo (logo, líneas, íconos) y sin los datos de la persona.'
                }}
              </p>
            </div>
          }
        </section>

        <!-- Cómo se ve el dato elegido -->
        <aside class="min-w-0 space-y-3 rounded-xl border bg-card p-4 shadow-xs">
          @if (campoElegido(); as c) {
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-sm font-semibold">{{ nombreDelTipo(c.tipo) }}</h2>
              <button
                hlmBtn
                variant="ghost"
                size="icon-sm"
                type="button"
                class="text-destructive hover:text-destructive"
                aria-label="Quitar el dato"
                (click)="quitar(c.id)"
              >
                <ng-icon name="lucideTrash2" />
              </button>
            </div>
            <!-- Cambiar qué muestra sin perder dónde está ni cómo se ve (un Texto fijo que debía ser el teléfono de la sede) -->
            <div class="space-y-1">
              <label hlmLabel for="f-tipo">Qué muestra</label>
              <select
                id="f-tipo"
                class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                [ngModel]="c.tipo"
                (ngModelChange)="cambiarTipo($event)"
              >
                @for (t of tipos; track t.tipo) {
                  <option [value]="t.tipo">{{ t.nombre }}</option>
                }
              </select>
            </div>
            @if (c.tipo === 'texto') {
              <div class="space-y-1">
                <label hlmLabel for="f-texto">Texto</label>
                <textarea
                  hlmInput
                  id="f-texto"
                  rows="2"
                  class="w-full py-1.5"
                  [ngModel]="c.texto ?? ''"
                  (ngModelChange)="cambiar({ texto: $event })"
                ></textarea>
                <p class="text-xs text-muted-foreground">
                  El mismo para todos: el teléfono, la web… Si cambia, edítalo aquí.
                </p>
              </div>
            }
            <div class="space-y-1">
              <label hlmLabel for="f-fuente">Fuente</label>
              <select
                id="f-fuente"
                class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                [ngModel]="c.fuenteId ?? null"
                (ngModelChange)="cambiar({ fuenteId: $event })"
              >
                <option [ngValue]="null">Arial (del sistema)</option>
                @for (f of plantilla()?.fuentes ?? []; track f.id) {
                  <option [ngValue]="f.id">{{ f.nombre }}</option>
                }
              </select>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <label hlmLabel for="f-tamano">Tamaño</label>
                <input
                  hlmInput
                  id="f-tamano"
                  type="number"
                  min="4"
                  max="400"
                  class="w-full"
                  [ngModel]="c.tamano"
                  (ngModelChange)="cambiar({ tamano: +$event || 4 })"
                />
              </div>
              <div class="space-y-1">
                <label hlmLabel for="f-color">Color</label>
                <input
                  id="f-color"
                  type="color"
                  class="h-9 w-full cursor-pointer rounded-md border bg-background"
                  [ngModel]="c.color"
                  (ngModelChange)="cambiar({ color: $event })"
                />
              </div>
              <div class="space-y-1">
                <label hlmLabel for="f-x">X</label>
                <input
                  hlmInput
                  id="f-x"
                  type="number"
                  min="0"
                  class="w-full"
                  [ngModel]="redondear(c.x)"
                  (ngModelChange)="cambiar({ x: +$event || 0 })"
                />
              </div>
              <div class="space-y-1">
                <label hlmLabel for="f-y">Y</label>
                <input
                  hlmInput
                  id="f-y"
                  type="number"
                  min="0"
                  class="w-full"
                  [ngModel]="redondear(c.y)"
                  (ngModelChange)="cambiar({ y: +$event || 0 })"
                />
              </div>
            </div>
            <div class="space-y-1">
              <label hlmLabel for="f-formato">Mayúsculas</label>
              <select
                id="f-formato"
                class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                [ngModel]="c.formato ?? 'tal-cual'"
                (ngModelChange)="cambiar({ formato: $event })"
              >
                <option value="tal-cual">Como está registrado</option>
                <option value="titulo">Mayúsculas iniciales (Auxiliar de Tesorería)</option>
                <option value="mayusculas">TODO EN MAYÚSCULAS</option>
              </select>
            </div>
            <div class="space-y-1.5 text-sm">
              <label class="flex items-center gap-2"
                ><input
                  type="checkbox"
                  class="size-4 accent-primary"
                  [ngModel]="!!c.negrita"
                  (ngModelChange)="cambiar({ negrita: $event })"
                />Negrita</label
              >
              <label class="flex items-center gap-2"
                ><input
                  type="checkbox"
                  class="size-4 accent-primary"
                  [ngModel]="!!c.subrayado"
                  (ngModelChange)="cambiar({ subrayado: $event })"
                />Subrayado</label
              >
              @if (c.tipo === 'nombre') {
                <label class="flex items-center gap-2"
                  ><input
                    type="checkbox"
                    class="size-4 accent-primary"
                    [ngModel]="!!c.soloPrimerNombre"
                    (ngModelChange)="cambiar({ soloPrimerNombre: $event })"
                  />Solo el primer nombre</label
                >
                <label class="flex items-center gap-2"
                  ><input
                    type="checkbox"
                    class="size-4 accent-primary"
                    [ngModel]="!!c.soloPrimerApellido"
                    (ngModelChange)="cambiar({ soloPrimerApellido: $event })"
                  />Solo el primer apellido</label
                >
                <p class="text-xs text-muted-foreground">
                  Cada persona también puede elegir el nombre de su firma desde su dashboard.
                </p>
              }
              <label class="flex items-center gap-2">
                <input
                  type="checkbox"
                  class="size-4 accent-primary"
                  [ngModel]="!!c.fondo"
                  (ngModelChange)="cambiar({ fondo: $event ? '#FBD9DC' : null })"
                />Resaltado
                @if (c.fondo) {
                  <input
                    type="color"
                    class="ml-auto h-7 w-12 cursor-pointer rounded border"
                    aria-label="Color del resaltado"
                    [ngModel]="c.fondo"
                    (ngModelChange)="cambiar({ fondo: $event })"
                  />
                }
              </label>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <label hlmLabel for="f-ancho">Ancho máximo</label>
                <input
                  hlmInput
                  id="f-ancho"
                  type="number"
                  min="0"
                  class="w-full"
                  placeholder="Sin límite"
                  [ngModel]="c.anchoMaximo ?? null"
                  (ngModelChange)="cambiar({ anchoMaximo: +$event || null })"
                />
              </div>
              @if (c.tipo === 'direccion' || c.tipo === 'texto') {
                <div class="space-y-1">
                  <label hlmLabel for="f-interlineado">Interlineado</label>
                  <input
                    hlmInput
                    id="f-interlineado"
                    type="number"
                    min="0.8"
                    max="3"
                    step="0.05"
                    class="w-full"
                    [ngModel]="c.interlineado ?? 1.25"
                    (ngModelChange)="cambiar({ interlineado: +$event || null })"
                  />
                </div>
              }
            </div>
            <div class="space-y-1">
              <label hlmLabel for="f-icono">Ícono</label>
              <div class="flex gap-2">
                <select
                  id="f-icono"
                  class="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
                  [ngModel]="c.icono ?? null"
                  (ngModelChange)="cambiar({ icono: $event })"
                >
                  <option [ngValue]="null">Sin ícono</option>
                  @for (i of iconos; track i.id) {
                    <option [ngValue]="i.id">{{ i.nombre }}</option>
                  }
                </select>
                @if (c.icono) {
                  <input
                    type="color"
                    class="h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-background"
                    aria-label="Color del ícono"
                    [ngModel]="c.iconoColor ?? c.color"
                    (ngModelChange)="cambiar({ iconoColor: $event })"
                  />
                }
              </div>
              <p class="text-xs text-muted-foreground">
                Va a la izquierda del texto. Si ya está dibujado en el fondo, déjalo sin ícono.
              </p>
            </div>
            <p class="text-xs text-muted-foreground">
              Ancho máximo: si un nombre o cargo es muy largo, la letra se achica para no pasar de
              ahí.
            </p>
          } @else {
            <p class="text-sm text-muted-foreground">
              Elige un dato sobre la firma para cambiar su letra, tamaño y color.
            </p>
          }
        </aside>
      </div>
    </div>
  `,
  host: { '(document:keydown)': 'teclado($event)' },
})
export class EditorPlantillaFirma implements OnInit {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  /** De la ruta: /operaciones/firmas-correo/:empresaId */
  readonly empresaId = input.required<string>();

  protected readonly tipos = TIPOS_CAMPO;
  protected readonly iconos = ICONOS_FIRMA;
  /** El ancho con que se ve la firma en el correo (el de Illustrator); null, el del fondo */
  readonly anchoFinal = signal<number | null>(null);
  /** Dirección, teléfono y web por sede */
  readonly ubicaciones = signal<UbicacionFirma[]>([]);
  /** Las líneas guía mientras se arrastra (en píxeles del fondo); null sin guía */
  readonly guias = signal<{ x: number | null; y: number | null }>({ x: null, y: null });
  /** Hasta dónde llegan los textos (px del fondo); null sin límite */
  readonly limiteTexto = signal<number | null>(null);
  readonly plantilla = signal<PlantillaFirma | null>(null);
  readonly campos = signal<CampoFirma[]>([]);
  readonly fondo = signal<HTMLImageElement | null>(null);
  readonly persona = signal<PersonaEncontrada | null>(null);
  readonly datos = signal<DatosFirma | null>(null);
  readonly cajas = signal<CajaCampo[]>([]);
  readonly elegido = signal<string | null>(null);
  readonly cambios = signal(false);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly subiendo = signal(false);
  /** Las fuentes se registran en el navegador: al terminar se vuelve a dibujar */
  private readonly fuentesListas = signal(0);

  readonly ancho = computed(() => this.fondo()?.naturalWidth ?? 1);
  readonly alto = computed(() => this.fondo()?.naturalHeight ?? 1);
  readonly campoElegido = computed(
    () => this.campos().find((c) => c.id === this.elegido()) ?? null,
  );

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly lienzo = viewChild<ElementRef<HTMLDivElement>>('lienzo');
  private arrastre: { id: string; dx: number; dy: number } | null = null;

  constructor() {
    // Se vuelve a dibujar con cada cambio: campos, persona, fondo o fuentes nuevas
    effect(() => {
      const canvas = this.canvas()?.nativeElement;
      const fondo = this.fondo();
      const campos = this.campos();
      const datos = this.datos();
      this.fuentesListas();
      if (canvas && fondo) {
        this.cajas.set(
          dibujarFirma(canvas, fondo, campos, datos, this.ubicaciones(), this.limiteTexto()),
        );
      }
    });
    // Los íconos se cargan aparte (cada uno en su color): al tenerlos se vuelve a dibujar
    effect(() => {
      const campos = this.campos();
      void precargarIconos(campos).then(() => this.fuentesListas.update((n) => n + 1));
    });
    effect(() => {
      const persona = this.persona();
      void this.cargarDatos(persona?.id ?? null);
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      await this.aplicar(
        await this.api.get<PlantillaFirma>(`${API}/plantillas/${this.empresaId()}`),
      );
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }

  nombreDelTipo(tipo: TipoCampo): string {
    return TIPOS_CAMPO.find((t) => t.tipo === tipo)?.nombre ?? tipo;
  }

  familia(fuenteId: number): string {
    return `"firma-fuente-${fuenteId}", Arial, sans-serif`;
  }

  redondear(valor: number): number {
    return Math.round(valor);
  }

  /** La altura libre debajo de todos los datos (con un respiro); arriba si ya no entra */
  private debajoDelUltimo(tamano: number): number {
    const fondo = Math.max(0, ...this.cajas().map((c) => c.y + c.alto));
    const y = this.cajas().length ? fondo + tamano * 0.6 : this.alto() * 0.1;
    return Math.round(y + tamano * 2 > this.alto() ? this.alto() * 0.05 : y);
  }

  agregar(tipo: TipoCampo): void {
    const id = crypto.randomUUID();
    const tamano = Math.max(12, Math.round(this.alto() / 18));
    const campo: CampoFirma = {
      id,
      tipo,
      texto: tipo === 'texto' ? '+51 000 0000' : null,
      x: Math.round(this.ancho() * 0.05),
      // Debajo del último dato (no encima de otro); si ya no hay espacio, arriba a la izquierda para moverlo
      y: this.debajoDelUltimo(tamano),
      tamano: tipo === 'nombre' || tipo === 'icono' ? tamano * 2 : tamano,
      color: tipo === 'nombre' ? '#13304F' : tipo === 'icono' ? '#999999' : '#333333',
      negrita: tipo === 'nombre',
      formato: tipo === 'nombre' || tipo === 'cargo' ? 'titulo' : 'tal-cual',
      fuenteId: this.plantilla()?.fuentes[0]?.id ?? null,
      // Cada dato empieza con su ícono (se cambia o se quita en Ícono); el ícono suelto, con el de LinkedIn
      icono: ICONO_INICIAL[tipo] ?? null,
    };
    this.campos.update((campos) => [...campos, campo]);
    this.elegido.set(id);
    this.cambios.set(true);
  }

  /** Otro tipo de dato en el mismo lugar y con el mismo estilo; un ícono suelto necesita su ícono */
  cambiarTipo(tipo: TipoCampo): void {
    const campo = this.campoElegido();
    this.cambiar({
      tipo,
      texto: tipo === 'texto' ? (campo?.texto ?? '') || 'Texto' : campo?.texto,
      icono: tipo === 'icono' ? (campo?.icono ?? 'linkedin') : campo?.icono,
    });
  }

  quitar(id: string): void {
    this.campos.update((campos) => campos.filter((c) => c.id !== id));
    this.elegido.set(null);
    this.cambios.set(true);
  }

  cambiar(cambio: Partial<CampoFirma>): void {
    const id = this.elegido();
    this.campos.update((campos) => campos.map((c) => (c.id === id ? { ...c, ...cambio } : c)));
    this.cambios.set(true);
  }

  // ── Arrastrar los datos sobre la firma ──

  /** Píxeles de pantalla → píxeles del fondo */
  private escala(): number {
    const lienzo = this.lienzo()?.nativeElement;
    return lienzo ? this.ancho() / lienzo.getBoundingClientRect().width : 1;
  }

  tomar(evento: PointerEvent, id: string): void {
    evento.preventDefault();
    this.elegido.set(id);
    const campo = this.campos().find((c) => c.id === id)!;
    const caja = this.lienzo()!.nativeElement.getBoundingClientRect();
    const escala = this.escala();
    this.arrastre = {
      id,
      dx: (evento.clientX - caja.left) * escala - campo.x,
      dy: (evento.clientY - caja.top) * escala - campo.y,
    };
  }

  /** El límite de los textos: se pone a dos tercios del fondo y luego se arrastra a su lugar */
  alternarLimite(activo: boolean): void {
    this.limiteTexto.set(activo ? Math.round(this.ancho() * 0.66) : null);
    this.cambios.set(true);
  }

  tomarLimite(evento: PointerEvent): void {
    evento.preventDefault();
    evento.stopPropagation();
    this.arrastre = { id: LIMITE, dx: 0, dy: 0 };
  }

  mover(evento: PointerEvent): void {
    if (!this.arrastre) {
      return;
    }
    const caja = this.lienzo()!.nativeElement.getBoundingClientRect();
    const escala = this.escala();
    if (this.arrastre.id === LIMITE) {
      this.limiteTexto.set(
        Math.round(Math.max(0, Math.min(this.ancho(), (evento.clientX - caja.left) * escala))),
      );
      this.cambios.set(true);
      return;
    }
    const x = Math.max(
      0,
      Math.min(this.ancho() - 4, (evento.clientX - caja.left) * escala - this.arrastre.dx),
    );
    const y = Math.max(
      0,
      Math.min(this.alto() - 4, (evento.clientY - caja.top) * escala - this.arrastre.dy),
    );
    const id = this.arrastre.id;
    const alineado = this.alinear(id, x, y, 8 * escala);
    // Encima de otro dato no se suelta: se queda en el último lugar libre
    const campo = this.campos().find((c) => c.id === id);
    if (
      this.chocaConOtro(id, alineado.x, alineado.y) &&
      campo &&
      !this.chocaConOtro(id, campo.x, campo.y)
    ) {
      return;
    }
    this.guias.set({ x: alineado.guiaX, y: alineado.guiaY });
    this.campos.update((campos) =>
      campos.map((c) =>
        c.id === id ? { ...c, x: Math.round(alineado.x), y: Math.round(alineado.y) } : c,
      ),
    );
    this.cambios.set(true);
  }

  soltar(): void {
    this.arrastre = null;
    this.guias.set({ x: null, y: null });
  }

  /**
   * Si el dato queda cerca de otro, se pega: a su borde izquierdo o derecho, a su altura o a su centro. Devuelve dónde
   * queda y la línea guía que se muestra.
   */
  private alinear(
    id: string,
    x: number,
    y: number,
    umbral: number,
  ): { x: number; y: number; guiaX: number | null; guiaY: number | null } {
    const alto = this.cajas().find((c) => c.id === id)?.alto ?? 0;
    let guiaX: number | null = null;
    let guiaY: number | null = null;
    let xAlineada = x;
    let yAlineada = y;
    let distanciaX = umbral;
    let distanciaY = umbral;
    for (const otra of this.cajas()) {
      if (otra.id === id) {
        continue;
      }
      for (const borde of [otra.x, otra.x + otra.ancho]) {
        if (Math.abs(x - borde) < distanciaX) {
          distanciaX = Math.abs(x - borde);
          xAlineada = borde;
          guiaX = borde;
        }
      }
      // Misma altura (arriba) o mismo centro (texto de otro tamaño en la misma fila)
      const opciones = [
        { y: otra.y, guia: otra.y },
        { y: otra.y + otra.alto / 2 - alto / 2, guia: otra.y + otra.alto / 2 },
      ];
      for (const opcion of opciones) {
        if (Math.abs(y - opcion.y) < distanciaY) {
          distanciaY = Math.abs(y - opcion.y);
          yAlineada = opcion.y;
          guiaY = opcion.guia;
        }
      }
    }

    return { x: xAlineada, y: yAlineada, guiaX, guiaY };
  }

  // ── Dirección, teléfono y web por sede ──

  agregarUbicacion(): void {
    this.ubicaciones.update((lista) => [
      ...lista,
      { id: crypto.randomUUID(), direccion: '', telefono: '', web: '', sedeIds: [] },
    ]);
    this.cambios.set(true);
  }

  cambiarUbicacion(id: string, cambio: Partial<UbicacionFirma>): void {
    this.ubicaciones.update((lista) => lista.map((u) => (u.id === id ? { ...u, ...cambio } : u)));
    this.cambios.set(true);
  }

  quitarUbicacion(id: string): void {
    this.ubicaciones.update((lista) => lista.filter((u) => u.id !== id));
    this.cambios.set(true);
  }

  alternarSede(id: string, sedeId: number): void {
    this.ubicaciones.update((lista) =>
      lista.map((u) =>
        u.id !== id
          ? u
          : {
              ...u,
              sedeIds: u.sedeIds.includes(sedeId)
                ? u.sedeIds.filter((s) => s !== sedeId)
                : [...u.sedeIds, sedeId],
            },
      ),
    );
    this.cambios.set(true);
  }

  /** La sede ya la usa otra dirección (cada sede en una sola) */
  sedeEnOtra(sedeId: number, id: string): boolean {
    return this.ubicaciones().some((u) => u.id !== id && u.sedeIds.includes(sedeId));
  }

  /** Las flechas mueven el dato elegido de a 1 px (con Shift, de a 10) */
  teclado(evento: KeyboardEvent): void {
    const pasos: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const paso = pasos[evento.key];
    const campo = this.campoElegido();
    const enCampoDeTexto =
      evento.target instanceof HTMLElement && evento.target.closest('input, textarea, select');
    if (!paso || !campo || enCampoDeTexto) {
      return;
    }
    evento.preventDefault();
    const salto = evento.shiftKey ? 10 : 1;
    const x = Math.max(0, campo.x + paso[0] * salto);
    const y = Math.max(0, campo.y + paso[1] * salto);
    // Con las flechas tampoco se monta sobre otro dato
    // (si ya estaba encima de otro, sí se deja mover para sacarlo)
    if (!this.chocaConOtro(campo.id, x, y) || this.chocaConOtro(campo.id, campo.x, campo.y)) {
      this.cambiar({ x, y });
    }
  }

  /**
   * ¿El dato, puesto en (x, y), queda encima de otro? Se mide con su caja dibujada (su ancho y alto reales); tocarse
   * borde con borde no cuenta.
   */
  private chocaConOtro(id: string, x: number, y: number): boolean {
    const propia = this.cajas().find((c) => c.id === id);
    if (!propia) {
      return false;
    }
    const margen = 2;
    return this.cajas().some(
      (otra) =>
        otra.id !== id &&
        x + margen < otra.x + otra.ancho &&
        x + propia.ancho - margen > otra.x &&
        y + margen < otra.y + otra.alto &&
        y + propia.alto - margen > otra.y,
    );
  }

  // ── Guardar, fondo y fuentes ──

  async guardar(): Promise<void> {
    this.guardando.set(true);
    try {
      await this.aplicar(
        await this.api.put<PlantillaFirma>(`${API}/plantillas/${this.empresaId()}`, {
          campos: this.campos(),
          anchoFinal: this.anchoFinal(),
          limiteTexto: this.limiteTexto(),
          // Las direcciones vacías no se guardan
          ubicaciones: this.ubicaciones().filter(
            (u) => (u.direccion ?? '').trim() || (u.telefono ?? '').trim() || (u.web ?? '').trim(),
          ),
        }),
      );
      avisos.exito(
        'Plantilla guardada: cada persona de la empresa ya ve su firma en su dashboard.',
      );
    } catch (error) {
      avisos.error(this.errorDe(error, 'campos'));
    } finally {
      this.guardando.set(false);
    }
  }

  async subirFondo(evento: Event): Promise<void> {
    await this.subir(evento, 'fondo', `${API}/plantillas/${this.empresaId()}/fondo`);
  }

  async subirFuente(evento: Event): Promise<void> {
    await this.subir(evento, 'fuente', `${API}/plantillas/${this.empresaId()}/fuentes`);
  }

  async quitarFuente(fuenteId: number): Promise<void> {
    try {
      await this.aplicar(
        await this.api.delete<PlantillaFirma>(
          `${API}/plantillas/${this.empresaId()}/fuentes/${fuenteId}`,
        ),
        true,
      );
    } catch (error) {
      avisos.error(error);
    }
  }

  async descargar(): Promise<void> {
    const canvas = this.canvas()?.nativeElement;
    if (canvas) {
      await descargarPng(canvas, nombreDelArchivo(this.datos()), this.anchoFinal());
    }
  }

  private async subir(evento: Event, campo: 'fondo' | 'fuente', ruta: string): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo) {
      return;
    }
    const envio = new FormData();
    envio.append(campo, archivo);
    this.subiendo.set(true);
    try {
      // Subir no pisa los campos que aún no se guardan
      await this.aplicar(await this.api.post<PlantillaFirma>(ruta, envio), true);
      avisos.exito(
        campo === 'fondo' ? 'Fondo actualizado.' : 'Fuente agregada: elígela en cada dato.',
      );
    } catch (error) {
      avisos.error(this.errorDe(error, campo));
    } finally {
      this.subiendo.set(false);
    }
  }

  /** Toma la plantilla del servidor y trae su fondo y sus fuentes; conservarCampos: no pisa lo que se está acomodando */
  private async aplicar(plantilla: PlantillaFirma, conservarCampos = false): Promise<void> {
    this.plantilla.set(plantilla);
    if (!conservarCampos || !this.cambios()) {
      this.campos.set(plantilla.campos);
      this.anchoFinal.set(plantilla.anchoFinal);
      this.ubicaciones.set(plantilla.ubicaciones ?? []);
      this.limiteTexto.set(plantilla.limiteTexto ?? null);
      this.cambios.set(false);
    } else {
      // Los campos que usaban una fuente que ya no está pasan a Arial
      const fuentes = new Set(plantilla.fuentes.map((f) => f.id));
      this.campos.update((campos) =>
        campos.map((c) => (c.fuenteId && !fuentes.has(c.fuenteId) ? { ...c, fuenteId: null } : c)),
      );
    }
    this.fondo.set(await cargarRecursos(this.http, this.apiUrl, plantilla));
    this.fuentesListas.update((n) => n + 1);
  }

  private async cargarDatos(personaId: number | null): Promise<void> {
    try {
      this.datos.set(
        personaId ? await this.api.get<DatosFirma>(`${API}/datos/${personaId}`) : null,
      );
    } catch (error) {
      avisos.error(error);
    }
  }

  /** El motivo exacto (formato, tamaño) viene en el campo del archivo */
  private errorDe(error: unknown, campo: string): ErrorApi {
    const api = ErrorApi.desde(error);
    return api.errores[campo] ? new ErrorApi(api.estado, api.errores[campo]) : api;
  }
}
