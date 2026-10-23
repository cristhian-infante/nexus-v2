import { Component, inject, input, model, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ApiService } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';

/** Persona activa encontrada por DNI o nombre (GET /api/organizacion/personas/buscar) */
export interface PersonaEncontrada {
  id: number;
  nombre: string;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  correo: string | null;
  empresa: string | null;
  sede: string | null;
  cargo: string | null;
}

/** Busca una persona activa por DNI o nombre y la deja elegida (para asignar o vender). */
@Component({
  selector: 'nx-buscar-persona',
  imports: [HlmButtonImports, HlmInputImports],
  template: `
    @if (elegida(); as p) {
      <div class="flex items-start justify-between gap-3 rounded-md border bg-muted/40 p-3">
        <div class="min-w-0">
          <p class="font-medium">{{ p.nombre }}</p>
          <p class="text-sm text-muted-foreground">{{ p.tipoDocumento ?? 'DNI' }} {{ p.numeroDocumento ?? '—' }} · {{ p.cargo ?? 'Sin cargo' }}</p>
          <p class="text-xs text-muted-foreground">{{ p.empresa ?? 'Sin empresa' }} · {{ p.sede ?? 'Sin sede' }}</p>
        </div>
        <button hlmBtn type="button" size="sm" variant="ghost" (click)="elegida.set(null)">Cambiar</button>
      </div>
    } @else {
      <div class="space-y-2">
        <input hlmInput class="w-full" [id]="idEntrada()" placeholder="DNI o nombre de la persona..." [value]="texto()" (input)="buscar($any($event.target).value)" />
        @if (buscando()) {
          <p class="text-xs text-muted-foreground">Buscando...</p>
        } @else if (texto().trim().length >= 2 && resultados().length === 0) {
          <p class="text-xs text-muted-foreground">No hay personas activas con ese DNI o nombre.</p>
        }
        @if (resultados().length > 0) {
          <ul class="max-h-60 divide-y overflow-auto rounded-md border">
            @for (p of resultados(); track p.id) {
              <li>
                <button type="button" class="w-full px-3 py-2 text-left text-sm hover:bg-muted" (click)="elegir(p)">
                  <span class="font-medium">{{ p.nombre }}</span>
                  <span class="text-muted-foreground"> · {{ p.numeroDocumento ?? 'sin documento' }} · {{ p.empresa ?? '' }}</span>
                </button>
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class BuscarPersona {
  private readonly http = inject(ApiService);

  readonly elegida = model<PersonaEncontrada | null>(null);
  readonly idEntrada = input('persona');

  readonly texto = signal('');
  readonly resultados = signal<PersonaEncontrada[]>([]);
  readonly buscando = signal(false);
  private espera?: ReturnType<typeof setTimeout>;
  private pedido = 0;

  buscar(texto: string): void {
    this.texto.set(texto);
    clearTimeout(this.espera);
    if (texto.trim().length < 2) {
      this.resultados.set([]);
      return;
    }
    this.espera = setTimeout(() => this.traer(texto.trim()), 300);
  }

  elegir(persona: PersonaEncontrada): void {
    this.elegida.set(persona);
    this.resultados.set([]);
    this.texto.set('');
  }

  private async traer(texto: string): Promise<void> {
    const pedido = ++this.pedido;
    this.buscando.set(true);
    try {
      const resultados = await this.http.get<PersonaEncontrada[]>('/api/organizacion/personas/buscar', { texto });
      if (pedido === this.pedido) {
        this.resultados.set(resultados);
      }
    } catch (error) {
      avisos.error(error);
    } finally {
      if (pedido === this.pedido) {
        this.buscando.set(false);
      }
    }
  }
}
