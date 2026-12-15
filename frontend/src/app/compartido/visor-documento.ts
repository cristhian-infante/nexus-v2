import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideDownload, lucideExternalLink, lucideFileText } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { firstValueFrom } from 'rxjs';
import { CONFIGURACION } from '../nucleo/configuracion';
import { nombreApp } from '../nucleo/marca';

type ClaseDocumento = 'pdf' | 'imagen' | 'otro';

/** Nombre legible de un documento a partir de su enlace: el último tramo de la ruta, sin codificar */
export function nombreDeDocumento(url: string): string {
  try {
    const ruta = new URL(url, 'https://orvex.local').pathname.split('/').filter(Boolean);
    return decodeURIComponent(ruta.at(-1) ?? url);
  } catch {
    return url;
  }
}

/** El nombre del archivo que manda la API (Content-Disposition: inline; filename="acta-X.pdf"), si lo manda */
export function nombreDeCabecera(cabecera: string | null): string | null {
  const partes = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cabecera ?? '');
  if (!partes) {
    return null;
  }
  try {
    return decodeURIComponent(partes[1]);
  } catch {
    return partes[1];
  }
}

/**
 * Un enlace http:// en una página https:// el navegador lo bloquea (contenido mixto) y el visor sale en blanco: se pide por
 * https:// (los enlaces de las listas de Microsoft vienen como http://storage.osf.pe/..., que también atiende por https).
 */
export function enlaceParaLaPagina(url: string, protocoloDeLaPagina: string): string {
  return protocoloDeLaPagina === 'https:' && /^http:\/\//i.test(url) ? 'https://' + url.slice('http://'.length) : url;
}

