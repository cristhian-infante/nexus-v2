import { KeyValuePipe } from '@angular/common';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { FotoElegida, FotosConCategoria, agregarFotos } from '../../compartido/fotos-con-categoria';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { navegacion } from '../../nucleo/conservar-listados';
import { ESTADOS_FISICOS, MOTIVOS_DEVOLUCION, ahoraLocal, parteJson } from './asignaciones.modelo';
import { numeroLegible } from '../lineas/lineas.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import {
  CabeceraInforme,
  DatosInforme,
  InformeTecnicoCampos,
  ModoInforme,
  VistaInforme,
  agregarInforme,
  informeVacio,
} from './informe-tecnico';

/** Accesorios que se pueden marcar al devolver (v1 no los pedía y quedaban vacíos) */
const ACCESORIOS = [
  'Cargador',
  'Mouse',
  'Teclado',
  'Mochila',
  'Maletín',
  'Docking',
  'Cable de red',
  'Audífonos',
];

/** Registrar la devolución (formulario de v1): crea el acta de devolución y libera el equipo. */
@Component({
  selector: 'nx-devolver',
  imports: [
    SelectorBuscable,
    KeyValuePipe,
    FormsModule,
    RouterLink,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    FotosConCategoria,
    InformeTecnicoCampos,
  ],
  template: `
    <div class="flex flex-col gap-4">
      @if (enModal()) {
        <p class="text-sm text-muted-foreground">
          {{ resumen() }}. Se crea el acta de devolución; el equipo queda disponible, o inoperativo
          si es por avería.
        </p>
      } @else {
        <div>
          <a
            [routerLink]="volverA ? null : ['/inventario/asignaciones', id()]"
            (click)="irAVolver()"
            class="cursor-pointer inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"
            ><svg
              class="size-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m12 19-7-7 7-7" />
              <path d="M19 12H5" />
            </svg>
            <span>{{ volverA ? volverATexto : 'Asignación' }}</span></a
          >
          <h1 class="mt-1 text-2xl font-bold tracking-tight">Registrar devolución</h1>
          <p class="text-sm text-muted-foreground">
            {{ resumen() }}. Se crea el acta de devolución; el equipo queda disponible, o
            inoperativo si es por avería.
          </p>
        </div>
      }

      <form
        class="space-y-4"
        [class]="enModal() ? '' : 'rounded-xl border bg-card p-5 shadow-xs'"
        (ngSubmit)="guardar()"
      >
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label hlmLabel for="fecha">Fecha de devolución</label>
            <input
              hlmInput
              id="fecha"
              name="fecha"
              type="datetime-local"
              class="w-full"
              [(ngModel)]="fecha"
            />
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="motivo">Motivo</label>
            <select
              id="motivo"
              name="motivo"
              class="h-9 w-full rounded-md border bg-background px-2 text-sm"
              [(ngModel)]="motivo"
            >
              @for (m of motivos | keyvalue; track m.key) {
                <option [value]="m.key">{{ m.value }}</option>
              }
            </select>
          </div>
          @if (motivo === 'AVERIA') {
            <div class="space-y-1.5">
              <label hlmLabel for="causa">Causa de la avería</label>
              <select
                id="causa"
                name="causa"
                class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                [(ngModel)]="causa"
              >
                <option value="">Elegir...</option>
                <option value="FALLA_EQUIPO">Falla del equipo</option>
                <option value="ERROR_USUARIO">Error del usuario</option>
              </select>
              @if (error('causaAveria')) {
                <p class="text-sm text-destructive">{{ error('causaAveria') }}</p>
              }
            </div>
            @if (causa === 'ERROR_USUARIO') {
              <div class="space-y-1.5">
                <label hlmLabel for="costo">Costo de reparación</label>
                <div class="flex gap-2">
                  <select
                    name="moneda"
                    class="h-9 rounded-md border bg-background px-2 text-sm"
                    [(ngModel)]="moneda"
                  >
                    <option value="PEN">S/</option>
                    <option value="USD">US$</option>
                  </select>
                  <input
                    hlmInput
                    id="costo"
                    name="costo"
                    type="number"
                    min="0"
                    step="0.01"
                    class="w-full"
                    [(ngModel)]="costo"
                  />
                </div>
                @if (error('costoReparacion')) {
                  <p class="text-sm text-destructive">{{ error('costoReparacion') }}</p>
                }
              </div>
            }
          }
          <div class="space-y-1.5">
            <label hlmLabel for="estadoFisico">Estado físico</label>
            <select
              id="estadoFisico"
              name="estadoFisico"
              class="h-9 w-full rounded-md border bg-background px-2 text-sm"
              [(ngModel)]="estadoFisico"
            >
              @for (e of estadosFisicos | keyvalue; track e.key) {
                <option [value]="e.key">{{ e.value }}</option>
              }
            </select>
          </div>
        </div>

        <div class="space-y-1.5">
          <span hlmLabel>Accesorios devueltos</span>
          <div class="flex flex-wrap gap-2">
            @for (a of accesoriosPosibles; track a) {
              <label
                class="flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-sm hover:bg-muted"
              >
                <input
                  type="checkbox"
                  class="accent-primary"
                  [checked]="accesorios().includes(a)"
                  (change)="alternar(a)"
                />
                {{ a }}
              </label>
            }
          </div>
        </div>

        @if (lineas().length) {
          <label
            class="flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted"
          >
            <input
              type="checkbox"
              class="mt-0.5 accent-primary"
              name="devolverLineas"
              [checked]="devolverLineas()"
              (change)="devolverLineas.set($any($event.target).checked)"
            />
            <span>
              Devolver también {{ lineas().length === 1 ? 'la línea' : 'las líneas' }}
              <strong class="tabular-nums">{{ numeros() }}</strong>
              <span class="block text-xs text-muted-foreground">
                {{
                  devolverLineas()
                    ? 'Queda disponible, con el chip en el equipo.'
                    : 'La persona se queda con su número (por ejemplo, cambia de celular): la línea sale del equipo y sigue a su nombre.'
                }}
              </span>
            </span>
          </label>
        }

        <div class="space-y-1.5">
          <label hlmLabel for="notas">Notas (salen en el acta)</label>
          <textarea
            hlmTextarea
            id="notas"
            name="notas"
            rows="3"
            maxlength="1000"
            class="w-full"
            [(ngModel)]="notas"
          ></textarea>
        </div>

        <div class="space-y-1.5">
          <span hlmLabel>Fotos de la devolución (opcional)</span>
          <nx-fotos-con-categoria [(fotos)]="fotos" [errorServidor]="error('fotos')" />
        </div>

        <!-- Por avería: el informe técnico (OSFC-TI-FT-01), redactado aquí o su PDF; se agrega después o va sin informe -->
        @if (motivo === 'AVERIA') {
          <section class="space-y-2 rounded-lg border p-3">
            <h3 class="text-sm font-semibold">Informe técnico</h3>
            <nx-informe-tecnico-campos
              [(modo)]="modoInforme"
              [(datos)]="datosInforme"
              [(archivo)]="archivoInforme"
              [cabecera]="cabeceraInforme()"
              [errores]="errores()"
            />
          </section>
        }

        @if (error('general')) {
          <p class="text-sm text-destructive">{{ error('general') }}</p>
        }
        <div class="flex justify-end gap-2">
          @if (enModal()) {
            <button
              hlmBtn
              type="button"
              variant="outline"
              [disabled]="guardando()"
              (click)="cancelado.emit()"
            >
              Cancelar
            </button>
          } @else {
            <a
              hlmBtn
              variant="outline"
              class="cursor-pointer"
              [routerLink]="volverA ? null : ['/inventario/asignaciones', id()]"
              (click)="irAVolver()"
              >Cancelar</a
            >
          }
          <button
            hlmBtn
            type="submit"
            [disabled]="
              guardando() || (motivo === 'AVERIA' && modoInforme() === 'SUBIR' && !archivoInforme())
            "
          >
            {{ guardando() ? 'Guardando...' : 'Registrar devolución' }}
          </button>
        </div>
      </form>
    </div>
  `,
})
export class Devolver implements OnInit {
  readonly id = input.required<string>();
  /** Dentro de un modal (desde Equipos): al terminar o cancelar avisa a quien lo abrió en vez de cambiar de pantalla */
  readonly enModal = input(false);
  /** Se registró la devolución (en modal) */
  readonly hecho = output<void>();
  /** Se canceló (en modal) */
  readonly cancelado = output<void>();

