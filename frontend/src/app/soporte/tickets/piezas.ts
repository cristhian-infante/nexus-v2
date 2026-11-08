import { Component, computed, effect, inject, input, model, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAppWindow,
  lucideArrowDown,
  lucideArrowUp,
  lucideEqual,
  lucideTriangleAlert,
  lucideDatabase,
  lucideDownload,
  lucideEllipsis,
  lucideFileText,
  lucideGlobe,
  lucideHardDrive,
  lucideKeyRound,
  lucideLaptop,
  lucideMail,
  lucideMonitor,
  lucidePaperclip,
  lucidePhone,
  lucidePrinter,
  lucideShield,
  lucideSmartphone,
  lucideTag,
  lucideWifi,
  lucideX,
} from '@ng-icons/lucide';
import { CONFIGURACION } from '../../nucleo/configuracion';
import {
  API_TICKETS,
  Adjunto,
  CLASES_ESTADO,
  CLASES_PRIORIDAD,
  EstadoTicket,
  LimitesAdjuntos,
  PrioridadTicket,
  SlaResolucion,
  fechaHora,
  iconoCategoria,
  iniciales,
  tamanoLegible,
  textoPlazo,
} from './tickets.modelo';
import { VisorDocumento } from '../../compartido/visor-documento';
import { TomarFoto } from '../../compartido/tomar-foto';

/** Estado del ticket con su color (EstadoBadge de v1) */
@Component({
  selector: 'nx-estado-ticket',
  template: `
    <span class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap" [class]="clases().insignia">
      <span class="size-1.5 rounded-full" [class]="clases().punto"></span>
      {{ etiqueta() }}
    </span>
  `,
})
export class EstadoTicketInsignia {
  readonly estado = input.required<EstadoTicket>();
  readonly etiqueta = input.required<string>();
  protected readonly clases = computed(() => CLASES_ESTADO[this.estado()] ?? CLASES_ESTADO.cerrado);
}

/** Prioridad con su ícono (flecha abajo, igual, flecha arriba, alerta) y su color: se lee sin depender solo del color */
@Component({
  selector: 'nx-prioridad-ticket',
  imports: [NgIcon],
  providers: [provideIcons({ lucideArrowDown, lucideEqual, lucideArrowUp, lucideTriangleAlert })],
  template: `
    <span class="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap" [class]="clases().texto">
      <ng-icon [name]="clases().icono" size="14" aria-hidden="true" />
      {{ etiqueta() }}
    </span>
  `,
})
export class PrioridadTicketInsignia {
  readonly prioridad = input.required<PrioridadTicket>();
  readonly etiqueta = input.required<string>();
  protected readonly clases = computed(() => CLASES_PRIORIDAD[this.prioridad()] ?? CLASES_PRIORIDAD.media);
}

/** Estado del plazo de resolución en una línea (PlazoBadge de v1) */
@Component({
  selector: 'nx-plazo-ticket',
  template: `
    @if (plazo(); as p) {
      <span class="text-xs whitespace-nowrap" [class]="p.clase" [title]="sla().venceEn ? 'Plazo: ' + fecha(sla().venceEn) : ''">{{ p.texto }}</span>
    } @else {
      <span class="text-xs text-muted-foreground">—</span>
    }
  `,
})
export class PlazoTicket {
  readonly sla = input.required<SlaResolucion>();
  protected readonly plazo = computed(() => textoPlazo(this.sla()));
  protected readonly fecha = fechaHora;
}

/** Ícono de la categoría (nombre guardado en ticket_categorias.icono) */
@Component({
  selector: 'nx-icono-categoria',
  imports: [NgIcon],
  providers: [
    provideIcons({
      lucideLaptop,
      lucideMonitor,
      lucidePrinter,
      lucideSmartphone,
      lucidePhone,
      lucideWifi,
      lucideGlobe,
      lucideMail,
      lucideAppWindow,
      lucideDatabase,
      lucideHardDrive,
      lucideKeyRound,
      lucideShield,
      lucideTag,
      lucideEllipsis,
    }),
  ],
  template: `<ng-icon [name]="nombre()" [size]="tamano()" />`,
  host: { class: 'inline-flex shrink-0' },
})
export class IconoCategoria {
  readonly icono = input<string | null>(null);
  readonly tamano = input('16');
  protected readonly nombre = computed(() => iconoCategoria(this.icono()));
}

/** Iniciales en un círculo; TI en el color principal y las notas internas en ámbar */
@Component({
  selector: 'nx-avatar-ticket',
  template: `
    <span class="flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold" [class]="clase()">{{ letras() }}</span>
  `,
  host: { class: 'inline-flex shrink-0' },
})
export class AvatarTicket {
  readonly nombre = input<string | null>(null);
  readonly tono = input<'neutro' | 'ti' | 'interno'>('neutro');
  protected readonly letras = computed(() => iniciales(this.nombre()));
  protected readonly clase = computed(
    () =>
      ({
        neutro: 'bg-muted text-muted-foreground',
        ti: 'bg-primary/10 text-primary',
        interno: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
      })[this.tono()],
  );
}

