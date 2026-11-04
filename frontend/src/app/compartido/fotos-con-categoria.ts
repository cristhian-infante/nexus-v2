import { Component, OnDestroy, computed, input, model } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { SelectorBuscable } from './selector-buscable';
import { TomarFoto } from './tomar-foto';

/** Una foto elegida para un acta, con su categoría y una nota */
export interface FotoElegida {
  archivo: File;
  categoria: string;
  nota: string;
  vistaPrevia: string;
}

export const CATEGORIAS_FOTO: Record<string, string> = {
  FRONTAL: 'Frontal',
  TRASERA: 'Trasera',
  LATERAL: 'Lateral',
  TECLADO: 'Teclado',
  PANTALLA: 'Pantalla',
  NUMERO_SERIE: 'N° de serie',
  DEFECTO: 'Defecto',
  OTRO: 'Otro',
};

const MAXIMO_FOTOS = 16;
const MAXIMO_MB = 10;
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/** Agrega al envío las fotos con su categoría y nota en el mismo orden (lo que espera la API). */
export function agregarFotos(datos: FormData, fotos: FotoElegida[]): void {
  for (const foto of fotos) {
    datos.append('fotos', foto.archivo);
    datos.append('categorias', foto.categoria);
    datos.append('notas', foto.nota);
  }
}

/** Fotos de evidencia de una asignación o devolución (hasta 16, con categoría y nota cada una). */
@Component({
  selector: 'nx-fotos-con-categoria',
  imports: [TomarFoto, SelectorBuscable, HlmButtonImports],
  template: `
    <div class="space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm hover:bg-muted">
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif" class="hidden" (change)="agregar($any($event.target))" />
          + Agregar fotos <span class="text-muted-foreground">({{ fotos().length }}/{{ maximo() }})</span>
        </label>
        <nx-tomar-foto [deshabilitado]="fotos().length >= maximo()" (foto)="agregarArchivos([$event])" />
      </div>
      @if (error) {
        <p class="text-sm text-destructive">{{ error }}</p>
      }
      @if (errorServidor()) {
        <p class="text-sm text-destructive">{{ errorServidor() }}</p>
      }
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        @for (foto of fotos(); track foto.vistaPrevia; let i = $index) {
          <div class="flex gap-2 rounded-md border p-2">
            <img [src]="foto.vistaPrevia" alt="" class="size-20 shrink-0 rounded object-cover" />
            <div class="min-w-0 flex-1 space-y-1">
              <select class="h-8 w-full rounded-md border bg-background px-1 text-sm" [value]="foto.categoria" (change)="cambiar(i, 'categoria', $any($event.target).value)">
                @for (c of categorias; track c[0]) {
                  <option [value]="c[0]" [selected]="c[0] === foto.categoria">{{ c[1] }}</option>
                }
              </select>
              <input class="h-8 w-full rounded-md border bg-background px-2 text-sm" maxlength="500" placeholder="Nota (opcional)" [value]="foto.nota" (input)="cambiar(i, 'nota', $any($event.target).value)" />
              <button hlmBtn type="button" size="sm" variant="ghost" class="h-6 px-1 text-xs text-destructive" (click)="quitar(i)">Quitar</button>
            </div>
          </div>
        }
      </div>
    </div>
  `,
})
export class FotosConCategoria implements OnDestroy {
  readonly fotos = model<FotoElegida[]>([]);
  readonly errorServidor = input<string | undefined>(undefined);
  /** Fotos que ya tiene el acta (al editarla): cuentan para el máximo */
  readonly existentes = input(0);

  protected readonly categorias = Object.entries(CATEGORIAS_FOTO);
  protected readonly maximo = computed(() => Math.max(0, MAXIMO_FOTOS - this.existentes()));
  protected error = '';

  agregar(entrada: HTMLInputElement): void {
    const nuevas = Array.from(entrada.files ?? []);
    entrada.value = '';
    this.agregarArchivos(nuevas);
  }

  /** Las elegidas o la tomada con la cámara */
  agregarArchivos(nuevas: File[]): void {
    const invalida = nuevas.find((a) => (a.type && !TIPOS.includes(a.type)) || a.size > MAXIMO_MB * 1024 * 1024);
    if (invalida) {
      this.error = `${invalida.name}: debe ser JPG, PNG, WEBP o HEIC de hasta ${MAXIMO_MB} MB.`;
      return;
    }
    if (this.fotos().length + nuevas.length > this.maximo()) {
      this.error = `El acta puede tener como máximo ${MAXIMO_FOTOS} fotos.`;
      return;
    }
    this.error = '';
    this.fotos.update((fotos) => [
      ...fotos,
      ...nuevas.map((archivo) => ({ archivo, categoria: 'FRONTAL', nota: '', vistaPrevia: URL.createObjectURL(archivo) })),
    ]);
  }

  cambiar(indice: number, campo: 'categoria' | 'nota', valor: string): void {
    this.fotos.update((fotos) => fotos.map((foto, i) => (i === indice ? { ...foto, [campo]: valor } : foto)));
  }

  quitar(indice: number): void {
    URL.revokeObjectURL(this.fotos()[indice].vistaPrevia);
    this.fotos.update((fotos) => fotos.filter((_, i) => i !== indice));
  }

  ngOnDestroy(): void {
    this.fotos().forEach((foto) => URL.revokeObjectURL(foto.vistaPrevia));
  }
}
