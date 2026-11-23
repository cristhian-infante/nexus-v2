import { Directive, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { TipoVista, VistaRapidaService, rutaDe } from './vista-rapida.service';

/**
 * Un enlace que abre la vista rápida: `<a nxVer="equipo" [nxVerId]="etiqueta">`. Con un clic se abre el modal y no
 * sales de la pantalla; con Ctrl/⌘ + clic o la rueda del ratón se abre la ficha completa en otra pestaña (el enlace
 * tiene su dirección de siempre, así que también se puede copiar).
 */
@Directive({
  selector: 'a[nxVer]',
  host: {
    '[attr.href]': 'direccion()',
    '(click)': 'alHacerClic($event)',
  },
})
export class Ver {
  private readonly router = inject(Router);
  private readonly vistas = inject(VistaRapidaService);

  readonly nxVer = input.required<TipoVista>();
  readonly nxVerId = input.required<string | number | null | undefined>();

  protected readonly direccion = computed(() => {
    const id = this.nxVerId();
    return id === null || id === undefined || id === ''
      ? null
      : this.router.serializeUrl(this.router.createUrlTree(rutaDe(this.nxVer(), id)));
  });

  protected alHacerClic(evento: MouseEvent): void {
    const id = this.nxVerId();
    // Otra pestaña (Ctrl, ⌘, Shift o la rueda): lo hace el navegador con el href
    if (
      id === null ||
      id === undefined ||
      id === '' ||
      evento.button !== 0 ||
      evento.ctrlKey ||
      evento.metaKey ||
      evento.shiftKey ||
      evento.altKey
    ) {
      return;
    }
    evento.preventDefault();
    // Dentro de una fila o tarjeta con su propio clic: abre solo el modal
    evento.stopPropagation();
    this.vistas.abrir(this.nxVer(), id);
  }
}
