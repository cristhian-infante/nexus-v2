import { HttpClient } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideDownload, lucidePencil } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import {
  DatosFirma,
  MiFirma,
  cargarRecursos,
  descargarPng,
  dibujarFirma,
  formatearCelular,
  nombreDelArchivo,
  precargarIconos,
} from './firma-correo';

/** Lo que TI ajustó en la firma de esta persona; null = el dato de siempre */
interface Ajustes {
  nombre: string | null;
  cargo: string | null;
  correo: string | null;
  celular: string | null;
  telefono: string | null;
  web: string | null;
  direccion: string | null;
}

/** La firma de una persona para TI: cómo sale, qué se ajustó y sus datos de siempre */
interface FirmaDePersonaApi {
  firma: MiFirma;
  ajustes: Ajustes;
  originales: DatosFirma;
}

type CampoAjustable = keyof Ajustes;

/** Los datos que se pueden corregir, en el orden del formulario */
const CAMPOS: { campo: CampoAjustable; nombre: string }[] = [
  { campo: 'nombre', nombre: 'Nombre' },
  { campo: 'cargo', nombre: 'Cargo' },
  { campo: 'correo', nombre: 'Correo' },
  { campo: 'celular', nombre: 'Celular' },
  { campo: 'telefono', nombre: 'Teléfono' },
  { campo: 'web', nombre: 'Web' },
  { campo: 'direccion', nombre: 'Dirección' },
];

/**
 * La firma de correo de una persona, para TI: la vista previa con la plantilla de su empresa y, si algo sale mal, sus
 * datos se corrigen solo para su firma (la plantilla de la empresa y lo de RR.HH. no cambian). Ella también la ve
 * corregida en su dashboard.
 */
