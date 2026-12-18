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
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArchiveX,
  lucideBookmark,
  lucideCircleCheck,
  lucideCircleOff,
  lucideHammer,
  lucideWrench,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { DetalleEquipo, ESTADOS, EstadoEquipo } from './equipos.modelo';

/** Estados que piden motivo (EstadoEquipo.PIDEN_MOTIVO del backend) */
const PIDEN_MOTIVO: EstadoEquipo[] = [
  'RESERVADO',
  'INOPERATIVO',
  'INACTIVO',
  'EN_MANTENIMIENTO',
  'EN_REPARACION',
];

/** Para qué se reserva (Reservas.PARA_QUE del backend) */
const PARA_QUE = [
  { valor: 'INGRESO', texto: 'Ingreso de personal' },
  { valor: 'REEMPLAZO', texto: 'Reemplazo de equipo' },
  { valor: 'PRESTAMO', texto: 'Préstamo' },
  { valor: 'OTRO', texto: 'Otro' },
];

/** Qué significa cada estado, para elegir sin dudar */
const DESCRIPCIONES: Partial<
  Record<EstadoEquipo, { texto: string; icono: string; motivo: string }>
> = {
  DISPONIBLE: {
    texto: 'Funciona y está listo para asignar',
    icono: 'lucideCircleCheck',
    motivo: 'Qué se hizo (p. ej., se cambió la batería)',
  },
  RESERVADO: {
    texto: 'Apartado para entregárselo a alguien',
    icono: 'lucideBookmark',
    motivo: 'Para quién o para qué se aparta',
  },
  EN_MANTENIMIENTO: {
    texto: 'Limpieza o revisión preventiva',
    icono: 'lucideWrench',
    motivo: 'Qué mantenimiento se le hace',
  },
  EN_REPARACION: {
    texto: 'Lo está reparando TI o un técnico',
    icono: 'lucideHammer',
    motivo: 'Qué falla tiene y quién lo repara',
  },
  INOPERATIVO: {
    texto: 'Tiene una falla y no se puede usar',
    icono: 'lucideCircleOff',
    motivo: 'Describe la falla (p. ej., no enciende, pantalla rota)',
  },
  INACTIVO: { texto: 'Se da de baja', icono: 'lucideArchiveX', motivo: 'Por qué se da de baja' },
};

/**
 * Cambiar el estado de un equipo (disponible, inoperativo, en reparación…) con su motivo, que queda en el historial. Se
 * usa desde el menú ⋯ de Equipos y desde la ficha. Darlo de baja con permiso de baja pide su informe: se avisa con
 * "darDeBaja" para abrirlo.
 */
