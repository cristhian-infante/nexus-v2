import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBatteryCharging,
  lucideCircleCheck,
  lucideComputer,
  lucideCopy,
  lucideFileText,
  lucideHeadset,
  lucideLaptop,
  lucideMonitor,
  lucideMouse,
  lucideNetwork,
  lucidePackage,
  lucidePhone,
  lucidePrinter,
  lucideProjector,
  lucideRouter,
  lucideServer,
  lucideSmartphone,
  lucideTablet,
  lucideTriangleAlert,
  lucideWrench,
} from '@ng-icons/lucide';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';

/** Un equipo a cargo de quien mira el dashboard (MiEquipo de Panel) */
export interface MiEquipo {
  asignacionId: number;
  etiqueta: string;
  tipo: string | null;
  fabricante: string | null;
  modelo: string | null;
  numeroSerie: string | null;
  desde: string;
  /** LAP, PC, TLF, TBL, IMP… */
  abreviaturaTipo: string | null;
  categoria: 'COMPUTO' | 'MOVIL' | 'CONECTIVIDAD' | 'PERIFERICO' | null;
  nombrePc: string | null;
  /** La foto de su modelo (ruta de la API) */
  imagen: string | null;
  accesoRemoto: boolean;
  lineaNumero: string | null;
  lineaOperador: string | null;
  actaId: number | null;
  actaPendiente: boolean;
}

/** Ícono y nombre en palabras de cada tipo de equipo (por su abreviatura) */
const TIPOS: Record<string, { icono: string; nombre: string }> = {
  LAP: { icono: 'lucideLaptop', nombre: 'Laptop' },
  PC: { icono: 'lucideComputer', nombre: 'Computadora de escritorio' },
  SER: { icono: 'lucideServer', nombre: 'Servidor' },
  TLF: { icono: 'lucideSmartphone', nombre: 'Celular' },
  TBL: { icono: 'lucideTablet', nombre: 'Tableta' },
  MOD: { icono: 'lucideRouter', nombre: 'Módem' },
  IMP: { icono: 'lucidePrinter', nombre: 'Impresora' },
  MON: { icono: 'lucideMonitor', nombre: 'Monitor' },
  PYT: { icono: 'lucideProjector', nombre: 'Proyector' },
  UPS: { icono: 'lucideBatteryCharging', nombre: 'UPS' },
  ACC: { icono: 'lucideMouse', nombre: 'Accesorio' },
};

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** El ícono del tipo (si el modelo no tiene foto) */
export function iconoDelTipo(e: Pick<MiEquipo, 'abreviaturaTipo'>): string {
  return TIPOS[(e.abreviaturaTipo ?? '').toUpperCase()]?.icono ?? 'lucidePackage';
}

/** El tipo en palabras: "Laptop", "Computadora de escritorio", "Celular" */
export function tipoEnPalabras(e: Pick<MiEquipo, 'abreviaturaTipo' | 'tipo'>): string {
  return TIPOS[(e.abreviaturaTipo ?? '').toUpperCase()]?.nombre ?? e.tipo ?? 'Equipo';
}

/**
 * Cómo lo reconoce quien lo usa: la marca y el modelo ("Lenovo ThinkPad E15"). Sin modelo, o sin una marca reconocible
 * ("Otros H81M-K", que no le dice nada), el tipo en palabras ("Computadora de escritorio").
 */
export function nombreDelEquipo(
  e: Pick<MiEquipo, 'fabricante' | 'modelo' | 'abreviaturaTipo' | 'tipo'>,
): string {
  const generico = (texto: string | null): boolean =>
    !texto || /^(otros?|gen[eé]ric[oa]|sin marca|n\/?a)$/i.test(texto.trim());
  if (generico(e.modelo) || generico(e.fabricante)) {
    return tipoEnPalabras(e);
  }
  const marca = e.fabricante!.trim();
  // El modelo a veces ya trae la marca ("Lenovo ThinkPad")
  return marca && !e.modelo!.toLowerCase().startsWith(marca.toLowerCase())
    ? `${marca} ${e.modelo!.trim()}`
    : e.modelo!.trim();
}

/** "desde octubre" (este año) o "desde abril de 2024" */
export function textoDesde(iso: string, ahora = new Date()): string {
  const fecha = new Date(iso);
  const mes = MESES[fecha.getMonth()];

  return fecha.getFullYear() === ahora.getFullYear()
    ? `desde ${mes}`
    : `desde ${mes} de ${fecha.getFullYear()}`;
}

