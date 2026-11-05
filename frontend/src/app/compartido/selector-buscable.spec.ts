import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SelectorBuscable } from './selector-buscable';

const SEDES = ['Lima', 'Paita', 'Callao', 'Chimbote', 'Ilo', 'Piura', 'Sullana', 'Tumbes', 'Perú Norte'];

@Component({
  imports: [SelectorBuscable],
  template: `
    <select id="sede" [value]="sede()" (change)="sede.set($any($event.target).value)">
      <option value="">Seleccionar...</option>
      @for (nombre of opciones(); track nombre) {
        <option [value]="nombre">{{ nombre }}</option>
      }
    </select>
  `,
})
class Formulario {
  readonly opciones = signal<string[]>([]);
  readonly sede = signal('');
}

describe('SelectorBuscable', () => {
  function crear(opciones: string[]) {
    const fixture = TestBed.createComponent(Formulario);
    fixture.componentInstance.opciones.set(opciones);
    fixture.detectChanges();
    const raiz = fixture.nativeElement as HTMLElement;

    return { fixture, select: raiz.querySelector('select')!, boton: () => raiz.querySelector<HTMLButtonElement>('.nx-selector-buscable') };
  }

  afterEach(() => document.body.querySelectorAll('[role=listbox]').forEach((lista) => lista.parentElement?.remove()));

  it('con pocas opciones también usa la lista con estilo, sin buscador, y se maneja con el teclado', async () => {
    const { fixture, select, boton } = crear(['Lima', 'Paita']);
    await new Promise((listo) => setTimeout(listo));

    expect(select.style.display).toBe('none');
    boton()!.click();
    expect(document.body.querySelector('input[aria-label="Buscar opción"]')).toBeNull();
    const opciones = [...document.body.querySelectorAll('[role=option]')].map((item) => item.textContent?.trim());
    expect(opciones).toEqual(['Seleccionar...', 'Lima', 'Paita']);

    const panel = document.body.querySelector('[role=listbox]')!.parentElement!;
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.sede()).toBe('Lima');
    expect(document.body.querySelector('[role=listbox]')).toBeNull();
  });

  it('con muchas opciones busca sin tildes y al elegir dispara change', async () => {
    const { fixture, select, boton } = crear(SEDES);
    // Las opciones llegan después de crear el select: el buscador aparece cuando las detecta
    await new Promise((listo) => setTimeout(listo));

    expect(select.style.display).toBe('none');
    expect(boton()!.textContent?.trim()).toBe('Seleccionar...');

    boton()!.click();
    const buscador = document.body.querySelector<HTMLInputElement>('input[aria-label="Buscar opción"]')!;
    buscador.value = 'peru';
    buscador.dispatchEvent(new Event('input'));
    const resultados = [...document.body.querySelectorAll('[role=option]')].map((item) => item.textContent?.trim());
    expect(resultados).toEqual(['Perú Norte']);

    buscador.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.sede()).toBe('Perú Norte');
    expect(boton()!.textContent?.trim()).toBe('Perú Norte');
    expect(document.body.querySelector('[role=listbox]')).toBeNull();
  });

  it('dentro de un modal, la lista se abre en el mismo panel del modal (si no, queda detrás)', async () => {
    const { fixture, boton } = crear(SEDES);
    await new Promise((listo) => setTimeout(listo));
    // Simula el panel del overlay de Angular CDK que envuelve a un modal
    const panelDelModal = document.createElement('div');
    panelDelModal.className = 'cdk-overlay-pane';
    document.body.append(panelDelModal);
    panelDelModal.append(fixture.nativeElement as HTMLElement);

    boton()!.click();

    expect(panelDelModal.querySelector('[role=listbox]')).not.toBeNull();
    panelDelModal.remove();
  });

  it('el texto del botón sigue al valor que pone Angular con [value]', async () => {
    const { fixture, boton } = crear(SEDES);
    await new Promise((listo) => setTimeout(listo));

    fixture.componentInstance.sede.set('Callao');
    fixture.detectChanges();

    expect(boton()!.textContent?.trim()).toBe('Callao');
  });
});
