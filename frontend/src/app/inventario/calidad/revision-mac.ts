import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { ESTADOS, EstadoEquipo, formatearMac } from '../equipos/equipos.modelo';

type CampoMac = 'macWifi' | 'macEthernet';

interface ProblemaMac {
  campo: CampoMac;
  tipo: 'incompleta' | 'duplicada';
  con: string[];
}

export interface EquipoConProblemaMac {
  id: number;
  etiqueta: string;
  estado: EstadoEquipo;
  tipoActivo: string | null;
  modelo: string | null;
  macWifi: string | null;
  macEthernet: string | null;
  problemas: ProblemaMac[];
}

const NOMBRES: Record<CampoMac, string> = { macWifi: 'MAC WiFi', macEthernet: 'MAC Ethernet' };

/** Un equipo de la revisión, con sus dos MAC editables y su botón de guardar. */
@Component({
  selector: 'nx-fila-revision-mac',
  imports: [Ver, HlmButtonImports, HlmInputImports, HlmLabelImports],
  template: `
    <form class="grid gap-4 rounded-xl border bg-card shadow-xs p-4 lg:grid-cols-[minmax(0,14rem)_1fr_1fr_auto] lg:items-start" (submit)="$event.preventDefault(); guardar()">
      <div class="space-y-1">
        <a class="font-mono font-semibold hover:underline" nxVer="equipo" [nxVerId]="equipo().etiqueta">{{ equipo().etiqueta }}</a>
        <p class="text-xs text-muted-foreground">{{ descripcion() }}</p>
        <span class="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold" [class]="estados[equipo().estado].clase">
          {{ estados[equipo().estado].nombre }}
        </span>
      </div>

      @for (campo of campos; track campo) {
        <div class="space-y-1.5">
          <label hlmLabel [for]="campo + equipo().id">{{ nombres[campo] }}</label>
          <input
            hlmInput
            #entrada
            class="w-full font-mono"
            maxlength="17"
            placeholder="AA:BB:CC:DD:EE:FF"
            [id]="campo + equipo().id"
            [class.border-amber-400]="problemasDe(campo).length > 0"
            [class.border-destructive]="errores()[campo]"
            [value]="valores()[campo]"
            (input)="escribir(campo, entrada)"
          />
          @for (problema of problemasDe(campo); track problema.tipo) {
            <p class="text-xs text-amber-700 dark:text-amber-400"><svg class="inline size-3.5 -translate-y-px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg> <span>{{ textoProblema(problema) }}</span></p>
          }
          @if (errores()[campo]) {
            <p class="text-xs text-destructive">{{ errores()[campo] }}</p>
          }
        </div>
      }

      <button hlmBtn type="submit" class="lg:mt-6" [disabled]="guardando() || !cambio()">{{ guardando() ? 'Guardando…' : 'Guardar' }}</button>
    </form>
  `,
})
export class FilaRevisionMac {
  private readonly http = inject(ApiService);

  readonly equipo = input.required<EquipoConProblemaMac>();
  readonly corregido = output<void>();

  protected readonly estados = ESTADOS;
  protected readonly nombres = NOMBRES;
  protected readonly campos: CampoMac[] = ['macWifi', 'macEthernet'];

  readonly editadas = signal<Partial<Record<CampoMac, string>>>({});
  readonly errores = signal<Partial<Record<CampoMac, string>>>({});
  readonly guardando = signal(false);

  readonly valores = computed<Record<CampoMac, string>>(() => ({
    macWifi: this.editadas().macWifi ?? this.equipo().macWifi ?? '',
    macEthernet: this.editadas().macEthernet ?? this.equipo().macEthernet ?? '',
  }));
  readonly cambio = computed(() => this.valores().macWifi !== (this.equipo().macWifi ?? '') || this.valores().macEthernet !== (this.equipo().macEthernet ?? ''));
  readonly descripcion = computed(() => [this.equipo().tipoActivo, this.equipo().modelo].filter(Boolean).join(' · ') || 'Sin tipo ni modelo');

  problemasDe(campo: CampoMac): ProblemaMac[] {
    return this.equipo().problemas.filter((p) => p.campo === campo);
  }

  textoProblema(problema: ProblemaMac): string {
    return problema.tipo === 'incompleta' ? 'Incompleta: no tiene 12 caracteres hexadecimales' : `Repetida en ${problema.con.join(', ')}`;
  }

  escribir(campo: CampoMac, entrada: HTMLInputElement): void {
    const formateada = formatearMac(entrada.value);
    entrada.value = formateada;
    this.editadas.update((editadas) => ({ ...editadas, [campo]: formateada }));
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});

    try {
      await this.http.patch(`/api/inventario/equipos/${encodeURIComponent(this.equipo().etiqueta)}/mac`, this.valores());
      avisos.exito(`MAC de ${this.equipo().etiqueta} actualizada.`);
      this.corregido.emit();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}

/** Equipos con la MAC incompleta o repetida entre equipos, y su corrección en la misma fila (como v1). */
@Component({
  selector: 'nx-revision-mac',
  imports: [RouterLink, HlmButtonImports, FilaRevisionMac],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Revisión de MAC</h1>
        <p class="text-sm text-muted-foreground">Equipos con la MAC incompleta o repetida en otro equipo. Al guardar una corrección, el equipo sale de la lista.</p>
      </div>

      @if (equipos() === null) {
        <div class="h-24 animate-pulse rounded-lg bg-muted"></div>
      } @else if (equipos()!.length === 0) {
        <div class="flex flex-col items-center gap-2 rounded-xl border bg-card shadow-xs p-10 text-center">
          <p class="font-semibold"><svg class="inline size-4 -translate-y-px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg> <span>Todas las MAC están correctas</span></p>
          <p class="text-sm text-muted-foreground">No hay MAC incompletas ni repetidas entre equipos.</p>
          <a hlmBtn variant="outline" class="mt-2" routerLink="/inventario/equipos">Volver a equipos</a>
        </div>
      } @else {
        <p class="text-sm font-medium text-amber-700 dark:text-amber-400">
          {{ equipos()!.length === 1 ? '1 equipo por corregir' : equipos()!.length + ' equipos por corregir' }}
        </p>
        <div class="space-y-3">
          @for (equipo of equipos(); track equipo.id + '-' + equipo.macWifi + '-' + equipo.macEthernet) {
            <nx-fila-revision-mac [equipo]="equipo" (corregido)="cargar()" />
          }
        </div>
      }
    </div>
  `,
})
export class RevisionMac implements OnInit {
  private readonly http = inject(ApiService);

  readonly equipos = signal<EquipoConProblemaMac[] | null>(null);

  ngOnInit(): void {
    this.cargar();
  }

  async cargar(): Promise<void> {
    try {
      this.equipos.set(await this.http.get<EquipoConProblemaMac[]>('/api/inventario/equipos/revision-mac'));
    } catch (error) {
      avisos.error(error);
    }
  }
}