@Component({
  selector: 'nx-cambiar-estado',
  imports: [
    FormsModule,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmLabelImports,
    HlmInputImports,
    HlmTextareaImports,
    BuscarPersona,
  ],
  providers: [
    provideIcons({
      lucideArchiveX,
      lucideBookmark,
      lucideCircleCheck,
      lucideCircleOff,
      lucideHammer,
      lucideWrench,
    }),
  ],
  template: `
    <hlm-dialog [state]="abierta() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[92vh] overflow-y-auto sm:max-w-xl"
      >
        <form class="space-y-5" (ngSubmit)="guardar()">
          <hlm-dialog-header class="pr-8">
            <h3 hlmDialogTitle>Cambiar estado de {{ etiqueta() }}</h3>
            <p hlmDialogDescription>
              @if (actual(); as a) {
                Ahora está
                <strong class="font-medium text-foreground">{{
                  nombre(a.estado).toLowerCase()
                }}</strong
                >. Elige a qué estado pasa.
              } @else {
                Cargando...
              }
            </p>
          </hlm-dialog-header>

          @if (actual(); as a) {
            @if (a.estadosSiguientes.length === 0) {
              <p class="rounded-md bg-muted p-3 text-sm text-muted-foreground">
                Desde este estado no se puede pasar a otro a mano.
              </p>
            }
            <div class="grid gap-2 sm:grid-cols-2">
              @for (estado of a.estadosSiguientes; track estado) {
                <label
                  class="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition hover:bg-muted/60"
                  [class.border-primary]="destino() === estado"
                  [class.bg-primary/5]="destino() === estado"
                >
                  <input
                    type="radio"
                    name="destino"
                    class="sr-only"
                    [checked]="destino() === estado"
                    (change)="destino.set(estado)"
                  />
                  <span
                    class="grid size-8 shrink-0 place-items-center rounded-md"
                    [class]="claseDe(estado)"
                  >
                    <ng-icon [name]="descripcion(estado)?.icono ?? 'lucideCircleCheck'" size="16" />
                  </span>
                  <span class="min-w-0">
                    <span class="block font-medium">{{ nombre(estado) }}</span>
                    <span class="block text-xs text-muted-foreground">{{
                      descripcion(estado)?.texto
                    }}</span>
                  </span>
                </label>
              }
            </div>
            @if (errores()['estado']) {
              <p class="text-sm text-destructive">{{ errores()['estado'] }}</p>
            }

            @if (conInforme()) {
              <p class="rounded-md bg-muted p-3 text-sm">
                Darlo de baja pide el <strong>informe técnico de baja</strong> (OSFC-TI-FT-03): en
                el siguiente paso lo llenas y eliges al gerente del área que lo firmará.
              </p>
            } @else if (destino() === 'RESERVADO') {
              <div class="space-y-4">
                <div class="space-y-1.5">
                  <label hlmLabel for="reservaPersona">¿Para quién?</label>
                  <nx-buscar-persona idEntrada="reservaPersona" [(elegida)]="persona" />
                  @if (errores()['reserva.personaId']) {
                    <p class="text-sm text-destructive">{{ errores()['reserva.personaId'] }}</p>
                  }
                </div>
                <fieldset class="space-y-1.5">
                  <legend class="text-sm font-medium">¿Para qué?</legend>
                  <div class="flex flex-wrap gap-2">
                    @for (opcion of paraQueOpciones; track opcion.valor) {
                      <label
                        class="cursor-pointer rounded-full border px-3 py-1 text-sm transition hover:bg-muted/60"
                        [class.border-primary]="paraQue() === opcion.valor"
                        [class.bg-primary/5]="paraQue() === opcion.valor"
                        [class.font-medium]="paraQue() === opcion.valor"
                      >
                        <input
                          type="radio"
                          name="paraQue"
                          class="sr-only"
                          [checked]="paraQue() === opcion.valor"
                          (change)="paraQue.set(opcion.valor)"
                        />
                        {{ opcion.texto }}
                      </label>
                    }
                  </div>
                  @if (errores()['reserva.paraQue']) {
                    <p class="text-sm text-destructive">{{ errores()['reserva.paraQue'] }}</p>
                  }
                </fieldset>
                <div class="space-y-1.5">
                  <label hlmLabel for="reservaDetalle">{{
                    paraQue() === 'OTRO' ? 'Detalle' : 'Detalle (opcional)'
                  }}</label>
                  <input
                    hlmInput
                    id="reservaDetalle"
                    name="detalle"
                    class="w-full"
                    maxlength="300"
                    placeholder="P. ej., ingresa el 05/01"
                    [(ngModel)]="detalle"
                  />
                  @if (errores()['reserva.detalle']) {
                    <p class="text-sm text-destructive">{{ errores()['reserva.detalle'] }}</p>
                  }
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="reservaHasta">¿Hasta cuándo? (opcional)</label>
                  <input
                    hlmInput
                    id="reservaHasta"
                    name="hasta"
                    type="date"
                    [min]="hoy"
                    [(ngModel)]="hasta"
                  />
                  <p class="text-xs text-muted-foreground">
                    Si pasa la fecha y no se entregó, aparece en Calidad de datos.
                  </p>
                  @if (errores()['reserva.hasta']) {
                    <p class="text-sm text-destructive">{{ errores()['reserva.hasta'] }}</p>
                  }
                </div>
              </div>
            } @else if (destino()) {
              <div class="space-y-1.5">
                <label hlmLabel for="motivo-estado">{{
                  pideMotivo() ? 'Motivo' : 'Motivo (opcional)'
                }}</label>
                <textarea
                  hlmTextarea
                  id="motivo-estado"
                  name="motivo"
                  rows="3"
                  class="w-full"
                  maxlength="500"
                  [placeholder]="descripcion(destino()!)?.motivo ?? ''"
                  [(ngModel)]="motivo"
                ></textarea>
                @if (errores()['motivo']) {
                  <p class="text-sm text-destructive">{{ errores()['motivo'] }}</p>
                }
              </div>
            }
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
            <button hlmBtn type="submit" [disabled]="!destino() || guardando()">
              {{
                guardando()
                  ? 'Guardando...'
                  : conInforme()
                    ? 'Continuar al informe de baja'
                    : 'Cambiar estado'
              }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class CambiarEstado {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);

  readonly abierta = model(false);
  readonly etiqueta = input.required<string>();
  /** Se cambió: el equipo como quedó */
  readonly cambiado = output<DetalleEquipo>();
  /** Eligió darlo de baja y tiene permiso: hay que abrir su informe de baja */
  readonly darDeBaja = output<void>();

  readonly actual = signal<DetalleEquipo | null>(null);
  readonly destino = signal<EstadoEquipo | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  motivo = '';
  /** La reserva: para quién, para qué y hasta cuándo */
  readonly persona = signal<PersonaEncontrada | null>(null);
  readonly paraQue = signal<string | null>(null);
  detalle = '';
  hasta = '';
  readonly paraQueOpciones = PARA_QUE;
  readonly hoy = new Date().toLocaleDateString('en-CA');

  readonly conInforme = computed(
    () => this.destino() === 'INACTIVO' && this.sesion.puede('inventario.equipos.dar-baja'),
  );
  readonly pideMotivo = computed(() => !!this.destino() && PIDEN_MOTIVO.includes(this.destino()!));

  constructor() {
    // Cada vez que se abre se trae el estado del momento (y a qué estados puede pasar)
    effect(() => {
      if (this.abierta()) {
        untracked(() => void this.cargar());
      }
    });
  }

  nombre(estado: EstadoEquipo): string {
    return ESTADOS[estado]?.nombre ?? estado;
  }

  claseDe(estado: EstadoEquipo): string {
    return ESTADOS[estado]?.clase ?? 'bg-muted text-muted-foreground';
  }

  descripcion(estado: EstadoEquipo): { texto: string; icono: string; motivo: string } | undefined {
    return DESCRIPCIONES[estado];
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.abierta.set(false);
    }
  }

  private async cargar(): Promise<void> {
    this.actual.set(null);
    this.destino.set(null);
    this.motivo = '';
    this.persona.set(null);
    this.paraQue.set(null);
    this.detalle = '';
    this.hasta = '';
    this.errores.set({});
    try {
      this.actual.set(
        await this.http.get<DetalleEquipo>(
          `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}`,
        ),
      );
    } catch (error) {
      avisos.error(error);
      this.abierta.set(false);
    }
  }

  async guardar(): Promise<void> {
    if (this.conInforme()) {
      this.abierta.set(false);
      this.darDeBaja.emit();
      return;
    }
    this.guardando.set(true);
    try {
      const equipo = await this.http.patch<DetalleEquipo>(
        `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/estado`,
        this.destino() === 'RESERVADO'
          ? {
              estado: this.destino(),
              reserva: {
                personaId: this.persona()?.id ?? null,
                paraQue: this.paraQue(),
                detalle: this.detalle.trim() || null,
                hasta: this.hasta || null,
              },
            }
          : {
              estado: this.destino(),
              motivo: this.motivo.trim() || null,
            },
      );
      avisos.exito(`Estado cambiado a ${this.nombre(equipo.estado)}.`);
      this.abierta.set(false);
      this.cambiado.emit(equipo);
    } catch (error) {
      const api = ErrorApi.desde(error);
      if (api.estado === 422) {
        this.errores.set(api.errores);
      } else {
        avisos.error(api);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}
