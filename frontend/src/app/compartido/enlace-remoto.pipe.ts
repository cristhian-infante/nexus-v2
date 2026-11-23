import { Pipe, PipeTransform, inject } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';

/** Los programas de acceso remoto que se abren con un enlace (lo registran en Windows al instalarse) */
const ENLACES: Record<string, (id: string) => string> = {
  anydesk: (id) => `anydesk:${id}`,
  rustdesk: (id) => `rustdesk://${id}`,
  teamviewer: (id) => `teamviewer10://control?device=${id}`,
};

/**
 * El enlace que abre AnyDesk, RustDesk o TeamViewer conectándose a ese código, o null si el programa no tiene uno:
 * `@if (acceso.herramienta | enlaceRemoto: acceso.codigo; as enlace) { <a [href]="enlace">…</a> }`.
 * Sirve con la clave ("Anydesk") o el nombre ("AnyDesk"). Solo acepta un ID (letras, números, @ . _ -), así que el
 * enlace no puede llevar otra cosa.
 */
@Pipe({ name: 'enlaceRemoto' })
export class EnlaceRemotoPipe implements PipeTransform {
  private readonly sanitizador = inject(DomSanitizer);

  transform(
    herramienta: string | null | undefined,
    codigo: string | null | undefined,
  ): SafeUrl | null {
    const id = (codigo ?? '').replace(/\s+/g, '');
    const enlace = ENLACES[(herramienta ?? '').toLowerCase().replace(/\s+/g, '')];
    if (!enlace || !/^[A-Za-z0-9@._-]+$/.test(id)) {
      return null;
    }

    // Angular bloquea los esquemas que no conoce (anydesk:, rustdesk://): este lo arma la app con un ID validado
    return this.sanitizador.bypassSecurityTrustUrl(enlace(id));
  }
}
