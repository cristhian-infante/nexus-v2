import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { API_LICENCIAS, FilaLicencia, SoftwareOpcion, TIPOS_LICENCIA } from './software.modelo';
import { SelectorBuscable } from '../compartido/selector-buscable';

interface DatosLicencia {
  softwareId: number | null;
  tipoLicencia: string;
  clave: string;
  cantidadPuestos: number | null;
  proveedor: string;
  numeroDocumento: string;
  documentoUrl: string;
  costo: number | null;
  moneda: 'PEN' | 'USD';
  fechaAdquisicion: string;
  fechaInicio: string;
  fechaVencimiento: string;
  observaciones: string;
}

/**
 * Diálogo de crear o editar una licencia. La clave nunca llega al formulario: al editar, vacía
 * conserva la actual. Solo las suscripciones exigen vencimiento.
 */
@Component({
  selector: 'nx-licencia-formulario',
  imports: [SelectorBuscable, FormsModule, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="cerrado.emit()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[94vh] w-[calc(100vw-1.5rem)] overflow-y-auto sm:max-w-[min(80rem,calc(100vw-4rem))]">
        <form class="space-y-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ licencia() ? 'Editar licencia' : 'Nueva licencia' }}</h3>
            <p hlmDialogDescription>Una licencia es una compra o contrato: una clave con cierta cantidad de puestos.</p>
          </hlm-dialog-header>

          <!-- A lo ancho: a la izquierda la licencia y su clave, a la derecha la compra y sus fechas (todo a la vista, sin bajar) -->
          <div class="grid gap-x-6 gap-y-3 lg:grid-cols-2 lg:items-start">
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5 sm:col-span-2">
              <label hlmLabel for="software">Software</label>
              <select id="software" name="software" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [ngModel]="datos().softwareId" (ngModelChange)="cambiar('softwareId', $event)">
                <option [ngValue]="null">Seleccionar software...</option>
                @for (s of opciones(); track s.id) {
                  <option [ngValue]="s.id">{{ s.nombre }} ({{ s.tipo }}){{ s.requiereLicencia ? '' : ' · no requiere licencia' }}</option>
                }
              </select>
              @if (error('softwareId')) { <p class="text-sm text-destructive">{{ error('softwareId') }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="tipoLicencia">Tipo</label>
              <select id="tipoLicencia" name="tipoLicencia" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [ngModel]="datos().tipoLicencia" (ngModelChange)="cambiar('tipoLicencia', $event)">
                <option value="">Seleccionar...</option>
                @for (t of tipos; track t.valor) { <option [value]="t.valor">{{ t.etiqueta }}</option> }
              </select>
              @if (error('tipoLicencia')) { <p class="text-sm text-destructive">{{ error('tipoLicencia') }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="puestos">Cantidad de puestos</label>
              <input hlmInput id="puestos" name="puestos" type="number" min="1" max="100000" class="w-full" [ngModel]="datos().cantidadPuestos" (ngModelChange)="cambiar('cantidadPuestos', $event)" />
              @if (error('cantidadPuestos')) { <p class="text-sm text-destructive">{{ error('cantidadPuestos') }}</p> }
            </div>
            <div class="space-y-1.5 sm:col-span-2">
              <label hlmLabel for="clave">Clave</label>
              <div class="flex gap-2">
                <input
                  hlmInput
                  id="clave"
                  name="clave"
                  autocomplete="off"
                  class="w-full font-mono"
                  maxlength="2000"
                  [type]="mostrarClave() ? 'text' : 'password'"
                  [placeholder]="licencia()?.tieneClave ? '•••••• (dejar vacío para conservar la actual)' : 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX'"
                  [ngModel]="datos().clave"
                  (ngModelChange)="cambiar('clave', $event)"
                />
                <button hlmBtn type="button" variant="outline" (click)="mostrarClave.set(!mostrarClave())">{{ mostrarClave() ? 'Ocultar' : 'Mostrar' }}</button>
              </div>
              @if (error('clave')) { <p class="text-sm text-destructive">{{ error('clave') }}</p> }
            </div>
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label hlmLabel for="proveedor">Proveedor</label>
              <input hlmInput id="proveedor" name="proveedor" class="w-full" maxlength="150" [ngModel]="datos().proveedor" (ngModelChange)="cambiar('proveedor', $event)" />
              @if (error('proveedor')) { <p class="text-sm text-destructive">{{ error('proveedor') }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="documento">N° factura / orden</label>
              <input hlmInput id="documento" name="documento" class="w-full" maxlength="50" [ngModel]="datos().numeroDocumento" (ngModelChange)="cambiar('numeroDocumento', $event)" />
              @if (error('numeroDocumento')) { <p class="text-sm text-destructive">{{ error('numeroDocumento') }}</p> }
            </div>
            <div class="space-y-1.5 sm:col-span-2">
              <label hlmLabel for="documentoUrl">Enlace al documento</label>
              <input hlmInput id="documentoUrl" name="documentoUrl" type="url" class="w-full" maxlength="2048" placeholder="https://oceanoseafood.sharepoint.com/..." [ngModel]="datos().documentoUrl" (ngModelChange)="cambiar('documentoUrl', $event)" />
              @if (error('documentoUrl')) { <p class="text-sm text-destructive">{{ error('documentoUrl') }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="costo">Costo</label>
              <div class="flex gap-2">
                <select name="moneda" aria-label="Moneda" class="h-9 rounded-md border bg-background px-2 text-sm" [ngModel]="datos().moneda" (ngModelChange)="cambiar('moneda', $event)">
                  <option value="PEN">S/</option>
                  <option value="USD">US$</option>
                </select>
                <input hlmInput id="costo" name="costo" type="number" min="0" step="0.01" class="w-full" [ngModel]="datos().costo" (ngModelChange)="cambiar('costo', $event)" />
              </div>
              @if (error('costo') || error('moneda')) { <p class="text-sm text-destructive">{{ error('costo') ?? error('moneda') }}</p> }
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="adquisicion">Fecha de adquisición</label>
              <input hlmInput id="adquisicion" name="adquisicion" type="date" class="w-full" [ngModel]="datos().fechaAdquisicion" (ngModelChange)="cambiar('fechaAdquisicion', $event)" />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="inicio">Inicio</label>
              <input hlmInput id="inicio" name="inicio" type="date" class="w-full" [ngModel]="datos().fechaInicio" (ngModelChange)="cambiar('fechaInicio', $event)" />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="vencimiento">Vencimiento{{ exigeVencimiento() ? '' : ' (opcional)' }}</label>
              <input hlmInput id="vencimiento" name="vencimiento" type="date" class="w-full" [ngModel]="datos().fechaVencimiento" (ngModelChange)="cambiar('fechaVencimiento', $event)" />
              @if (error('fechaVencimiento')) { <p class="text-sm text-destructive">{{ error('fechaVencimiento') }}</p> }
            </div>
            <div class="space-y-1.5 sm:col-span-2">
              <label hlmLabel for="observaciones">Observaciones</label>
              <textarea hlmTextarea id="observaciones" name="observaciones" rows="2" class="w-full" maxlength="2000" [ngModel]="datos().observaciones" (ngModelChange)="cambiar('observaciones', $event)"></textarea>
              @if (error('observaciones')) { <p class="text-sm text-destructive">{{ error('observaciones') }}</p> }
            </div>
          </div>
          </div>

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="cerrado.emit()">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando()">{{ guardando() ? 'Guardando...' : 'Guardar' }}</button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class LicenciaFormulario {
  private readonly http = inject(ApiService);

  readonly abierto = input(false);
  /** La licencia que se edita, o null para registrar una nueva */
  readonly licencia = input<FilaLicencia | null>(null);
  readonly guardado = output<FilaLicencia>();
  readonly cerrado = output<void>();

  readonly tipos = TIPOS_LICENCIA;
  readonly software = signal<SoftwareOpcion[]>([]);
  readonly datos = signal<DatosLicencia>(this.vacio());
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly mostrarClave = signal(false);
  readonly exigeVencimiento = computed(() => this.datos().tipoLicencia === 'suscripcion');

  /** El software activo, más el de la licencia que se edita aunque ya no esté activo */
  readonly opciones = computed(() => {
    const licencia = this.licencia();
    const lista = this.software();
    if (licencia && !lista.some((s) => s.id === licencia.softwareId)) {
      return [{ id: licencia.softwareId, nombre: licencia.software, tipo: 'inactivo', requiereLicencia: true }, ...lista];
    }

    return lista;
  });

  constructor() {
    // Cada vez que se abre: datos de la licencia (o vacíos) y la lista de software al día
    effect(() => {
      if (this.abierto()) {
        this.llenar(this.licencia());
        this.http.get<SoftwareOpcion[]>(`${API_LICENCIAS}/software`).then((lista) => this.software.set(lista), avisos.error);
      }
    });
  }

  cambiar<K extends keyof DatosLicencia>(campo: K, valor: DatosLicencia[K]): void {
    this.datos.update((datos) => ({ ...datos, [campo]: valor }));
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  async guardar(): Promise<void> {
    const licencia = this.licencia();
    const datos = this.datos();
    const cuerpo = {
      ...datos,
      costo: datos.costo === null || (datos.costo as unknown) === '' ? null : datos.costo,
      fechaAdquisicion: datos.fechaAdquisicion || null,
      fechaInicio: datos.fechaInicio || null,
      fechaVencimiento: datos.fechaVencimiento || null,
    };

    this.guardando.set(true);
    this.errores.set({});
    try {
      const fila = licencia
        ? await this.http.put<FilaLicencia>(`${API_LICENCIAS}/${licencia.id}`, cuerpo)
        : await this.http.post<FilaLicencia>(API_LICENCIAS, cuerpo);
      avisos.exito(licencia ? 'Licencia actualizada correctamente.' : 'Licencia registrada correctamente.');
      if (fila.sinLicencia > 0) {
        avisos.info(`${fila.sinLicencia} ${fila.sinLicencia === 1 ? 'equipo sigue' : 'equipos siguen'} sin licencia de este software.`);
      }
      this.guardado.emit(fila);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  private llenar(licencia: FilaLicencia | null): void {
    this.errores.set({});
    this.mostrarClave.set(false);
    this.datos.set(
      licencia
        ? {
            softwareId: licencia.softwareId,
            tipoLicencia: licencia.tipoLicencia,
            clave: '',
            cantidadPuestos: licencia.cantidadPuestos,
            proveedor: licencia.proveedor ?? '',
            numeroDocumento: licencia.numeroDocumento ?? '',
            documentoUrl: licencia.documentoUrl ?? '',
            costo: licencia.costo,
            moneda: licencia.moneda ?? 'PEN',
            fechaAdquisicion: licencia.fechaAdquisicion ?? '',
            fechaInicio: licencia.fechaInicio ?? '',
            fechaVencimiento: licencia.fechaVencimiento ?? '',
            observaciones: licencia.observaciones ?? '',
          }
        : this.vacio(),
    );
  }

  private vacio(): DatosLicencia {
    return {
      softwareId: null,
      tipoLicencia: '',
      clave: '',
      cantidadPuestos: 1,
      proveedor: '',
      numeroDocumento: '',
      documentoUrl: '',
      costo: null,
      moneda: 'PEN',
      fechaAdquisicion: '',
      fechaInicio: '',
      fechaVencimiento: '',
      observaciones: '',
    };
  }
}
