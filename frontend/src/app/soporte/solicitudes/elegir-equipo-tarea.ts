import {
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ETIQUETAS_CHECKLIST, ClaveChecklist, clavesDe } from '../../actas/actas.modelo';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import {
  Checklist,
  CONDICIONES_EQUIPO,
  EquipoAsignable,
  PrecioDelModelo,
  esPrecioDelModelo,
  precioAlElegirEquipo,
} from '../../inventario/asignaciones/asignaciones.modelo';
import { ElegirLineas } from '../../inventario/lineas/elegir-lineas';
import { LineaElegida } from '../../inventario/lineas/lineas.modelo';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_SOLICITUDES, DetalleSolicitud, TareaSolicitud } from './solicitudes.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

interface AsignacionActiva {
  id: number;
  equipoEtiqueta: string;
  equipoNombre: string;
  fechaAsignacion: string;
}

/**
 * Elegir (o cambiar) el equipo de una tarea de la solicitud ("Entregar Laptop") sin salir de ella: solo se ofrecen
 * equipos del tipo pedido. Al guardar se asigna a la persona con su acta de entrega y la tarea queda hecha.
 */
@Component({
  selector: 'nx-elegir-equipo-tarea',
  imports: [
    SelectorBuscable,
    FormsModule,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    BuscarPersona,
    ElegirLineas,
  ],
  template: `
    <hlm-dialog [state]="tarea() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[94vh] w-[calc(100vw-1.5rem)] overflow-y-auto sm:max-w-[min(80rem,calc(100vw-4rem))]"
      >
        @if (tarea(); as t) {
          <form class="space-y-4" (ngSubmit)="guardar()">
            <hlm-dialog-header>
              <h3 hlmDialogTitle>
                {{ t.asignacionId ? 'Cambiar equipo' : 'Elegir equipo' }} · {{ t.titulo }}
              </h3>
              <p hlmDialogDescription>
                @if (t.tipoEquipo) {
                  Solo aparecen equipos de tipo
                  <span class="font-medium text-foreground">{{ t.tipoEquipo }}</span> que se pueden
                  asignar.
                } @else {
                  Aparecen todos los equipos que se pueden asignar.
                }
                Al guardar se crea el acta de entrega y la tarea queda hecha.
              </p>
            </hlm-dialog-header>

            @if (t.asignacionId) {
              <div
                class="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
              >
                Ahora tiene <span class="font-mono font-semibold">{{ t.equipo }}</span>
                @if (t.actaCodigo) {
                  (acta {{ t.actaCodigo }})
                }
                . Al cambiarlo, esa entrega se deshace: su acta se elimina y el equipo vuelve a
                estar disponible.
              </div>
            }

            <!-- A lo ancho: a la izquierda quién recibe y el equipo, a la derecha la entrega, la línea y el checklist (todo a la vista, sin bajar) -->
            <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
            <div class="space-y-4">
            <!-- Persona -->
            <div class="space-y-1.5">
              <span hlmLabel>Recibe</span>
              <nx-buscar-persona [(elegida)]="persona" idEntrada="persona-tarea" />
              @if (error('personaId')) {
                <p class="text-sm text-destructive">{{ error('personaId') }}</p>
              }
            </div>

            <!-- Equipo -->
            <div class="space-y-1.5">
              <label hlmLabel for="buscar-equipo-tarea">Equipo</label>
              <input
                hlmInput
                id="buscar-equipo-tarea"
                name="filtro"
                class="w-full"
                autocomplete="off"
                [placeholder]="
                  'Buscar ' + (t.tipoEquipo ?? 'equipo').toLowerCase() + ' por etiqueta o modelo...'
                "
                [ngModel]="filtro()"
                (ngModelChange)="filtro.set($event)"
              />
              <div
                class="max-h-56 overflow-y-auto rounded-md border lg:max-h-[50vh]"
                role="listbox"
                aria-label="Equipos disponibles"
              >
                @if (cargando()) {
                  <p class="px-3 py-6 text-center text-sm text-muted-foreground">
                    Cargando equipos...
                  </p>
                } @else {
                  @for (e of filtrados(); track e.id) {
                    <button
                      type="button"
                      role="option"
                      [attr.aria-selected]="equipoId() === e.id"
                      class="flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0"
                      [class]="equipoId() === e.id ? 'bg-primary/10 font-medium' : 'hover:bg-muted'"
                      (click)="elegir(e)"
                    >
                      <span class="font-mono font-semibold">{{ e.etiqueta }}</span>
                      <span class="min-w-0 truncate text-muted-foreground"
                        >· {{ e.descripcion ?? 'Sin descripción' }}</span
                      >
                      @if (e.nuevo) {
                        <span
                          class="ml-auto shrink-0 rounded bg-emerald-100 px-1.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                          >Nuevo</span
                        >
                      }
                    </button>
                  } @empty {
                    <p class="px-3 py-6 text-center text-sm text-muted-foreground">
                      {{
                        filtro()
                          ? 'Ningún equipo coincide con la búsqueda.'
                          : 'No hay ' +
                            (t.tipoEquipo ?? 'equipos').toLowerCase() +
                            ' disponibles para asignar.'
                      }}
                    </p>
                  }
                }
              </div>
              @if (error('equipoId')) {
                <p class="text-sm text-destructive">{{ error('equipoId') }}</p>
              }
            </div>
            </div>

            <div class="space-y-4">
            @if (elegido(); as e) {
              <!-- Datos de la entrega -->
              <div class="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
                <div class="space-y-1.5">
                  <span class="text-sm font-medium">Condición</span>
                  <div class="grid grid-cols-2 gap-2">
                    @for (c of clavesCondicion; track c) {
                      <button
                        type="button"
                        class="h-9 rounded-md border text-sm font-medium transition-colors"
                        [class]="
                          condicion() === c
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'bg-background hover:bg-muted'
                        "
                        (click)="condicion.set(c)"
                      >
                        {{ condiciones[c] }}
                      </button>
                    }
                  </div>
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="precio-tarea">Precio de reposición</label>
                  <div class="flex gap-2">
                    <select
                      name="moneda"
                      class="h-9 rounded-md border bg-background px-2 text-sm"
                      [(ngModel)]="monedaReposicion"
                    >
                      <option value="PEN">S/</option>
                      <option value="USD">US$</option>
                    </select>
                    <input
                      hlmInput
                      id="precio-tarea"
                      name="precio"
                      type="number"
                      min="0"
                      step="0.01"
                      class="w-full"
                      [(ngModel)]="precioReposicion"
                    />
                  </div>
                  @if (error('precioReposicion')) {
                    <p class="text-sm text-destructive">{{ error('precioReposicion') }}</p>
                  }
                  @if (precioPorRevisar()) {
                    <p class="text-xs text-amber-700 dark:text-amber-400">
                      Es el precio del modelo y tiene más de un año: confírmalo o corrígelo para esta
                      entrega.
                    </p>
                  }
                </div>
                @if (esComputo()) {
                  <div class="space-y-1.5">
                    <label hlmLabel for="pc-tarea">Nombre del PC</label>
                    <input
                      hlmInput
                      id="pc-tarea"
                      name="nombrePc"
                      class="w-full"
                      [(ngModel)]="nombrePc"
                    />
                  </div>
                  <div class="space-y-1.5">
                    <label hlmLabel for="usuario-pc-tarea">Usuario del PC</label>
                    <input
                      hlmInput
                      id="usuario-pc-tarea"
                      name="nombreUsuarioPc"
                      class="w-full"
                      [(ngModel)]="nombreUsuarioPc"
                    />
                  </div>
                }
                <div class="space-y-1.5 sm:col-span-2">
                  <label hlmLabel for="accesorios-tarea"
                    >Accesorios entregados (salen en el acta)</label
                  >
                  <input
                    hlmInput
                    id="accesorios-tarea"
                    name="accesorios"
                    class="w-full"
                    maxlength="500"
                    [(ngModel)]="accesorios"
                    [placeholder]="
                      esComputo()
                        ? 'Cargador, mouse, mochila...'
                        : 'Cargador, cable USB, funda, mica...'
                    "
                  />
                </div>
                <div class="space-y-1.5 sm:col-span-2">
                  <label hlmLabel for="observaciones-tarea">Observaciones (salen en el acta)</label>
                  <textarea
                    hlmTextarea
                    id="observaciones-tarea"
                    name="observaciones"
                    rows="2"
                    maxlength="1000"
                    class="w-full"
                    [(ngModel)]="observaciones"
                  ></textarea>
                  @if (error('observaciones')) {
                    <p class="text-sm text-destructive">{{ error('observaciones') }}</p>
                  }
                </div>
              </div>

              @if (e.admiteLinea) {
                <div class="space-y-1.5 rounded-lg border p-3">
                  <span class="text-sm font-medium">Línea móvil</span>
                  <nx-elegir-lineas
                    [equipoId]="e.id"
                    [personaId]="persona()?.id ?? null"
                    [(elegidas)]="lineas"
                  />
                  @if (error('lineas') || error('motivoForzar')) {
                    <p class="text-sm text-destructive">
                      {{ error('lineas') ?? error('motivoForzar') }}
                    </p>
                  }
                </div>
              }

              @if (items().length) {
                <div class="space-y-2 rounded-lg border p-3">
                  <div class="flex items-center gap-2">
                    <span class="text-sm font-medium">Checklist de configuración</span>
                    <button
                      type="button"
                      class="ml-auto text-xs font-medium text-primary hover:underline"
                      (click)="marcarTodos()"
                    >
                      {{ todosMarcados() ? 'Desmarcar todo' : 'Marcar todo' }}
                    </button>
                  </div>
                  <div class="grid gap-1.5 sm:grid-cols-2">
                    @for (item of items(); track item.clave) {
                      <label
                        class="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm hover:bg-muted"
                      >
                        <input
                          type="checkbox"
                          class="accent-primary"
                          [checked]="checklist()[item.clave]"
                          (change)="marcar(item.clave, $any($event.target).checked)"
                        />
                        {{ item.nombre }}
                      </label>
                    }
                  </div>
                </div>
              }
              <p class="text-xs text-muted-foreground">
                Las fotos de la entrega se agregan después desde el acta, mientras no se firme.
              </p>
            } @else {
              <p class="hidden rounded-lg border border-dashed px-3 py-10 text-center text-sm text-muted-foreground lg:block">
                Elige un equipo para completar los datos de la entrega.
              </p>
            }
            </div>
            </div>

            @if (errorSuelto(); as mensaje) {
              <p class="text-sm text-destructive">{{ mensaje }}</p>
            }

            @if (activa(); as a) {
              <div
                class="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
              >
                <p>
                  {{ persona()?.nombre }} ya tiene {{ a.equipoNombre }} ({{ a.equipoEtiqueta }})
                  desde el {{ a.fechaAsignacion }}. ¿Esta tarea se atiende con ese equipo, o le entregas también {{ elegido()?.etiqueta }}?
                </p>
                <div class="flex flex-wrap justify-end gap-2">
                  <button
                    hlmBtn
                    type="button"
                    size="sm"
                    variant="outline"
                    (click)="activa.set(null)"
                  >
                    Cancelar
                  </button>
                  <button
                    hlmBtn
                    type="button"
                    size="sm"
                    variant="outline"
                    [disabled]="guardando()"
                    (click)="usarLaQueTiene(a)"
                  >
                    Usar {{ a.equipoEtiqueta }}
                  </button>
                  <button
                    hlmBtn
                    type="button"
                    size="sm"
                    [disabled]="guardando()"
                    (click)="guardar(true)"
                  >
                    Entregar también {{ elegido()?.etiqueta }}
                  </button>
                </div>
              </div>
            }

            <hlm-dialog-footer>
              <button
                hlmBtn
                type="button"
                variant="outline"
                [disabled]="guardando()"
                (click)="cerrar()"
              >
                Cancelar
              </button>
              <button
                hlmBtn
                type="submit"
                [disabled]="guardando() || !equipoId() || !persona() || !!activa()"
              >
                {{
                  guardando()
                    ? 'Guardando...'
                    : t.asignacionId
                      ? 'Cambiar equipo'
                      : 'Asignar equipo'
                }}
              </button>
            </hlm-dialog-footer>
          </form>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ElegirEquipoTarea {
  /** La tarea abierta (null = cerrado) */
  readonly tarea = model<TareaSolicitud | null>(null);
  readonly solicitud = input.required<DetalleSolicitud>();
  /** El detalle actualizado, ya con la tarea hecha */
  readonly guardada = output<DetalleSolicitud>();

  private readonly http = inject(ApiService);

  protected readonly condiciones = CONDICIONES_EQUIPO;
  protected readonly clavesCondicion = ['NUEVO', 'USADO'] as const;

  readonly equipos = signal<EquipoAsignable[]>([]);
  readonly cargando = signal(false);
  readonly filtro = signal('');
  readonly equipoId = signal<number | null>(null);
  readonly persona = signal<PersonaEncontrada | null>(null);
  readonly lineas = signal<LineaElegida[]>([]);
  readonly condicion = signal<'NUEVO' | 'USADO'>('USADO');
  readonly checklist = signal<Checklist>({});
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly activa = signal<AsignacionActiva | null>(null);
  nombrePc = '';
  nombreUsuarioPc = '';
  precioReposicion: number | null = null;
  monedaReposicion = 'PEN';
  /** El precio que se propuso desde el modelo del equipo elegido */
  readonly precioPropuesto = signal<PrecioDelModelo | null>(null);
  accesorios = '';
  observaciones = '';

  /** Solo los del tipo pedido (en "Laptop", laptops) */
  private readonly delTipo = computed(() => {
    const tipo = this.tarea()?.tipoActivoId ?? null;
    return this.equipos().filter((e) => tipo === null || e.tipoActivoId === tipo);
  });
  readonly filtrados = computed(() => {
    const texto = this.filtro().trim().toLowerCase();
    return this.delTipo()
      .filter((e) => !texto || `${e.etiqueta} ${e.descripcion ?? ''}`.toLowerCase().includes(texto))
      .slice(0, 50);
  });
  readonly elegido = computed(() => this.equipos().find((e) => e.id === this.equipoId()) ?? null);
  readonly esComputo = computed(() => (this.elegido()?.categoria ?? 'COMPUTO') === 'COMPUTO');
  readonly items = computed(() =>
    clavesDe(this.elegido()?.checklistSugerido).map((clave) => ({
      clave,
      nombre: ETIQUETAS_CHECKLIST[clave],
    })),
  );
  readonly todosMarcados = computed(() =>
    this.items().every((item) => this.checklist()[item.clave]),
  );

  constructor() {
    // Cada vez que se abre: todo limpio, los equipos al día y la persona de la solicitud ya puesta
    effect(() => {
      const tarea = this.tarea();
      if (tarea) {
        untracked(() => this.preparar());
      }
    });
  }

  private async preparar(): Promise<void> {
    this.filtro.set('');
    this.equipoId.set(null);
    this.lineas.set([]);
    this.checklist.set({});
    this.errores.set({});
    this.activa.set(null);
    this.nombrePc = '';
    this.nombreUsuarioPc = '';
    this.precioReposicion = null;
    this.monedaReposicion = 'PEN';
    this.precioPropuesto.set(null);
    this.accesorios = '';
    this.observaciones = '';
    this.cargando.set(true);
    const s = this.solicitud();
    try {
      const [equipos, personas] = await Promise.all([
        this.http.get<EquipoAsignable[]>('/api/inventario/asignaciones/equipos-asignables'),
        s.personaId !== null && this.persona()?.id !== s.personaId
          ? this.http.get<PersonaEncontrada[]>('/api/organizacion/personas/buscar', {
              texto: s.documento || s.personaNombre,
            })
          : Promise.resolve(null),
      ]);
      this.equipos.set(equipos);
      if (personas) {
        this.persona.set(personas.find((p) => p.id === s.personaId) ?? null);
      }
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }

  elegir(equipo: EquipoAsignable): void {
    this.equipoId.set(equipo.id);
    this.checklist.set({ ...equipo.checklistSugerido });
    this.nombrePc = equipo.nombrePc ?? '';
    this.nombreUsuarioPc = equipo.nombreUsuarioPc ?? '';
    this.condicion.set(equipo.nuevo ? 'NUEVO' : 'USADO');
    this.lineas.set([]);
    this.activa.set(null);
    const precio = precioAlElegirEquipo(
      { precio: this.precioReposicion, moneda: this.monedaReposicion },
      this.precioPropuesto(),
      equipo.precioModelo,
    );
    this.precioPropuesto.set(equipo.precioModelo);
    this.precioReposicion = precio.precio;
    this.monedaReposicion = precio.moneda;
  }

  /** El precio del modelo tiene más de un año y es el que va: se pide confirmarlo */
  precioPorRevisar(): boolean {
    const propuesto = this.precioPropuesto();
    return (
      propuesto !== null &&
      propuesto.porRevisar &&
      esPrecioDelModelo({ precio: this.precioReposicion, moneda: this.monedaReposicion }, propuesto)
    );
  }

  marcar(clave: ClaveChecklist, valor: boolean): void {
    this.checklist.update((c) => ({ ...c, [clave]: valor }));
  }

  marcarTodos(): void {
    const valor = !this.todosMarcados();
    this.checklist.set(Object.fromEntries(this.items().map((item) => [item.clave, valor])));
  }

  /** Los campos que el formulario muestra junto a su control */
  private static readonly CAMPOS = ['personaId', 'equipoId', 'precioReposicion', 'observaciones', 'lineas', 'motivoForzar', 'tieneAsignacionActiva'];

  /** Cualquier otro error del servidor (general, de la solicitud, del checklist...): nunca queda sin mostrarse */
  errorSuelto(): string | undefined {
    const errores = this.errores();
    const clave = Object.keys(errores).find((c) => !ElegirEquipoTarea.CAMPOS.includes(c));
    return clave ? errores[clave] : undefined;
  }

  /** La tarea se atiende con el equipo que la persona ya tiene (queda vinculado a la solicitud) */
  async usarLaQueTiene(activa: AsignacionActiva): Promise<void> {
    const tarea = this.tarea();
    if (!tarea) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const detalle = await this.http.post<DetalleSolicitud>(
        `${API_SOLICITUDES}/${this.solicitud().id}/tareas/${tarea.id}/asignaciones/${activa.id}`,
        {},
      );
      avisos.exito(`Tarea hecha con ${activa.equipoEtiqueta}, que ya tenía asignado.`);
      this.guardando.set(false);
      this.tarea.set(null);
      this.guardada.emit(detalle);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      this.activa.set(null);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.tarea.set(null);
    }
  }

  async guardar(confirmarDoble = false): Promise<void> {
    const tarea = this.tarea();
    const equipo = this.elegido();
    if (!tarea || !equipo) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const detalle = await this.http.post<DetalleSolicitud>(
        `${API_SOLICITUDES}/${this.solicitud().id}/tareas/${tarea.id}/equipo`,
        {
          equipoId: equipo.id,
          personaId: this.persona()?.id ?? null,
          nombrePc: this.esComputo() ? this.nombrePc : null,
          nombreUsuarioPc: this.esComputo() ? this.nombreUsuarioPc : null,
          precioReposicion: this.precioReposicion,
          monedaReposicion: this.monedaReposicion,
          condicionEquipo: this.condicion(),
          accesorios: this.accesorios,
          observaciones: this.observaciones,
          checklist: this.items().length ? this.checklist() : null,
          lineas: equipo.admiteLinea
            ? this.lineas().map((l) => ({
                lineaId: l.opcion.id,
                forzar: l.forzar,
                motivoForzar: l.motivoForzar || null,
              }))
            : null,
          confirmarDobleAsignacion: confirmarDoble,
        },
      );
      avisos.exito(
        tarea.asignacionId
          ? `Equipo cambiado: ahora es ${equipo.etiqueta}. Su acta queda pendiente de firma.`
          : `${equipo.etiqueta} asignado y tarea hecha. Su acta queda pendiente de firma.`,
      );
      this.guardando.set(false);
      this.tarea.set(null);
      this.guardada.emit(detalle);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.errores['tieneAsignacionActiva']) {
        const activa = errorApi.cuerpo['asignacionActiva'] as AsignacionActiva | undefined;
        if (activa) {
          this.activa.set(activa);
        } else {
          this.errores.set(errorApi.errores);
        }
      } else if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}