/** "987 654 321" */
export function numeroLegible(numero: string): string {
  return numero.length === 9 ? numero.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : numero;
}

/**
 * "Mis equipos" del dashboard: una vitrina por equipo con la foto de su modelo (o el ícono de su tipo), el nombre que
 * reconoce quien lo usa, lo útil de cada uno (número de la línea, nombre en la red, acceso remoto) y la etiqueta
 * pegada en el equipo al pie. Desde cada uno se reporta un problema o se abre su acta.
 */
@Component({
  selector: 'nx-mis-equipos',
  imports: [RouterLink, Ver, NgIcon, SelectorBuscable],
  providers: [
    provideIcons({
      lucideBatteryCharging,
      lucideCircleCheck,
      lucideComputer,
      lucideCopy,
      lucideFileText,
      lucideHeadset,
      lucideLaptop,
      lucideMonitor,
      lucideMouse,
      lucideNetwork,
      lucidePackage,
      lucidePhone,
      lucidePrinter,
      lucideProjector,
      lucideRouter,
      lucideServer,
      lucideSmartphone,
      lucideTablet,
      lucideTriangleAlert,
      lucideWrench,
    }),
  ],
  template: `
    <section
      class="rounded-2xl border bg-card p-5 md:p-6"
      aria-labelledby="titulo-mis-equipos"
      data-recorrido="mis-equipos"
    >
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="titulo-mis-equipos" class="text-lg font-semibold tracking-tight">Mis equipos</h2>
          <p class="text-sm text-muted-foreground">
            {{
              equipos().length === 1
                ? '1 equipo a tu cargo'
                : equipos().length + ' equipos a tu cargo'
            }}
            @if (equipos().length) {
              <span> · toca uno para ver su ficha</span>
            }
          </p>
        </div>
        <div class="flex items-center gap-2">
          @if (actasPorFirmar(); as n) {
            <a
              routerLink="/inventario/actas"
              class="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-400"
            >
              <ng-icon name="lucideTriangleAlert" size="14" />
              {{ n === 1 ? '1 acta por firmar' : n + ' actas por firmar' }}
            </a>
          } @else if (conActa()) {
            <span
              class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"
            >
              <ng-icon name="lucideCircleCheck" size="14" /> Actas al día
            </span>
          }
          @if (tipos().length > 1) {
            <select
              class="h-8 rounded-md border bg-background px-2 text-sm"
              aria-label="Filtrar por tipo"
              [value]="filtro()"
              (change)="filtro.set($any($event.target).value)"
            >
              <option value="">Todos</option>
              @for (t of tipos(); track t) {
                <option [value]="t">{{ t }}</option>
              }
            </select>
          }
        </div>
      </div>

      @if (equipos().length === 0) {
        <p class="py-8 text-center text-sm text-muted-foreground">No tienes equipos a tu cargo.</p>
      } @else {
        <ul class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          @for (e of visibles(); track e.asignacionId) {
            <li
              class="group flex flex-col overflow-hidden rounded-2xl border bg-background transition hover:border-primary/40 hover:shadow-md"
            >
              <a
                [routerLink]="['/dashboard/equipos', e.etiqueta]"
                class="flex flex-1 flex-col"
                [attr.aria-label]="'Ver ' + nombre(e)"
              >
                <!-- Vitrina: la foto del modelo o el ícono del tipo -->
                <div class="relative grid h-36 place-items-center overflow-hidden bg-muted/50">
                  @if (e.imagen && !sinFoto().has(e.asignacionId)) {
                    <img
                      [src]="apiUrl + e.imagen"
                      [alt]="nombre(e)"
                      loading="lazy"
                      class="absolute inset-0 h-full w-full object-contain px-6 pt-8 pb-3 transition duration-300 group-hover:scale-105"
                      (error)="marcarSinFoto(e.asignacionId)"
                    />
                  } @else {
                    <ng-icon
                      [name]="icono(e)"
                      size="64"
                      class="text-muted-foreground/60 transition duration-300 group-hover:scale-110 group-hover:text-primary/70"
                    />
                  }
                  <span
                    class="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium text-muted-foreground shadow-xs"
                  >
                    <ng-icon [name]="icono(e)" size="12" /> {{ tipo(e) }}
                  </span>
                  @if (e.actaPendiente) {
                    <span
                      class="absolute top-2.5 right-2.5 rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-semibold text-white shadow-xs"
                      >Acta por firmar</span
                    >
                  }
                </div>
                <div class="flex flex-1 flex-col gap-1.5 px-4 pt-3 pb-2">
                  <p class="leading-snug font-semibold group-hover:text-primary">{{ nombre(e) }}</p>
                  <p class="text-xs text-muted-foreground">
                    {{ nombre(e) === tipo(e) ? 'Tu equipo' : 'Tu ' + tipo(e).toLowerCase() }} ·
                    {{ desde(e.desde) }}
                  </p>
                  <div class="flex flex-wrap gap-1.5">
                    @if (e.lineaNumero) {
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium"
                      >
                        <ng-icon name="lucidePhone" size="11" /> {{ numero(e.lineaNumero)
                        }}{{ e.lineaOperador ? ' · ' + e.lineaOperador : '' }}
                      </span>
                    }
                    @if (e.nombrePc) {
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium"
                        title="Nombre del equipo en la red"
                      >
                        <ng-icon name="lucideNetwork" size="11" /> {{ e.nombrePc }}
                      </span>
                    }
                    @if (e.categoria === 'COMPUTO') {
                      @if (e.accesoRemoto) {
                        <span
                          class="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                          title="TI puede conectarse para ayudarte"
                        >
                          <ng-icon name="lucideHeadset" size="11" /> Acceso remoto listo
                        </span>
                      } @else {
                        <span
                          class="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400"
                          title="Cuando reportes un problema te pediremos el ID de tu RustDesk o AnyDesk"
                        >
                          <ng-icon name="lucideTriangleAlert" size="11" /> Sin acceso remoto
                        </span>
                      }
                    }
                  </div>
                </div>
              </a>
              <div
                class="flex items-center justify-between gap-2 px-4 pb-3 text-[11px] text-muted-foreground"
              >
                <span>
                  Etiqueta
                  <span class="font-mono font-medium text-foreground/80">{{ e.etiqueta }}</span>
                </span>
                <button
                  type="button"
                  class="rounded p-1 transition hover:bg-muted hover:text-foreground"
                  [attr.aria-label]="'Copiar la etiqueta ' + e.etiqueta"
                  title="Copiar la etiqueta (es la que está pegada en el equipo)"
                  (click)="copiar(e.etiqueta)"
                >
                  <ng-icon name="lucideCopy" size="13" />
                </button>
              </div>
              <div class="flex border-t text-sm">
                <a
                  routerLink="/soporte/tickets/nuevo"
                  [queryParams]="{ equipo: e.etiqueta }"
                  class="flex flex-1 items-center justify-center gap-1.5 py-2.5 font-medium transition hover:bg-muted hover:text-primary"
                >
                  <ng-icon name="lucideWrench" size="15" /> Tiene un problema
                </a>
                @if (e.actaId) {
                  <a
                    nxVer="acta" [nxVerId]="e.actaId"
                    class="grid w-12 place-items-center border-l transition hover:bg-muted hover:text-primary"
                    [attr.aria-label]="'Ver el acta de ' + nombre(e)"
                    title="Ver el acta de entrega"
                  >
                    <ng-icon name="lucideFileText" size="15" />
                  </a>
                }
              </div>
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class MisEquipos {
  readonly equipos = input.required<MiEquipo[]>();

  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly nombre = nombreDelEquipo;
  protected readonly icono = iconoDelTipo;
  protected readonly tipo = tipoEnPalabras;
  protected readonly numero = numeroLegible;

  readonly filtro = signal('');
  /** Equipos cuya foto no cargó: muestran el ícono */
  readonly sinFoto = signal(new Set<number>());

  readonly tipos = computed(() => [...new Set(this.equipos().map((e) => tipoEnPalabras(e)))]);
  readonly visibles = computed(() =>
    this.equipos().filter((e) => !this.filtro() || tipoEnPalabras(e) === this.filtro()),
  );
  readonly actasPorFirmar = computed(() => this.equipos().filter((e) => e.actaPendiente).length);
  readonly conActa = computed(() => this.equipos().some((e) => e.actaId !== null));

  desde(iso: string): string {
    return textoDesde(iso);
  }

  marcarSinFoto(asignacionId: number): void {
    this.sinFoto.update((ids) => new Set(ids).add(asignacionId));
  }

  async copiar(etiqueta: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(etiqueta);
      avisos.exito(`Etiqueta ${etiqueta} copiada.`);
    } catch {
      avisos.error(`No se pudo copiar. La etiqueta es ${etiqueta}.`);
    }
  }
}
