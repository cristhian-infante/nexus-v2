import { DOCUMENT } from '@angular/common';
import { Directive, DoCheck, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';

/** Con más opciones que estas, la lista desplegable se reemplaza por una con buscador */
const OPCIONES_PARA_BUSCAR = 8;

/** Sin tildes ni mayúsculas, para que "peru" encuentre "Perú" */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Lista desplegable con el diseño de Nexus (la nativa del navegador no se puede estilizar). Se aplica sola a
 * cada <select> del componente que la importe: oculta el select y muestra en su lugar un botón con el mismo
 * aspecto que abre la lista; con más de 8 opciones, además, con un campo de búsqueda. Al elegir, escribe el
 * valor en el select y dispara "change", así que [value], (change) y ngModel siguen funcionando sin cambios.
 */
@Directive({
  selector: 'select:not([multiple])',
})
export class SelectorBuscable implements OnInit, DoCheck, OnDestroy {
  private readonly select = inject<ElementRef<HTMLSelectElement>>(ElementRef).nativeElement;
  private readonly documento = inject(DOCUMENT);

  private boton: HTMLButtonElement | null = null;
  private panel: HTMLDivElement | null = null;
  private buscador: HTMLInputElement | null = null;
  private lista: HTMLUListElement | null = null;
  private visibles: HTMLOptionElement[] = [];
  private resaltada = 0;
  private observador: MutationObserver | null = null;
  private ultimoTexto = '';
  private ultimoDeshabilitado: boolean | null = null;

  private readonly cerrarAfuera = (evento: Event): void => {
    const objetivo = evento.target as Node;
    if (!this.panel?.contains(objetivo) && !this.boton?.contains(objetivo)) {
      this.cerrar();
    }
  };
  private readonly reubicar = (evento?: Event): void => {
    if (evento && this.panel?.contains(evento.target as Node)) {
      return;
    }
    this.ubicarPanel();
  };

  ngOnInit(): void {
    this.revisar();
    // Las opciones suelen llegar después (vienen de la API): se vuelve a revisar cuando cambian
    this.observador = new MutationObserver(() => this.revisar());
    this.observador.observe(this.select, { childList: true, subtree: true });
  }

  /** [value] de Angular cambia el valor sin evento: el texto del botón se actualiza en cada revisión */
  ngDoCheck(): void {
    if (!this.boton) {
      return;
    }
    const texto = this.textoElegido();
    if (texto !== this.ultimoTexto) {
      this.ultimoTexto = texto;
      this.etiquetaBoton().textContent = texto;
      this.boton.classList.toggle('text-muted-foreground', !this.select.value);
    }
    if (this.select.disabled !== this.ultimoDeshabilitado) {
      this.ultimoDeshabilitado = this.select.disabled;
      this.boton.disabled = this.select.disabled;
    }
  }

  ngOnDestroy(): void {
    this.observador?.disconnect();
    this.cerrar();
    this.boton?.remove();
  }

  /** Pone el botón y, si la lista está abierta, la repinta con las opciones de ahora */
  private revisar(): void {
    if (!this.boton) {
      this.crearBoton();
    } else if (this.panel) {
      this.filtrar(this.buscador?.value ?? '');
    }
    this.ultimoTexto = '';
    this.ngDoCheck();
  }

  private crearBoton(): void {
    const boton = this.documento.createElement('button');
    boton.type = 'button';
    // Las mismas clases del select (ancho, alto, bordes) más las del aspecto de lista desplegable
    boton.className = `${this.select.className} nx-selector-buscable flex items-center text-left`;
    boton.setAttribute('aria-haspopup', 'listbox');
    boton.setAttribute('aria-expanded', 'false');
    const etiqueta = this.select.getAttribute('aria-label');
    if (etiqueta) {
      boton.setAttribute('aria-label', etiqueta);
    }
    const texto = this.documento.createElement('span');
    texto.className = 'min-w-0 flex-1 truncate';
    boton.append(texto);
    boton.addEventListener('click', () => (this.panel ? this.cerrar() : this.abrir()));
    boton.addEventListener('keydown', (evento) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(evento.key) && !this.panel) {
        evento.preventDefault();
        this.abrir();
      }
    });

    // Si un <label for> apunta al select, ahora enfoca el botón
    if (this.select.id) {
      this.documento.querySelectorAll(`label[for="${CSS.escape(this.select.id)}"]`).forEach((label) => {
        label.addEventListener('click', (evento) => {
          evento.preventDefault();
          boton.focus();
        });
      });
    }

    this.select.style.display = 'none';
    this.select.after(boton);
    this.boton = boton;
  }

  private etiquetaBoton(): HTMLSpanElement {
    return this.boton!.firstElementChild as HTMLSpanElement;
  }

  private textoElegido(): string {
    return this.select.selectedOptions[0]?.textContent?.trim() || this.select.options[0]?.textContent?.trim() || 'Seleccionar...';
  }

  private abrir(): void {
    if (!this.boton || this.select.disabled) {
      return;
    }
    const panel = this.documento.createElement('div');
    // Por encima de los modales (el overlay de Angular CDK usa z-index 1000)
    panel.className = 'fixed z-[1100] flex max-h-80 flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg outline-none';
    // El campo de búsqueda solo en las listas largas, o siempre si el select lo pide con data-buscador
    const conBuscador = this.select.options.length > OPCIONES_PARA_BUSCAR || this.select.hasAttribute('data-buscador');
    panel.innerHTML = `
      ${conBuscador ? `<div class="border-b p-2">
        <input type="text" class="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40" placeholder="Buscar..." aria-label="Buscar opción" autocomplete="off" />
      </div>` : ''}
      <ul class="min-h-0 flex-1 overflow-y-auto p-1" role="listbox"></ul>
    `;
    this.buscador = panel.querySelector('input');
    this.lista = panel.querySelector('ul');
    this.buscador?.addEventListener('input', () => this.filtrar(this.buscador!.value));
    if (!conBuscador) {
      panel.tabIndex = -1;
    }
    (this.buscador ?? panel).addEventListener('keydown', (evento) => this.teclas(evento as KeyboardEvent));
    this.lista!.addEventListener('mousedown', (evento) => evento.preventDefault());
    this.lista!.addEventListener('click', (evento) => {
      const item = (evento.target as HTMLElement).closest('li');
      if (item?.dataset['indice']) {
        this.elegir(this.visibles[Number(item.dataset['indice'])]);
      }
    });

    // Dentro de un modal, la lista va en el mismo panel del modal: así queda encima y el modal no lo
    // toma como un clic afuera
    (this.select.closest('.cdk-overlay-pane') ?? this.documento.body).append(panel);
    this.panel = panel;
    this.boton.setAttribute('aria-expanded', 'true');
    this.filtrar('');
    this.ubicarPanel();
    (this.buscador ?? panel).focus();

    this.documento.addEventListener('mousedown', this.cerrarAfuera, true);
    this.documento.defaultView?.addEventListener('scroll', this.reubicar, true);
    this.documento.defaultView?.addEventListener('resize', this.reubicar);
  }

  private cerrar(enfocarBoton = false): void {
    if (!this.panel) {
      return;
    }
    this.panel.remove();
    this.panel = this.buscador = this.lista = null;
    this.boton?.setAttribute('aria-expanded', 'false');
    this.documento.removeEventListener('mousedown', this.cerrarAfuera, true);
    this.documento.defaultView?.removeEventListener('scroll', this.reubicar, true);
    this.documento.defaultView?.removeEventListener('resize', this.reubicar);
    if (enfocarBoton) {
      this.boton?.focus();
    }
  }

  /** Debajo del botón, o encima si no cabe; al menos tan ancho como el botón */
  private ubicarPanel(): void {
    if (!this.panel || !this.boton) {
      return;
    }
    const caja = this.boton.getBoundingClientRect();
    const alto = this.documento.defaultView?.innerHeight ?? 0;
    const ancho = Math.max(caja.width, this.buscador ? 240 : 160);
    const espacioAbajo = alto - caja.bottom;
    this.panel.style.width = `${ancho}px`;
    this.panel.style.left = `${Math.min(caja.left, (this.documento.defaultView?.innerWidth ?? ancho) - ancho - 8)}px`;
    const necesario = Math.min(this.panel.scrollHeight, 240);
    const haciaArriba = espacioAbajo < necesario && caja.top > espacioAbajo;
    if (haciaArriba) {
      this.panel.style.top = '';
      this.panel.style.bottom = `${alto - caja.top + 4}px`;
    } else {
      this.panel.style.bottom = '';
      this.panel.style.top = `${caja.bottom + 4}px`;
    }
    // Nunca más alto que el espacio que queda hacia donde abre (en el celular el panel no se corta)
    this.panel.style.maxHeight = `${Math.min(320, (haciaArriba ? caja.top : espacioAbajo) - 12)}px`;
  }

  private filtrar(texto: string): void {
    if (!this.lista) {
      return;
    }
    const buscado = normalizar(texto.trim());
    this.visibles = Array.from(this.select.options).filter(
      (opcion) => !opcion.disabled && (!buscado || (opcion.value !== '' && normalizar(opcion.textContent ?? '').includes(buscado))),
    );
    const elegida = this.visibles.findIndex((opcion) => opcion.selected && opcion.value === this.select.value);
    this.resaltada = buscado ? 0 : Math.max(elegida, 0);
    this.pintarLista();
  }

  private pintarLista(): void {
    if (!this.lista) {
      return;
    }
    this.lista.replaceChildren();
    if (this.visibles.length === 0) {
      const vacio = this.documento.createElement('li');
      vacio.className = 'px-2 py-6 text-center text-sm text-muted-foreground';
      vacio.textContent = 'Sin resultados.';
      this.lista.append(vacio);

      return;
    }
    this.visibles.forEach((opcion, indice) => {
      const item = this.documento.createElement('li');
      const elegida = opcion.value === this.select.value && opcion.selected;
      item.dataset['indice'] = String(indice);
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(elegida));
      item.className = `flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${indice === this.resaltada ? 'bg-accent text-accent-foreground' : ''} ${elegida ? 'font-medium' : ''} ${opcion.value === '' ? 'text-muted-foreground' : ''}`;
      const texto = this.documento.createElement('span');
      texto.className = 'min-w-0 flex-1 truncate';
      texto.textContent = opcion.textContent?.trim() ?? '';
      item.append(texto);
      if (elegida) {
        item.insertAdjacentHTML(
          'beforeend',
          '<svg class="size-4 shrink-0 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
        );
      }
      this.lista!.append(item);
    });
    this.lista.children[this.resaltada]?.scrollIntoView?.({ block: 'nearest' });
  }

  private teclas(evento: KeyboardEvent): void {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      const paso = evento.key === 'ArrowDown' ? 1 : -1;
      this.resaltada = Math.min(Math.max(this.resaltada + paso, 0), this.visibles.length - 1);
      this.pintarLista();
    } else if (evento.key === 'Enter') {
      evento.preventDefault();
      const opcion = this.visibles[this.resaltada];
      if (opcion) {
        this.elegir(opcion);
      }
    } else if (evento.key === 'Escape') {
      evento.preventDefault();
      this.cerrar(true);
    } else if (evento.key === 'Tab') {
      this.cerrar();
    }
  }

  private elegir(opcion: HTMLOptionElement): void {
    this.select.value = opcion.value;
    opcion.selected = true;
    this.select.dispatchEvent(new Event('input', { bubbles: true }));
    this.select.dispatchEvent(new Event('change', { bubbles: true }));
    this.cerrar(true);
    this.ultimoTexto = '';
    this.ngDoCheck();
  }
}
