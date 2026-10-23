import { Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { DatosEtiquetas, TAMANOS_ETIQUETA, TamanoEtiqueta, guardarTamano, htmlEtiqueta, imprimirEtiquetas, tamanoGuardado } from './etiquetas';

/** Etiquetas que se muestran en la vista previa (se imprimen todas) */
const EN_VISTA_PREVIA = 24;

/**
 * Diálogo de impresión de etiquetas (ImprimirEtiquetasDialog de v1): elige el tamaño, muestra una
 * vista previa e imprime. Los equipos salen de los parámetros: "equipos" con las etiquetas, o los
 * filtros del listado.
 */
@Component({
  selector: 'nx-imprimir-etiquetas',
  imports: [HlmButtonImports, HlmDialogImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="abierto.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-4xl">
        <hlm-dialog-header>
          <h3 hlmDialogTitle>Imprimir etiquetas</h3>
          <p hlmDialogDescription>
            @if (datos(); as d) {
              {{ d.total === 1 ? '1 etiqueta' : d.equipos.length + ' etiquetas' }}, una por hoja del tamaño elegido.
            } @else {
              Cargando equipos...
            }
          </p>
        </hlm-dialog-header>

        @if (datos()?.recortado) {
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

        <div class="max-h-[55vh] overflow-auto rounded-md border bg-muted/40 p-4">
          @if (datos()?.equipos?.length === 0) {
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
          <button hlmBtn [disabled]="!datos()?.equipos?.length || imprimiendo()" (click)="imprimir()">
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

  readonly abierto = model(false);
  readonly parametros = input<Record<string, string | number | null | undefined>>({});

  protected readonly tamanos = TAMANOS_ETIQUETA;
  protected readonly enVistaPrevia = EN_VISTA_PREVIA;
  readonly tamano = signal<TamanoEtiqueta>(tamanoGuardado());
  readonly datos = signal<DatosEtiquetas | null>(null);
  readonly imprimiendo = signal(false);

  readonly unaSola = computed(() => this.datos()?.equipos.length === 1);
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
        untracked(() => this.cargar());
      }
    });
  }

  elegir(tamano: TamanoEtiqueta): void {
    this.tamano.set(tamano);
    guardarTamano(tamano);
  }

  async imprimir(): Promise<void> {
    this.imprimiendo.set(true);
    try {
      await imprimirEtiquetas(this.datos()!.equipos, this.tamano());
    } catch (error) {
      avisos.error(error);
    } finally {
      this.imprimiendo.set(false);
    }
  }

  private async cargar(): Promise<void> {
    this.datos.set(null);
    try {
      this.datos.set(await this.http.get<DatosEtiquetas>('/api/inventario/equipos/etiquetas', this.parametros()));
    } catch (error) {
      avisos.error(error);
      this.abierto.set(false);
    }
  }
}
