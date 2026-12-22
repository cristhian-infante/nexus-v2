import { DecimalPipe } from '@angular/common';
import { Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { simboloMoneda } from '../catalogos/planes-linea';
import { Linea, LineaElegida, MAXIMO_LINEAS_POR_EQUIPO, OpcionLinea, numeroLegible } from './lineas.modelo';

/**
 * Las líneas que se entregan con un celular, tablet o módem. Propone las que ya están en el equipo; para otra,
 * se escribe el número y se ve cómo está: libre, con el chip en otro equipo (se mueve, previa confirmación), de
 * otra persona (solo forzando, con permiso y motivo) o no disponible.
 */
@Component({
  selector: 'nx-elegir-lineas',
  imports: [DecimalPipe, HlmButtonImports, HlmInputImports],
  template: `
    <div class="space-y-3">
      @for (elegida of elegidas(); track elegida.opcion.id) {
        <div class="rounded-lg border p-3" [class.border-amber-500]="elegida.forzar">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="font-medium tabular-nums">{{ legible(elegida.opcion.numero) }}</p>
              <p class="text-xs text-muted-foreground">
                {{ elegida.opcion.operador }} · {{ elegida.opcion.plan }} · {{ simbolo(elegida.opcion.moneda) }} {{ elegida.opcion.cargo | number: '1.2-2' }}
              </p>
              @if (elegida.opcion.situacion === 'EN_OTRO_EQUIPO') {
                <p class="mt-1 text-xs text-amber-700 dark:text-amber-400">El chip sale del equipo {{ elegida.opcion.equipo }} y pasa a este.</p>
              }
            </div>
            <button hlmBtn type="button" size="sm" variant="ghost" (click)="quitar(elegida.opcion.id)" [attr.aria-label]="'Quitar la línea ' + elegida.opcion.numero">Quitar</button>
          </div>
          @if (elegida.forzar) {
            <div class="mt-3 space-y-1.5 rounded-md bg-amber-50 p-3 text-sm dark:bg-amber-950/40">
              <p>
                La tiene <strong>{{ elegida.opcion.persona }}</strong>{{ elegida.opcion.equipo ? ' en el equipo ' + elegida.opcion.equipo : '' }}.
                Se cerrará su asignación como <strong>forzada</strong>.
              </p>
              <label class="block text-xs font-medium" [for]="'motivo-' + elegida.opcion.id">Motivo (obligatorio)</label>
              <input hlmInput class="w-full" [id]="'motivo-' + elegida.opcion.id" placeholder="Ej. dejó la empresa y no devolvió el chip"
                     [value]="elegida.motivoForzar" (input)="cambiarMotivo(elegida.opcion.id, $any($event.target).value)" />
            </div>
          }
        </div>
      }

      @if (elegidas().length === 0) {
        <p class="text-sm text-muted-foreground">Sin línea: el equipo se entrega sin chip{{ habiaEnElEquipo() ? ' (la que tenía sale del equipo)' : '' }}.</p>
      }

      @if (elegidas().length < maximo) {
        <div class="relative">
          <label class="mb-1.5 block text-sm font-medium" for="buscarLinea">{{ elegidas().length ? 'Agregar otra línea (doble SIM)' : 'Agregar una línea' }}</label>
          <input hlmInput id="buscarLinea" class="w-full" inputmode="numeric" placeholder="Escribe el número..." autocomplete="off"
                 [value]="texto()" (input)="buscar($any($event.target).value)" (focus)="buscar(texto())" />
          @if (resultados().length) {
            <ul class="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md" role="listbox">
              @for (opcion of resultados(); track opcion.id) {
                <li>
                  <button type="button" class="flex w-full items-start justify-between gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                          [disabled]="opcion.situacion === 'NO_DISPONIBLE'" (click)="elegir(opcion)">
                    <span class="min-w-0">
                      <span class="font-medium tabular-nums">{{ legible(opcion.numero) }}</span>
                      <span class="block truncate text-xs text-muted-foreground">{{ opcion.operador }} · {{ opcion.plan }}</span>
                    </span>
                    <span class="shrink-0 rounded px-1.5 py-0.5 text-xs" [class]="claseSituacion(opcion)">{{ textoSituacion(opcion) }}</span>
                  </button>
                </li>
              }
            </ul>
          }
          @if (texto().length >= 3 && !buscando() && resultados().length === 0) {
            <p class="mt-1 text-xs text-muted-foreground">No hay líneas con ese número.</p>
          }
        </div>
      }
    </div>
  `,
})
export class ElegirLineas {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);

  /** El equipo que se entrega: sus líneas vienen propuestas */
  readonly equipoId = input<number | null>(null);
  /** A quién se entrega: una línea que ya es suya no necesita forzarse */
  readonly personaId = input<number | null>(null);
  readonly elegidas = model<LineaElegida[]>([]);

  protected readonly maximo = MAXIMO_LINEAS_POR_EQUIPO;
  protected readonly simbolo = simboloMoneda;
  protected readonly legible = numeroLegible;

  readonly texto = signal('');
  readonly resultados = signal<OpcionLinea[]>([]);
  readonly buscando = signal(false);
  readonly habiaEnElEquipo = signal(false);
  private espera?: ReturnType<typeof setTimeout>;
  private pedido = 0;

  constructor() {
    // Al elegir el equipo, sus líneas quedan propuestas
    effect(() => {
      const equipo = this.equipoId();
      untracked(() => this.proponerDelEquipo(equipo));
    });
  }

  private async proponerDelEquipo(equipo: number | null): Promise<void> {
    this.elegidas.set([]);
    this.habiaEnElEquipo.set(false);
    this.texto.set('');
    this.resultados.set([]);
    if (!equipo) {
      return;
    }
    try {
      const lineas = await this.http.get<Linea[]>(`/api/inventario/lineas/del-equipo/${equipo}`);
      if (equipo !== this.equipoId()) {
        return;
      }
      this.habiaEnElEquipo.set(lineas.length > 0);
      this.elegidas.set(
        lineas
          .filter((l) => l.estado === 'DISPONIBLE')
          .slice(0, this.maximo)
          .map((l) => ({ opcion: this.comoOpcion(l), forzar: false, motivoForzar: '' })),
      );
    } catch (error) {
      avisos.error(error);
    }
  }

  private comoOpcion(l: Linea): OpcionLinea {
    return {
      id: l.id,
      numero: l.numero,
      operador: l.operador,
      plan: l.plan,
      cargo: l.cargo,
      moneda: l.moneda,
      estado: l.estado,
      situacion: l.estado === 'ASIGNADA' ? 'ASIGNADA' : 'LIBRE',
      equipoId: l.equipoId,
      equipo: l.equipo,
      equipoEstado: null,
      personaId: l.personaId,
      persona: l.persona,
      personaDesde: null,
    };
  }

  buscar(texto: string): void {
    this.texto.set(texto);
    clearTimeout(this.espera);
    if (texto.replace(/\D/g, '').length < 3) {
      this.resultados.set([]);
      return;
    }
    this.espera = setTimeout(() => this.traer(texto), 250);
  }

  private async traer(texto: string): Promise<void> {
    const pedido = ++this.pedido;
    this.buscando.set(true);
    try {
      const opciones = await this.http.get<OpcionLinea[]>('/api/inventario/lineas/para-asignar', { numero: texto, equipoId: this.equipoId(), personaId: this.personaId() });
      if (pedido === this.pedido) {
        const elegidas = new Set(this.elegidas().map((e) => e.opcion.id));
        this.resultados.set(opciones.filter((o) => !elegidas.has(o.id)));
      }
    } catch (error) {
      avisos.error(error);
    } finally {
      if (pedido === this.pedido) {
        this.buscando.set(false);
      }
    }
  }

  /** La tiene otra persona (no la que recibe el equipo) */
  private deOtraPersona(opcion: OpcionLinea): boolean {
    return opcion.situacion === 'ASIGNADA' && opcion.personaId !== this.personaId();
  }

  textoSituacion(opcion: OpcionLinea): string {
    switch (opcion.situacion) {
      case 'LIBRE':
        return opcion.estado === 'RESERVADA' ? 'Reservada para esta persona' : 'Disponible';
      case 'EN_OTRO_EQUIPO':
        return `En ${opcion.equipo}`;
      case 'ASIGNADA':
        return this.deOtraPersona(opcion) ? `La tiene ${opcion.persona}` : 'Ya es suya';
      default:
        if (opcion.estado === 'RESERVADA') {
          return 'Reservada para otra persona';
        }
        return opcion.estado === 'POR_TRASLADAR' ? 'Por trasladar' : 'Suspendida';
    }
  }

  claseSituacion(opcion: OpcionLinea): string {
    switch (opcion.situacion) {
      case 'LIBRE':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
      case 'EN_OTRO_EQUIPO':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
      case 'ASIGNADA':
        return this.deOtraPersona(opcion)
          ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
          : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300';
      default:
        return 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';
    }
  }

  async elegir(opcion: OpcionLinea): Promise<void> {
    let forzar = false;
    if (opcion.situacion === 'EN_OTRO_EQUIPO') {
      const mover = await this.confirmacion.pedir({
        titulo: 'Mover el chip',
        mensaje: `La línea ${numeroLegible(opcion.numero)} está en el equipo ${opcion.equipo}${opcion.equipoEstado ? ' (' + opcion.equipoEstado.toLowerCase() + ')' : ''}. ¿La pasas a este equipo?`,
        textoConfirmar: 'Mover el chip',
      });
      if (!mover) {
        return;
      }
    } else if (this.deOtraPersona(opcion)) {
      if (!this.sesion.puede('inventario.lineas.forzar')) {
        avisos.error(`La línea ${numeroLegible(opcion.numero)} la tiene ${opcion.persona}. Pide que la devuelvan o que alguien con permiso fuerce la asignación.`);
        return;
      }
      forzar = await this.confirmacion.pedir({
        titulo: 'Forzar la asignación',
        mensaje: `La línea ${numeroLegible(opcion.numero)} la tiene ${opcion.persona}${opcion.equipo ? ' en el equipo ' + opcion.equipo : ''}. Si la fuerzas, su asignación se cierra sin devolución y queda registrado con el motivo que indiques.`,
        textoConfirmar: 'Forzar',
        peligroso: true,
      });
      if (!forzar) {
        return;
      }
    }
    this.elegidas.update((lista) => [...lista, { opcion, forzar, motivoForzar: '' }]);
    this.texto.set('');
    this.resultados.set([]);
  }

  quitar(id: number): void {
    this.elegidas.update((lista) => lista.filter((e) => e.opcion.id !== id));
  }

  cambiarMotivo(id: number, motivo: string): void {
    this.elegidas.update((lista) => lista.map((e) => (e.opcion.id === id ? { ...e, motivoForzar: motivo } : e)));
  }
}