@Component({
  selector: 'nx-firma-de-persona',
  imports: [
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
  ],
  providers: [provideIcons({ lucideDownload, lucidePencil })],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="abierto.set(false)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[92vh] overflow-y-auto sm:max-w-5xl"
      >
        <hlm-dialog-header>
          <h3 hlmDialogTitle>Firma de correo electrónico</h3>
          <p hlmDialogDescription>
            @if (datos(); as d) {
              La de {{ d.nombreFirma || nombreCompleto(d) }}, con la plantilla de
              {{ d.empresa ?? 'su empresa' }}.
            } @else {
              Cargando...
            }
          </p>
        </hlm-dialog-header>

        @if (cargada(); as f) {
          @if (f.firma.disponible) {
            @if (imagen(); as src) {
              <img
                [src]="src"
                alt="Vista previa de la firma"
                class="w-full rounded-lg border bg-white"
              />
            } @else {
              <div class="h-48 animate-pulse rounded-lg bg-muted"></div>
            }
          } @else {
            <p
              class="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
            >
              {{ motivoSinFirma(f.firma.motivo) }}
            </p>
          }

          @if (editando()) {
            <form
              class="mt-4 space-y-3 rounded-lg border bg-muted/30 p-4"
              (submit)="$event.preventDefault(); guardar()"
            >
              <p class="text-sm text-muted-foreground">
                Solo cambia la firma de esta persona: la plantilla de la empresa y sus datos de
                RR.HH. siguen igual. Deja un campo vacío para usar el dato de siempre (el que se ve
                en gris).
              </p>
              <div class="grid gap-3 sm:grid-cols-2">
                @for (c of camposSimples; track c.campo) {
                  <div class="space-y-1.5">
                    <label hlmLabel [for]="'ajuste-' + c.campo">{{ c.nombre }}</label>
                    <input
                      hlmInput
                      class="w-full"
                      [id]="'ajuste-' + c.campo"
                      [placeholder]="deSiempre(c.campo) || 'Sin dato'"
                      [value]="valor(c.campo)"
                      (input)="cambiar(c.campo, $any($event.target).value)"
                    />
                    @if (errores()[c.campo]) {
                      <p class="text-sm text-destructive">{{ errores()[c.campo] }}</p>
                    }
                  </div>
                }
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="ajuste-direccion">Dirección</label>
                <textarea
                  hlmTextarea
                  id="ajuste-direccion"
                  rows="2"
                  class="w-full"
                  [placeholder]="deSiempre('direccion') || 'Sin dato'"
                  [value]="valor('direccion')"
                  (input)="cambiar('direccion', $any($event.target).value)"
                ></textarea>
                @if (errores()['direccion']) {
                  <p class="text-sm text-destructive">{{ errores()['direccion'] }}</p>
                }
              </div>
              <div class="flex flex-wrap justify-end gap-2">
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  [disabled]="guardando()"
                  (click)="cancelar()"
                >
                  Cancelar
                </button>
                <button hlmBtn type="submit" [disabled]="guardando()">
                  {{ guardando() ? 'Guardando...' : 'Guardar esta firma' }}
                </button>
              </div>
            </form>
          }
        }

        <hlm-dialog-footer class="mt-2">
          @if (cargada() && !editando()) {
            <button hlmBtn type="button" variant="outline" (click)="editar()">
              <ng-icon name="lucidePencil" />¿Algo está mal? Editar esta firma
            </button>
          }
          @if (cargada()?.firma?.disponible) {
            <button hlmBtn type="button" [disabled]="!imagen()" (click)="descargar()">
              <ng-icon name="lucideDownload" />Descargar
            </button>
          }
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class FirmaDePersona {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  readonly personaId = input.required<number>();
  readonly abierto = model(false);

  protected readonly camposSimples = CAMPOS.filter((c) => c.campo !== 'direccion');
  protected readonly cargada = signal<FirmaDePersonaApi | null>(null);
  private readonly fondo = signal<HTMLImageElement | null>(null);
  protected readonly editando = signal(false);
  protected readonly guardando = signal(false);
  protected readonly errores = signal<Record<string, string>>({});
  /** Lo que se escribe en el formulario (vacío = el dato de siempre) */
  private readonly formulario = signal<Record<CampoAjustable, string>>(vacio());

  /** Los datos con que se dibuja: al editar, con lo que se está escribiendo (se ve al instante) */
  protected readonly datos = computed<DatosFirma | null>(() => {
    const f = this.cargada();
    if (!f) {
      return null;
    }
    if (!this.editando()) {
      return f.firma.datos;
    }
    const o = f.originales;
    const v = this.formulario();

    return {
      ...o,
      nombreFirma: v.nombre.trim() || null,
      cargo: v.cargo.trim() || o.cargo,
      correo: v.correo.trim() || o.correo,
      celular: v.celular.trim() || o.celular,
      telefono: v.telefono.trim() || null,
      web: v.web.trim() || null,
      direccionFirma: v.direccion.trim() || null,
    };
  });

  /** La firma dibujada, como imagen */
  protected readonly imagen = signal<string | null>(null);
  private lienzo: HTMLCanvasElement | null = null;

  constructor() {
    effect(() => {
      if (this.abierto()) {
        untracked(() => this.cargar());
      }
    });
    // Se vuelve a dibujar cada vez que cambian los datos (al escribir en el formulario)
    effect(() => {
      const f = this.cargada();
      const fondo = this.fondo();
      const datos = this.datos();
      if (f?.firma.disponible && f.firma.plantilla && fondo && datos) {
        this.lienzo ??= document.createElement('canvas');
        dibujarFirma(
          this.lienzo,
          fondo,
          f.firma.plantilla.campos,
          datos,
          f.firma.plantilla.ubicaciones,
          f.firma.plantilla.limiteTexto,
        );
        this.imagen.set(this.lienzo.toDataURL('image/png'));
      }
    });
  }

  private async cargar(): Promise<void> {
    this.cargada.set(null);
    this.imagen.set(null);
    this.editando.set(false);
    this.errores.set({});
    try {
      const f = await this.api.get<FirmaDePersonaApi>(
        `/api/operaciones/firmas-correo/personas/${this.personaId()}`,
      );
      if (f.firma.disponible && f.firma.plantilla) {
        await precargarIconos(f.firma.plantilla.campos);
        this.fondo.set(await cargarRecursos(this.http, this.apiUrl, f.firma.plantilla));
      }
      this.cargada.set(f);
    } catch (error) {
      avisos.error(error);
      this.abierto.set(false);
    }
  }

  protected nombreCompleto(d: DatosFirma): string {
    return `${d.nombres ?? ''} ${d.apellidos ?? ''}`.trim();
  }

  /** Por qué no tiene firma, dicho para TI (el backend lo dice para la persona) */
  protected motivoSinFirma(motivo: string | null): string {
    return (motivo ?? 'Todavía no tiene firma.')
      .replace('Tu usuario', 'Su usuario')
      .replace('No tienes', 'No tiene');
  }

  /** El dato de siempre (RR.HH., su línea, su cuenta o su sede), para mostrarlo en gris */
  protected deSiempre(campo: CampoAjustable): string {
    const f = this.cargada();
    if (!f) {
      return '';
    }
    const o = f.originales;
    const sede = f.firma.plantilla?.ubicaciones.find(
      (u) => o.sedeId != null && u.sedeIds.includes(o.sedeId),
    );
    switch (campo) {
      case 'nombre':
        return this.nombreCompleto(o);
      case 'cargo':
        return o.cargo ?? '';
      case 'correo':
        return o.correo ?? '';
      case 'celular':
        return formatearCelular(o.celular);
      case 'telefono':
        return sede?.telefono ?? '';
      case 'web':
        return sede?.web ?? '';
      case 'direccion':
        return sede?.direccion || o.direccion || '';
    }
  }

  protected valor(campo: CampoAjustable): string {
    return this.formulario()[campo];
  }

  protected cambiar(campo: CampoAjustable, texto: string): void {
    this.formulario.update((v) => ({ ...v, [campo]: texto }));
  }

  /** El formulario empieza con lo que ya se había ajustado */
  protected editar(): void {
    const a = this.cargada()?.ajustes;
    this.formulario.set({
      nombre: a?.nombre ?? '',
      cargo: a?.cargo ?? '',
      correo: a?.correo ?? '',
      celular: a?.celular ?? '',
      telefono: a?.telefono ?? '',
      web: a?.web ?? '',
      direccion: a?.direccion ?? '',
    });
    this.errores.set({});
    this.editando.set(true);
  }

  protected cancelar(): void {
    this.editando.set(false);
  }

  protected async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      this.cargada.set(
        await this.api.put<FirmaDePersonaApi>(
          `/api/operaciones/firmas-correo/personas/${this.personaId()}`,
          this.formulario(),
        ),
      );
      this.editando.set(false);
      avisos.exito('Firma corregida. La plantilla de la empresa no cambió.');
    } catch (error) {
      const problema = ErrorApi.desde(error);
      problema.estado === 422 ? this.errores.set(problema.errores) : avisos.error(problema);
    } finally {
      this.guardando.set(false);
    }
  }

  protected async descargar(): Promise<void> {
    const f = this.cargada();
    if (!this.lienzo || !f) {
      return;
    }
    try {
      await descargarPng(
        this.lienzo,
        nombreDelArchivo(this.datos()),
        f.firma.plantilla?.anchoFinal,
      );
    } catch (error) {
      avisos.error(error);
    }
  }
}

function vacio(): Record<CampoAjustable, string> {
  return { nombre: '', cargo: '', correo: '', celular: '', telefono: '', web: '', direccion: '' };
}