/** Elegir archivos para adjuntar, con los límites del servidor (AdjuntosInput de v1) */
@Component({
  selector: 'nx-selector-adjuntos',
  imports: [TomarFoto, NgIcon],
  providers: [provideIcons({ lucidePaperclip, lucideX })],
  template: `
    <div class="space-y-2">
      <div class="flex flex-wrap items-center gap-2">
        <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground hover:bg-muted">
          <ng-icon name="lucidePaperclip" size="16" />
          Adjuntar archivos
          <input type="file" class="hidden" multiple [accept]="aceptar()" (change)="agregar($event)" />
        </label>
        <nx-tomar-foto (foto)="archivos.update((actuales) => [...actuales, $event])" />
      </div>
      @if (limites(); as l) {
        <p class="text-xs text-muted-foreground">Hasta {{ l.maxArchivos }} archivos de {{ l.maxKb / 1024 }} MB: imágenes, PDF, Word, Excel o texto.</p>
      }
      @if (archivos().length > 0) {
        <ul class="space-y-1">
          @for (archivo of archivos(); track $index) {
            <li class="flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-sm">
              @if (vistas()[$index]; as vista) {
                <img [src]="vista" alt="" class="size-10 shrink-0 rounded object-cover" />
              }
              <span class="min-w-0 flex-1 truncate">{{ archivo.name }} <span class="text-xs text-muted-foreground">· {{ tamano(archivo.size) }}</span></span>
              <button type="button" class="text-muted-foreground hover:text-destructive" aria-label="Quitar archivo" (click)="quitar($index)">
                <ng-icon name="lucideX" size="14" />
              </button>
            </li>
          }
        </ul>
      }
      @if (error()) {
        <p class="text-sm text-destructive">{{ error() }}</p>
      }
    </div>
  `,
})
export class SelectorAdjuntos {
  readonly archivos = model<File[]>([]);
  readonly limites = input<LimitesAdjuntos | null>(null);
  readonly error = input<string | undefined>(undefined);
  protected readonly tamano = tamanoLegible;
  protected readonly aceptar = computed(() => (this.limites()?.extensiones ?? []).map((e) => '.' + e).join(','));
  /** Miniatura de cada imagen elegida o pegada (null para el resto) */
  protected readonly vistas = computed(() => this.archivos().map((a) => (a.type.startsWith('image/') ? URL.createObjectURL(a) : null)));

  constructor() {
    // Libera las miniaturas anteriores cuando cambia la lista (o se cierra la pantalla)
    effect((alLimpiar) => {
      const urls = this.vistas();
      alLimpiar(() => urls.forEach((url) => url && URL.revokeObjectURL(url)));
    });
  }

  agregar(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const nuevos = Array.from(entrada.files ?? []);
    this.archivos.update((actuales) => [...actuales, ...nuevos]);
    entrada.value = '';
  }

  quitar(indice: number): void {
    this.archivos.update((actuales) => actuales.filter((_, i) => i !== indice));
  }
}

/** Adjuntos de un ticket o comentario: imágenes en miniatura y el resto como enlace (ListaAdjuntos de v1) */
@Component({
  selector: 'nx-lista-adjuntos',
  imports: [VisorDocumento, NgIcon, HlmButtonImports, HlmDialogImports],
  providers: [provideIcons({ lucideFileText, lucideDownload })],
  template: `
    @if (adjuntos().length > 0) {
      <div class="flex flex-wrap gap-2">
        @for (adjunto of adjuntos(); track adjunto.id) {
          @if (adjunto.esImagen) {
            <button type="button" class="block overflow-hidden rounded-md border" [title]="adjunto.nombre" (click)="viendo.set(adjunto)">
              <img [src]="url(adjunto)" [alt]="adjunto.nombre" class="h-20 w-28 object-cover" loading="lazy" />
            </button>
          } @else {
            <button
              type="button"
              class="flex max-w-60 items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-left text-xs hover:bg-muted"
              (click)="documentoAbierto.set({ url: url(adjunto), titulo: adjunto.nombre })"
            >
              <ng-icon name="lucideFileText" size="16" class="shrink-0 text-muted-foreground" />
              <span class="truncate">{{ adjunto.nombre }}</span>
              <span class="shrink-0 text-muted-foreground">{{ tamano(adjunto.tamano) }}</span>
            </button>
          }
        }
      </div>
    }

    <!-- Visor de imágenes (como el de v1): sin salir del ticket -->
    <hlm-dialog [state]="viendo() ? 'open' : 'closed'" (closed)="viendo.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-4xl">
        @if (viendo(); as imagen) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle class="truncate">{{ imagen.nombre }}</h3>
          </hlm-dialog-header>
          <img [src]="url(imagen)" [alt]="imagen.nombre" class="max-h-[75vh] w-full rounded-md object-contain" />
          <hlm-dialog-footer>
            <a hlmBtn variant="outline" [href]="url(imagen) + '?descargar=true'">
              <ng-icon name="lucideDownload" size="16" /> Descargar
            </a>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
    <nx-visor-documento [url]="documentoAbierto()?.url ?? null" [titulo]="documentoAbierto()?.titulo ?? null" (cerrar)="documentoAbierto.set(null)" />
  `,
})
export class ListaAdjuntos {
  /** El documento abierto en el visor (sin abrir otra pestaña) */
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);

  readonly viendo = signal<Adjunto | null>(null);
  readonly ticketId = input.required<number>();
  readonly adjuntos = input<Adjunto[]>([]);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly tamano = tamanoLegible;

  url(adjunto: Adjunto): string {
    return `${this.apiUrl}${API_TICKETS}/${this.ticketId()}/adjuntos/${adjunto.id}`;
  }
}
