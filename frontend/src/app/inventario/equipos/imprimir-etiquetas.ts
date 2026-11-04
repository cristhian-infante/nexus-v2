import { Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { DatosEtiquetas, EquipoEtiqueta, TAMANOS_ETIQUETA, TamanoEtiqueta, guardarTamano, htmlEtiqueta, imprimirEtiquetas, tamanoGuardado } from './etiquetas';

/** Etiquetas que se muestran en la vista previa (se imprimen todas) */
const EN_VISTA_PREVIA = 24;

/** Una empresa para la etiqueta escrita a mano, con su logo si tiene */
interface EmpresaEtiqueta {
  razonSocial: string;
  logoUrl: string | null;
}

/**
 * Diálogo de impresión de etiquetas (ImprimirEtiquetasDialog de v1): elige el tamaño, muestra una
 * vista previa e imprime. Los equipos salen de los parámetros: "equipos" con las etiquetas, o los
 * filtros del listado. En "Escribir etiqueta" se llenan los datos a mano (p. ej., un equipo que aún
 * no se registra) y se imprimen las copias que se pidan.
 */
@Component({
  selector: 'nx-imprimir-etiquetas',
  imports: [FormsModule, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="abierto.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-4xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>Imprimir etiquetas</h3>
          <p hlmDialogDescription>
            @if (modo() === 'manual') {
              Escribe los datos de la etiqueta; se imprimen las copias que pidas, una por hoja.
            } @else if (datos(); as d) {
              {{ d.total === 1 ? '1 etiqueta' : d.equipos.length + ' etiquetas' }}, una por hoja del tamaño elegido.
            } @else {
              Cargando equipos...
            }
          </p>
        </hlm-dialog-header>

        <!-- De los equipos (marcados o filtrados) o escrita a mano -->
        <div class="inline-flex w-fit rounded-lg border p-0.5 text-sm" role="tablist">
          <button type="button" role="tab" class="rounded-md px-3 py-1.5 font-medium transition" [attr.aria-selected]="modo() === 'equipos'"
            [class]="modo() === 'equipos' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'" (click)="modo.set('equipos')">
            De los equipos{{ datos() ? ' (' + datos()!.equipos.length + ')' : '' }}
          </button>
          <button type="button" role="tab" class="rounded-md px-3 py-1.5 font-medium transition" [attr.aria-selected]="modo() === 'manual'"
            [class]="modo() === 'manual' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'" (click)="escribir()">
            Escribir etiqueta
          </button>
        </div>

        @if (modo() === 'equipos' && datos()?.recortado) {
          <p class="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Hay {{ datos()!.total }} equipos: se imprimirán solo los primeros {{ datos()!.maximo }}. Usa los filtros para imprimir el resto.
          </p>
        }

        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm text-muted-foreground">Tamaño:</span>
          @for (t of tamanos; track t.id) {
            <button hlmBtn size="sm" [variant]="tamano().id === t.id ? 'default' : 'outline'" (click)="elegir(t)">{{ t.nombre }}</button>
          }
        </div>

        @if (modo() === 'manual') {
          <div class="grid gap-3 sm:grid-cols-3">
            <div class="space-y-1.5">
              <label hlmLabel for="m-etiqueta">Etiqueta</label>
              <input hlmInput id="m-etiqueta" name="mEtiqueta" class="w-full font-mono uppercase" placeholder="OSFLAP0123" [ngModel]="manual().etiqueta" (ngModelChange)="cambiarManual('etiqueta', $event)" />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="m-serie">N° de serie</label>
              <input hlmInput id="m-serie" name="mSerie" class="w-full font-mono" [ngModel]="manual().numeroSerie" (ngModelChange)="cambiarManual('numeroSerie', $event)" />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="m-copias">Copias</label>
              <input hlmInput id="m-copias" name="mCopias" type="number" min="1" max="50" class="w-full tabular-nums" [ngModel]="copias()" (ngModelChange)="copias.set($event)" />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="m-marca">Marca</label>
              <input hlmInput id="m-marca" name="mMarca" class="w-full" placeholder="Lenovo" [ngModel]="manual().marca" (ngModelChange)="cambiarManual('marca', $event)" />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="m-modelo">Modelo</label>
              <input hlmInput id="m-modelo" name="mModelo" class="w-full" placeholder="ThinkPad E14" [ngModel]="manual().modelo" (ngModelChange)="cambiarManual('modelo', $event)" />
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="m-empresa">Empresa</label>
              <select id="m-empresa" name="mEmpresa" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [ngModel]="empresaManual()" (ngModelChange)="empresaManual.set($event)">
                <option [ngValue]="null">Sin empresa</option>
                @for (e of empresas(); track e.razonSocial) {
                  <option [ngValue]="e">{{ e.razonSocial }}</option>
                }
              </select>
            </div>
          </div>
        }

        <div class="max-h-[55vh] overflow-auto rounded-md border bg-muted/40 p-4">
          @if (modo() === 'manual') {
            @if (manual().etiqueta.trim()) {
              <div class="flex flex-wrap justify-center gap-3" [style.zoom]="1.8" [innerHTML]="vistaManual()"></div>
            } @else {
              <p class="py-6 text-center text-sm text-muted-foreground">Escribe la etiqueta para ver cómo queda.</p>
            }
          } @else if (datos()?.equipos?.length === 0) {
            <p class="py-6 text-center text-sm text-muted-foreground">No hay equipos para imprimir.</p>
          } @else {
            <div class="flex flex-wrap justify-center gap-3" [style.zoom]="unaSola() ? 1.8 : 1" [innerHTML]="vistaPrevia()"></div>
            @if ((datos()?.equipos?.length ?? 0) > enVistaPrevia) {
              <p class="mt-3 text-center text-xs text-muted-foreground">Vista previa de las primeras {{ enVistaPrevia }}.</p>
            }
          }
        </div>

        <hlm-dialog-footer>
          <button hlmBtn variant="outline" (click)="abierto.set(false)">Cancelar</button>
          <button hlmBtn [disabled]="(modo() === 'manual' ? !manual().etiqueta.trim() : !datos()?.equipos?.length) || imprimiendo()" (click)="imprimir()">
            {{ imprimiendo() ? 'Preparando...' : 'Imprimir' }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ImprimirEtiquetas {
  private readonly http = inject(ApiService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  readonly abierto = model(false);
  readonly parametros = input<Record<string, string | number | null | undefined>>({});

  protected readonly tamanos = TAMANOS_ETIQUETA;
  protected readonly enVistaPrevia = EN_VISTA_PREVIA;
  readonly tamano = signal<TamanoEtiqueta>(tamanoGuardado());
  readonly datos = signal<DatosEtiquetas | null>(null);
  readonly imprimiendo = signal(false);

  readonly unaSola = computed(() => this.datos()?.equipos.length === 1);

  // ── Etiqueta escrita a mano
  readonly modo = signal<'equipos' | 'manual'>('equipos');
  readonly manual = signal<{ etiqueta: string; numeroSerie: string; marca: string; modelo: string }>({ etiqueta: '', numeroSerie: '', marca: '', modelo: '' });
  readonly empresaManual = signal<EmpresaEtiqueta | null>(null);
  readonly empresas = signal<EmpresaEtiqueta[]>([]);
  readonly copias = signal(1);
  /** La etiqueta escrita, como la de un equipo */
  readonly equipoManual = computed<EquipoEtiqueta>(() => {
    const m = this.manual();
    const texto = (valor: string) => valor.trim() || null;
    return {
      etiqueta: m.etiqueta.trim().toUpperCase(),
      numeroSerie: texto(m.numeroSerie),
      tipo: null,
      modelo: texto(`${m.marca} ${m.modelo}`.replace(/\s+/g, ' ')),
      empresa: this.empresaManual(),
    };
  });
  readonly vistaManual = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(`<div style="box-shadow:0 1px 3px rgba(0,0,0,.2)">${htmlEtiqueta(this.equipoManual(), this.tamano())}</div>`),
  );
  /** El HTML lo arma htmlEtiqueta con todos los datos escapados: se puede marcar como seguro */
  readonly vistaPrevia = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(
      (this.datos()?.equipos ?? [])
        .slice(0, EN_VISTA_PREVIA)
        .map((equipo) => `<div style="box-shadow:0 1px 3px rgba(0,0,0,.2)">${htmlEtiqueta(equipo, this.tamano())}</div>`)
        .join(''),
    ),
  );

  constructor() {
    // Cada vez que se abre se traen los equipos de nuevo (pudieron cambiar los filtros)
    effect(() => {
      if (this.abierto()) {
        untracked(() => {
          this.modo.set('equipos');
          this.cargar();
        });
      }
    });
  }

  elegir(tamano: TamanoEtiqueta): void {
    this.tamano.set(tamano);
    guardarTamano(tamano);
  }

  cambiarManual(campo: 'etiqueta' | 'numeroSerie' | 'marca' | 'modelo', valor: string): void {
    this.manual.update((m) => ({ ...m, [campo]: valor ?? '' }));
  }

  /** Pasa a escribir la etiqueta; las empresas (con su logo) se traen la primera vez */
  async escribir(): Promise<void> {
    this.modo.set('manual');
    if (this.empresas().length === 0) {
      try {
        const empresas = await this.http.get<EmpresaEtiqueta[]>('/api/inventario/equipos/etiquetas/empresas');
        this.empresas.set(empresas.map((e) => ({ ...e, logoUrl: this.direccionLogo(e.logoUrl) })));
      } catch (error) {
        avisos.error(error);
      }
    }
  }

  async imprimir(): Promise<void> {
    this.imprimiendo.set(true);
    try {
      const copias = Math.min(50, Math.max(1, Math.floor(Number(this.copias()) || 1)));
      const equipos = this.modo() === 'manual' ? Array.from({ length: copias }, () => this.equipoManual()) : this.datos()!.equipos;
      await imprimirEtiquetas(equipos, this.tamano());
    } catch (error) {
      avisos.error(error);
    } finally {
      this.imprimiendo.set(false);
    }
  }

  /** El logo registrado viene de la API (lleva su base); el que viene con Nexus es un archivo del frontend */
  private direccionLogo(url: string | null): string | null {
    return url?.startsWith('/api/') ? this.apiUrl + url : url;
  }

  private async cargar(): Promise<void> {
    this.datos.set(null);
    try {
      const datos = await this.http.get<DatosEtiquetas>('/api/inventario/equipos/etiquetas', this.parametros());
      this.datos.set({
        ...datos,
        equipos: datos.equipos.map((e) => (e.empresa ? { ...e, empresa: { ...e.empresa, logoUrl: this.direccionLogo(e.empresa.logoUrl) } } : e)),
      });
    } catch (error) {
      avisos.error(error);
      this.abierto.set(false);
    }
  }
}
