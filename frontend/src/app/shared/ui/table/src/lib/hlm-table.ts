import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';
import { classes } from '@spartan-ng/helm/utils';

@Directive({
  selector: 'div[hlmTableContainer]',
  exportAs: 'hlmTableContainer',
  host: { 'data-slot': 'table-container' },
})
export class HlmTableContainer {
  constructor() {
    classes(() => 'relative w-full overflow-x-auto bg-card shadow-xs');
  }
}

/**
 * Directive to apply Shadcn-like styling to a <table> element.
 *
 * Nexus: cada celda recibe data-label con el título de su columna, para que en el celular la fila se
 * vea como una tarjeta "Título: valor" (estilos en styles.css). Se rehace cuando cambian las filas.
 */
@Directive({
  selector: 'table[hlmTable]',
  exportAs: 'hlmTable',
  host: { 'data-slot': 'table' },
})
export class HlmTable {
  private readonly tabla = inject<ElementRef<HTMLTableElement>>(ElementRef).nativeElement;

  constructor() {
    classes(() => 'w-full caption-bottom text-sm');

    const destruir = inject(DestroyRef);
    afterNextRender(() => {
      this.etiquetarCeldas();
      const observador = new MutationObserver(() => this.etiquetarCeldas());
      observador.observe(this.tabla, { childList: true, subtree: true, characterData: true });
      destruir.onDestroy(() => observador.disconnect());
    });
  }

  private etiquetarCeldas(): void {
    const titulos = Array.from(this.tabla.tHead?.rows[0]?.cells ?? []).map((celda) => celda.textContent?.trim() ?? '');
    for (const cuerpo of Array.from(this.tabla.tBodies)) {
      for (const fila of Array.from(cuerpo.rows)) {
        let columna = 0;
        for (const celda of Array.from(fila.cells)) {
          const titulo = celda.colSpan > 1 ? '' : (titulos[columna] ?? '');
          if (celda.getAttribute('data-label') !== titulo) {
            celda.setAttribute('data-label', titulo);
          }
          columna += celda.colSpan;
        }
      }
    }
  }
}

/**
 * Directive to apply Shadcn-like styling to a <thead> element
 * within an HlmTable context.
 */
@Directive({
  selector: 'thead[hlmTHead],thead[hlmTableHeader]',
  exportAs: 'hlmTHead',
  host: { 'data-slot': 'table-header' },
})
export class HlmTHead {
  constructor() {
    classes(() => 'bg-muted/40 [&_tr]:border-b [&_tr]:hover:bg-transparent');
  }
}

/**
 * Directive to apply Shadcn-like styling to a <tbody> element
 * within an HlmTable context.
 */
@Directive({
  selector: 'tbody[hlmTBody],tbody[hlmTableBody]',
  exportAs: 'hlmTBody',
  host: { 'data-slot': 'table-body' },
})
export class HlmTBody {
  constructor() {
    classes(() => '[&_tr:last-child]:border-0');
  }
}

/**
 * Directive to apply Shadcn-like styling to a <tfoot> element
 * within an HlmTable context.
 */
@Directive({
  selector: 'tfoot[hlmTFoot],tfoot[hlmTableFooter]',
  exportAs: 'hlmTFoot',
  host: { 'data-slot': 'table-footer' },
})
export class HlmTFoot {
  constructor() {
    classes(() => 'bg-muted/50 border-t font-medium [&>tr]:last:border-b-0');
  }
}

/**
 * Directive to apply Shadcn-like styling to a <tr> element
 * within an HlmTable context.
 */
@Directive({
  selector: 'tr[hlmTr],tr[hlmTableRow]',
  exportAs: 'hlmTr',
  host: { 'data-slot': 'table-row' },
})
export class HlmTr {
  constructor() {
    classes(
      () =>
        'hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors has-aria-expanded:bg-muted/50',
    );
  }
}

/**
 * Directive to apply Shadcn-like styling to a <th> element
 * within an HlmTable context.
 */
@Directive({
  selector: 'th[hlmTh],th[hlmTableHead]',
  exportAs: 'hlmTh',
  host: { 'data-slot': 'table-head' },
})
export class HlmTh {
  constructor() {
    classes(
      () =>
        'text-muted-foreground h-10 px-3 text-start align-middle text-xs font-semibold tracking-wide uppercase whitespace-nowrap [&:has([role=checkbox])]:pe-0',
    );
  }
}

/**
 * Directive to apply Shadcn-like styling to a <td> element
 * within an HlmTable context.
 */
@Directive({
  selector: 'td[hlmTd],td[hlmTableCell]',
  exportAs: 'hlmTd',
  host: { 'data-slot': 'table-cell' },
})
export class HlmTd {
  constructor() {
    classes(() => 'px-3 py-2.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pe-0');
  }
}

/**
 * Directive to apply Shadcn-like styling to a <caption> element
 * within an HlmTable context.
 */
@Directive({
  selector: 'caption[hlmCaption],caption[hlmTableCaption]',
  exportAs: 'hlmCaption',
  host: { 'data-slot': 'table-caption' },
})
export class HlmCaption {
  constructor() {
    classes(() => 'text-muted-foreground mt-4 text-sm');
  }
}
