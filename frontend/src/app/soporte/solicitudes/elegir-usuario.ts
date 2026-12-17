import { Component, ElementRef, HostListener, computed, inject, input, model, signal } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';

/** Un usuario que se puede elegir */
export interface Usuario {
  id: number;
  nombre: string;
  correo: string | null;
}

/** Elige a una persona entre los usuarios activos, con búsqueda por nombre o correo (hay cientos). */
@Component({
  selector: 'nx-elegir-usuario',
  imports: [HlmInputImports],
  template: `
    <div class="relative">
      <button
        type="button"
        class="flex h-9 w-full items-center justify-between rounded-md border bg-background px-3 text-left text-sm hover:bg-muted"
        (click)="abierto.set(!abierto())"
      >
        <span class="truncate" [class.text-muted-foreground]="!elegido()">{{
          elegido()?.nombre ?? placeholder()
        }}</span>
        <span class="text-muted-foreground">▾</span>
      </button>
      @if (abierto()) {
        <div class="absolute z-30 mt-1 w-full rounded-md border bg-popover p-2 shadow-md">
          <!-- Sin ngModel: este selector vive dentro del formulario del área y un ngModel sin name lo deja sin filtrar -->
          <input
            hlmInput
            class="mb-2 h-8 w-full"
            placeholder="Buscar por nombre o correo..."
            [value]="texto()"
            (input)="texto.set($any($event.target).value)"
          />
          <ul class="max-h-60 overflow-y-auto">
            <li>
              <button
                type="button"
                class="w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted"
                (click)="elegir(null)"
              >
                Sin asignar
              </button>
            </li>
            @for (u of visibles(); track u.id) {
              <li>
                <button
                  type="button"
                  class="w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                  [class.bg-muted]="u.id === valor()"
                  (click)="elegir(u.id)"
                >
                  <p class="truncate text-sm">{{ u.nombre }}</p>
                  <p class="truncate text-xs text-muted-foreground">{{ u.correo }}</p>
                </button>
              </li>
            } @empty {
              <li class="px-2 py-1.5 text-sm text-muted-foreground">Nadie coincide.</li>
            }
          </ul>
        </div>
      }
    </div>
  `,
})
export class ElegirUsuario {
  readonly usuarios = input.required<Usuario[]>();
  readonly valor = model<number | null>(null);
  readonly placeholder = input('');

  readonly abierto = signal(false);
  readonly texto = signal('');
  readonly elegido = computed(() => this.usuarios().find((u) => u.id === this.valor()));
  readonly visibles = computed(() => {
    const texto = this.texto().toLowerCase();
    return this.usuarios()
      .filter((u) => `${u.nombre} ${u.correo ?? ''}`.toLowerCase().includes(texto))
      .slice(0, 100);
  });

  private readonly elemento = inject(ElementRef);

  elegir(id: number | null): void {
    this.valor.set(id);
    this.abierto.set(false);
    this.texto.set('');
  }

  /** Se cierra al hacer clic fuera */
  @HostListener('document:click', ['$event'])
  cerrarAfuera(evento: MouseEvent): void {
    if (!this.elemento.nativeElement.contains(evento.target)) {
      this.abierto.set(false);
    }
  }
}
