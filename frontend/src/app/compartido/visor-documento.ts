import { Component, computed, inject, input, output } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideExternalLink, lucideFileText } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';

type ClaseDocumento = 'pdf' | 'imagen' | 'otro';

/** Nombre legible de un documento a partir de su enlace: el último tramo de la ruta, sin codificar */
export function nombreDeDocumento(url: string): string {
  try {
    const ruta = new URL(url).pathname.split('/').filter(Boolean);
    return decodeURIComponent(ruta.at(-1) ?? url);
  } catch {
    return url;
  }
}

function claseDe(url: string): ClaseDocumento {
  const ruta = url.split(/[?#]/)[0].toLowerCase();
  if (ruta.endsWith('.pdf')) {
    return 'pdf';
  }
  return /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(ruta) ? 'imagen' : 'otro';
}

/**
 * Previsualiza un documento (PDF o imagen) en una ventana dentro de Nexus, sin abrir otra pestaña.
 * Si el sitio del documento no deja mostrarlo aquí (o es otro tipo de archivo), queda a mano abrirlo afuera.
 */
@Component({
  selector: 'nx-visor-documento',
  imports: [NgIcon, HlmButtonImports, HlmDialogImports],
  providers: [provideIcons({ lucideExternalLink, lucideFileText })],
  template: `
    <hlm-dialog [state]="url() ? 'open' : 'closed'" (closed)="cerrar.emit()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="flex h-[90svh] flex-col gap-3 sm:w-[min(64rem,calc(100vw-4rem))] sm:max-w-5xl">
        @if (url(); as enlace) {
          <div class="flex min-w-0 items-center gap-2 pr-8">
            <ng-icon name="lucideFileText" class="shrink-0 text-muted-foreground" />
            <h3 class="truncate font-semibold" [title]="nombre()">{{ nombre() }}</h3>
          </div>
          <div class="min-h-0 flex-1 overflow-hidden rounded-lg border bg-muted/40">
            @if (clase() === 'imagen') {
              <img [src]="enlace" [alt]="nombre()" class="h-full w-full object-contain" />
            } @else if (clase() === 'pdf') {
              <iframe [src]="seguro()" [title]="nombre()" class="h-full w-full border-0 bg-white"></iframe>
            } @else {
              <div class="grid h-full place-items-center p-6 text-center">
                <div>
                  <ng-icon name="lucideFileText" size="40" class="text-muted-foreground" />
                  <p class="mt-2 font-medium">Este tipo de archivo no se puede previsualizar</p>
                  <p class="text-sm text-muted-foreground">Ábrelo para verlo o descargarlo.</p>
                </div>
              </div>
            }
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs text-muted-foreground">
              {{ clase() === 'otro' ? '' : '¿No se ve? Algunos sitios no permiten mostrar sus archivos dentro de Nexus.' }}
            </p>
            <a hlmBtn variant="outline" size="sm" [href]="enlace" target="_blank" rel="noopener noreferrer">
              <ng-icon name="lucideExternalLink" />Abrir en otra pestaña
            </a>
          </div>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class VisorDocumento {
  /** El documento a mostrar; null cierra el visor */
  readonly url = input<string | null>(null);
  readonly cerrar = output<void>();

  private readonly sanitizador = inject(DomSanitizer);

  protected readonly nombre = computed(() => nombreDeDocumento(this.url() ?? ''));
  protected readonly clase = computed(() => claseDe(this.url() ?? ''));
  /** Solo enlaces http(s): el formulario de compras ya los valida así */
  protected readonly seguro = computed<SafeResourceUrl | null>(() => {
    const url = this.url();
    return url && /^https?:\/\//i.test(url) ? this.sanitizador.bypassSecurityTrustResourceUrl(url) : null;
  });
}
