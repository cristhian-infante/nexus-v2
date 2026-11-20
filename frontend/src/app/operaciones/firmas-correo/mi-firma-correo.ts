import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnInit, effect, inject, signal, viewChild } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideDownload, lucideMail, lucidePencil } from '@ng-icons/lucide';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import {
  MiFirma,
  cargarRecursos,
  descargarPng,
  dibujarFirma,
  nombreDelArchivo,
  precargarIconos,
} from './firma-correo';

/**
 * "Mi firma de correo" del dashboard: la firma de la persona con la plantilla de su empresa y sus datos del momento
 * (si RR.HH. cambia su cargo o su sede, ya sale con lo nuevo). Solo aparece cuando su empresa tiene plantilla.
 */
@Component({
  selector: 'nx-mi-firma-correo',
  imports: [
    FormsModule,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
  ],
  providers: [provideIcons({ lucideDownload, lucideMail, lucidePencil })],
  template: `
    @if (firma()?.disponible) {
      <section class="rounded-2xl border bg-card p-5 md:p-6" aria-labelledby="titulo-firma-correo">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"
              ><ng-icon name="lucideMail" size="20"
            /></span>
            <div>
              <h2 id="titulo-firma-correo" class="font-semibold">Mi firma de correo</h2>
              <p class="text-sm text-muted-foreground">
                Con tu cargo y la dirección de tu sede al día.
              </p>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button hlmBtn variant="outline" type="button" (click)="editarNombre()">
              <ng-icon name="lucidePencil" />Cambiar nombre
            </button>
            <button hlmBtn type="button" [disabled]="!lista()" (click)="descargar()">
              <ng-icon name="lucideDownload" />Descargar
            </button>
          </div>
        </div>
        @if (editandoNombre()) {
          <form
            class="mb-4 flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-3"
            (ngSubmit)="guardarNombre()"
          >
            <div class="min-w-0 flex-1 space-y-1">
              <label hlmLabel for="nombre-firma">Nombre en tu firma</label>
              <input
                hlmInput
                id="nombre-firma"
                name="nombreFirma"
                maxlength="100"
                class="w-full"
                [placeholder]="nombreCompleto()"
                [(ngModel)]="nombre"
              />
              <p class="text-xs text-muted-foreground">
                Por ejemplo, un nombre y un apellido. Vacío usa tu nombre completo de RR.HH.
              </p>
            </div>
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="guardandoNombre()"
              (click)="editandoNombre.set(false)"
            >
              Cancelar
            </button>
            <button hlmBtn type="submit" [disabled]="guardandoNombre()">
              {{ guardandoNombre() ? 'Guardando...' : 'Guardar' }}
            </button>
          </form>
        }
        <!-- Del tamaño con que se ve en el correo, no más grande -->
        <button
          type="button"
          class="block w-full cursor-zoom-in overflow-hidden rounded-lg border bg-white"
          title="Ver en grande"
          [style.max-width.px]="firma()?.plantilla?.anchoFinal ?? 540"
          (click)="ver()"
        >
          <canvas
            #canvas
            class="block h-auto w-full"
            role="img"
            aria-label="Tu firma de correo"
          ></canvas>
        </button>
        <hlm-dialog [state]="grande() ? 'open' : 'closed'" (closed)="grande.set(null)">
          <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-5xl">
            <hlm-dialog-header>
              <h3 hlmDialogTitle>Tu firma de correo</h3>
              <p hlmDialogDescription>
                Así se ve en grande. Al descargarla sale del tamaño del correo.
              </p>
            </hlm-dialog-header>
            <img
              [src]="grande()"
              alt="Tu firma de correo"
              class="w-full rounded-lg border bg-white"
            />
            <hlm-dialog-footer>
              <button hlmBtn type="button" (click)="descargar()">
                <ng-icon name="lucideDownload" />Descargar
              </button>
            </hlm-dialog-footer>
          </hlm-dialog-content>
        </hlm-dialog>
        <p class="mt-3 text-xs text-muted-foreground">
          En Outlook: Configuración › Cuentas › Firmas › Nueva firma, inserta la imagen descargada y
          guárdala. Si algún dato está mal, pide a RR.HH. que lo corrija: tu firma se actualiza
          sola.
        </p>
      </section>
    }
  `,
})
export class MiFirmaCorreo implements OnInit {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  readonly firma = signal<MiFirma | null>(null);
  readonly lista = signal(false);
  private readonly fondo = signal<HTMLImageElement | null>(null);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    // El canvas aparece cuando la firma está disponible; se dibuja apenas están el canvas y el fondo
    effect(() => {
      const canvas = this.canvas()?.nativeElement;
      const fondo = this.fondo();
      const firma = this.firma();
      if (canvas && fondo && firma?.plantilla) {
        dibujarFirma(
          canvas,
          fondo,
          firma.plantilla.campos,
          firma.datos,
          firma.plantilla.ubicaciones,
          firma.plantilla.limiteTexto,
        );
        this.lista.set(true);
      }
    });
  }

  /** La firma en grande (la imagen completa del dibujo) */
  readonly grande = signal<string | null>(null);

  ver(): void {
    const canvas = this.canvas()?.nativeElement;
    if (canvas && this.lista()) {
      this.grande.set(canvas.toDataURL('image/png'));
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      const firma = await this.api.get<MiFirma>('/api/operaciones/firmas-correo/mia');
      if (firma.disponible && firma.plantilla) {
        await precargarIconos(firma.plantilla.campos);
        this.fondo.set(await cargarRecursos(this.http, this.apiUrl, firma.plantilla));
      }
      this.firma.set(firma);
    } catch {
      // Sin firma no pasa nada: el dashboard sigue igual
    }
  }

  /** El nombre como lo tiene RR.HH. (lo que sale si no elige otro) */
  nombreCompleto(): string {
    const datos = this.firma()?.datos;
    return `${datos?.nombres ?? ''} ${datos?.apellidos ?? ''}`.trim();
  }

  readonly editandoNombre = signal(false);
  readonly guardandoNombre = signal(false);
  nombre = '';

  editarNombre(): void {
    this.nombre = this.firma()?.datos?.nombreFirma ?? '';
    this.editandoNombre.set(true);
  }

  /** Solo cambia el nombre de su firma: sus datos de RR.HH. siguen igual */
  async guardarNombre(): Promise<void> {
    this.guardandoNombre.set(true);
    try {
      this.firma.set(
        await this.api.put<MiFirma>('/api/operaciones/firmas-correo/mia/nombre', {
          nombre: this.nombre,
        }),
      );
      this.editandoNombre.set(false);
      avisos.exito('Listo: tu firma ya sale con ese nombre.');
    } catch (error) {
      avisos.error(error);
    } finally {
      this.guardandoNombre.set(false);
    }
  }

  async descargar(): Promise<void> {
    const canvas = this.canvas()?.nativeElement;
    if (!canvas) {
      return;
    }
    try {
      const firma = this.firma();
      await descargarPng(
        canvas,
        nombreDelArchivo(firma?.datos ?? null),
        firma?.plantilla?.anchoFinal,
      );
    } catch (error) {
      avisos.error(error);
    }
  }
}