function claseDeEnlace(url: string): ClaseDocumento {
  const ruta = url.split(/[?#]/)[0].toLowerCase();
  if (ruta.endsWith('.pdf')) {
    return 'pdf';
  }
  return /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(ruta) ? 'imagen' : 'otro';
}

function claseDeTipo(tipo: string): ClaseDocumento {
  return tipo === 'application/pdf' ? 'pdf' : tipo.startsWith('image/') ? 'imagen' : 'otro';
}

/**
 * Previsualiza un documento (PDF o imagen) en una ventana dentro de Nexus, sin abrir otra pestaña.
 * Los archivos de la API de Nexus (PDF de actas, informes, adjuntos) se piden con la sesión del usuario y
 * se muestran desde la memoria del navegador; los enlaces de otros sitios se cargan directo y, si el sitio
 * no deja mostrarlos aquí, queda a mano abrirlos afuera.
 */
@Component({
  selector: 'nx-visor-documento',
  imports: [NgIcon, HlmButtonImports, HlmDialogImports],
  providers: [provideIcons({ lucideDownload, lucideExternalLink, lucideFileText })],
  template: `
    <hlm-dialog [state]="url() ? 'open' : 'closed'" (closed)="cerrar.emit()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="flex h-[90svh] flex-col gap-3 sm:w-[min(64rem,calc(100vw-4rem))] sm:max-w-5xl">
        @if (url()) {
          <div class="flex min-w-0 items-center gap-2 pr-8">
            <ng-icon name="lucideFileText" class="shrink-0 text-muted-foreground" />
            <h3 class="truncate font-semibold" [title]="nombre()">{{ nombre() }}</h3>
          </div>
          <div class="min-h-0 flex-1 overflow-hidden rounded-lg border bg-muted/40">
            @if (esDeNexus() && cargando()) {
              <div class="grid h-full place-items-center text-sm text-muted-foreground" aria-busy="true">Cargando documento…</div>
            } @else if (esDeNexus() && fallo()) {
              <div class="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">No se pudo cargar el documento.</div>
            } @else if (clase() === 'imagen') {
              <img [src]="direccion()" [alt]="nombre()" class="h-full w-full object-contain" />
            } @else if (clase() === 'pdf' && seguro()) {
              <iframe [src]="seguro()" [title]="nombre()" class="h-full w-full border-0 bg-white"></iframe>
            } @else {
              <div class="grid h-full place-items-center p-6 text-center">
                <div>
                  <ng-icon name="lucideFileText" size="40" class="text-muted-foreground" />
                  <p class="mt-2 font-medium">Este tipo de archivo no se puede previsualizar</p>
                  <p class="text-sm text-muted-foreground">{{ esDeNexus() ? 'Descárgalo para verlo.' : 'Ábrelo para verlo o descargarlo.' }}</p>
                </div>
              </div>
            }
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs text-muted-foreground">
              {{ !esDeNexus() && clase() !== 'otro' ? '¿No se ve? Algunos sitios no permiten mostrar sus archivos dentro de ' + app + '.' : '' }}
            </p>
            <div class="flex gap-2">
              @if (direccion(); as enlace) {
                @if (esDeNexus()) {
                  <a hlmBtn variant="outline" size="sm" [href]="enlace" [attr.download]="nombreArchivo()"><ng-icon name="lucideDownload" />Descargar</a>
                }
                <a hlmBtn variant="outline" size="sm" [href]="enlace" target="_blank" rel="noopener noreferrer">
                  <ng-icon name="lucideExternalLink" />Abrir en otra pestaña
                </a>
              }
            </div>
          </div>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class VisorDocumento {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  /** El documento a mostrar (enlace externo o de la API de Nexus); null cierra el visor */
  readonly url = input<string | null>(null);
  /** Título a mostrar; si no, el nombre del archivo */
  readonly titulo = input<string | null>(null);
  readonly cerrar = output<void>();

  private readonly sanitizador = inject(DomSanitizer);
  private readonly http = inject(HttpClient);
  private readonly base = inject(CONFIGURACION).apiUrl;

  /** El archivo de Nexus ya descargado: su dirección en memoria (blob:), su tipo y su nombre */
  private readonly archivo = signal<{ objeto: string; tipo: string; nombre: string | null } | null>(null);
  protected readonly cargando = signal(false);
  protected readonly fallo = signal(false);

  protected readonly esDeNexus = computed(() => {
    const url = this.url() ?? '';
    return url.startsWith('/api/') || (url.startsWith(this.base + '/api/') && this.base !== '') || url.startsWith(location.origin + '/api/');
  });
  /** Lo que se muestra y se abre: la copia en memoria (Nexus) o el enlace tal cual */
  protected readonly direccion = computed(() => {
    if (this.esDeNexus()) {
      return this.archivo()?.objeto ?? null;
    }
    const url = this.url();
    return url ? enlaceParaLaPagina(url, location.protocol) : null;
  });
  protected readonly nombre = computed(() => this.titulo() ?? this.archivo()?.nombre ?? nombreDeDocumento(this.url() ?? ''));
  /** Al descargar, el nombre real del archivo (acta-OSFCMP0041.pdf), no el título */
  protected readonly nombreArchivo = computed(() => this.archivo()?.nombre ?? this.nombre());
  protected readonly clase = computed<ClaseDocumento>(() => {
    const archivo = this.archivo();
    if (!this.esDeNexus()) {
      return claseDeEnlace(this.url() ?? '');
    }
    if (!archivo) {
      return 'otro';
    }
    const porTipo = claseDeTipo(archivo.tipo);

    return porTipo === 'otro' && archivo.nombre ? claseDeEnlace(archivo.nombre) : porTipo;
  });
  /** Solo blob: (de Nexus) o http(s) */
  protected readonly seguro = computed<SafeResourceUrl | null>(() => {
    const direccion = this.direccion();
    return direccion && /^(blob:|https?:\/\/)/i.test(direccion) ? this.sanitizador.bypassSecurityTrustResourceUrl(direccion) : null;
  });

  constructor() {
    // Los archivos de Nexus se piden con la sesión (no dependen de que la API deje mostrarlos en otra página)
    effect((alLimpiar) => {
      const url = this.url();
      if (!url || !this.esDeNexus()) {
        return;
      }
      let vigente = true;
      this.cargando.set(true);
      this.fallo.set(false);
      firstValueFrom(this.http.get(url.startsWith('/api/') ? this.base + url : url, { responseType: 'blob', observe: 'response' }))
        .then((respuesta) => {
          if (vigente && respuesta.body) {
            const nombre = nombreDeCabecera(respuesta.headers.get('Content-Disposition'));
            // El tipo del archivo; si no viene, el de la respuesta o, por último, el de la extensión del nombre
            const tipo = respuesta.body.type || respuesta.headers.get('Content-Type')?.split(';')[0] || '';
            this.archivo.set({ objeto: URL.createObjectURL(respuesta.body), tipo, nombre });
          }
        })
        .catch(() => vigente && this.fallo.set(true))
        .finally(() => vigente && this.cargando.set(false));

      alLimpiar(() => {
        vigente = false;
        const archivo = untracked(() => this.archivo());
        if (archivo) {
          URL.revokeObjectURL(archivo.objeto);
        }
        this.archivo.set(null);
      });
    });
  }
}