  private readonly http = inject(ApiService);
  private readonly router = inject(Router);
  /**
   * Si se llegó desde Equipos (la lista o la ficha del equipo), al terminar o cancelar se vuelve ahí, no a
   * Asignaciones: se queda donde estaba trabajando.
   */
  protected readonly volverA = navegacion.desde.startsWith('/inventario/equipos')
    ? navegacion.desde
    : null;
  protected readonly volverATexto =
    this.volverA?.split(/[?#]/)[0] === '/inventario/equipos' ? 'Equipos' : 'Equipo';

  irAVolver(): void {
    if (this.volverA) {
      this.router.navigateByUrl(this.volverA);
    }
  }

  protected readonly motivos = MOTIVOS_DEVOLUCION;
  protected readonly estadosFisicos = ESTADOS_FISICOS;
  protected readonly accesoriosPosibles = ACCESORIOS;

  readonly resumen = signal('');
  /** Las líneas vigentes que se entregaron con el equipo */
  readonly lineas = signal<{ id: number; numero: string; operador: string; plan: string }[]>([]);
  /** Desmarcado: la persona se queda con su número (cambia de celular); la línea sale del equipo */
  readonly devolverLineas = signal(true);
  readonly accesorios = signal<string[]>([]);
  readonly fotos = signal<FotoElegida[]>([]);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  /** El informe técnico de la avería: después, redactado o su PDF */
  readonly modoInforme = signal<ModoInforme>('NINGUNO');
  readonly datosInforme = signal<DatosInforme>(informeVacio());
  readonly archivoInforme = signal<File | null>(null);
  readonly cabeceraInforme = signal<CabeceraInforme | null>(null);
  fecha = ahoraLocal();
  motivo = 'OTRO';
  causa = '';
  costo: number | null = null;
  moneda = 'PEN';
  estadoFisico = 'BUENO';
  notas = '';

  async ngOnInit(): Promise<void> {
    try {
      const a = await this.http.get<{
        equipo: { etiqueta: string | null };
        persona: { nombre: string | null };
        lineas: { id: number; numero: string; operador: string; plan: string; vigente: boolean }[];
      }>(`/api/inventario/asignaciones/${this.id()}`);
      this.lineas.set((a.lineas ?? []).filter((l) => l.vigente));
      this.resumen.set(`${a.equipo.etiqueta ?? 'Equipo'} de ${a.persona.nombre ?? 'la persona'}`);
    } catch (error) {
      avisos.error(error);
    }
    // El encabezado del informe técnico (usuario, DNI, marca, modelo, serie y características)
    try {
      const vista = await this.http.get<VistaInforme>(
        `/api/inventario/asignaciones/${this.id()}/informe-tecnico`,
      );
      this.cabeceraInforme.set(vista.cabecera);
      this.datosInforme.set(informeVacio(vista.cabecera));
    } catch {
      // Sin encabezado igual se puede redactar
    }
  }

  numeros(): string {
    return this.lineas()
      .map((l) => numeroLegible(l.numero))
      .join(', ');
  }

  alternar(accesorio: string): void {
    this.accesorios.update((lista) =>
      lista.includes(accesorio) ? lista.filter((a) => a !== accesorio) : [...lista, accesorio],
    );
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    const envio = new FormData();
    envio.append(
      'datos',
      parteJson({
        fechaDevolucion: this.fecha ? `${this.fecha}:00` : null,
        motivoDevolucion: this.motivo,
        causaAveria: this.motivo === 'AVERIA' ? this.causa || null : null,
        costoReparacion:
          this.motivo === 'AVERIA' && this.causa === 'ERROR_USUARIO' ? this.costo : null,
        monedaReparacion: this.moneda,
        estadoFisico: this.estadoFisico,
        accesorios: this.accesorios(),
        notas: this.notas,
        devolverLineas: this.devolverLineas(),
        sinInformeTecnico: this.motivo === 'AVERIA' && this.modoInforme() === 'SIN',
      }),
    );
    agregarFotos(envio, this.fotos());
    if (this.motivo === 'AVERIA') {
      agregarInforme(envio, this.modoInforme(), this.datosInforme(), this.archivoInforme());
    }

    try {
      const resultado = await this.http.post<{ actaId: number; codigoActa: string }>(
        `/api/inventario/asignaciones/${this.id()}/devolver`,
        envio,
      );
      if (this.motivo === 'AVERIA' && this.modoInforme() === 'NINGUNO') {
        // El acta espera el informe técnico: se ofrece hacerlo ya, sin buscar la asignación
        avisos.exitoConAccion(
          `Devolución registrada. El acta ${resultado.codigoActa} se podrá firmar cuando agregues el informe técnico.`,
          'Hacer informe',
          () =>
            this.router.navigate(['/inventario/asignaciones', this.id()], {
              queryParams: { informe: 'agregar' },
            }),
        );
      } else {
        avisos.exito(`Devolución registrada. Acta ${resultado.codigoActa} pendiente de firma.`);
      }
      if (this.enModal()) {
        this.hecho.emit();
      } else if (this.volverA) {
        this.router.navigateByUrl(this.volverA);
      } else {
        this.router.navigate(['/inventario/asignaciones', this.id()]);
      }
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
