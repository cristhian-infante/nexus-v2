import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeftRight,
  lucideBox,
  lucideCalendarCheck,
  lucideClipboardList,
  lucideCornerDownLeft,
  lucideFileCheck,
  lucideHeadset,
  lucideKeyRound,
  lucideSearch,
  lucideSearchX,
  lucideShoppingCart,
  lucideUser,
  lucideWrench,
  lucideZap,
} from '@ng-icons/lucide';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmKbdImports } from '@spartan-ng/helm/kbd';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { ApiService, ErrorApi } from '../nucleo/api.service';
import { nombreApp } from '../nucleo/marca';
import { SesionService } from '../nucleo/sesion.service';
import { vistaDeRuta } from '../compartido/vista-de-ruta';
import { VistaRapidaService } from '../compartido/vista-rapida/vista-rapida.service';

/** Un resultado de GET /api/buscar */
export interface ResultadoBusqueda {
  tipo: string;
  /** TIC-00012, SOL-00003, ENT-2026-0001… (o null) */
  codigo: string | null;
  titulo: string;
  subtitulo: string | null;
  /** Ruta del frontend a la que lleva */
  ruta: string;
  /** El texto buscado es exactamente su código, etiqueta, serie o documento */
  exacto: boolean;
}

export interface GrupoBusqueda {
  tipo: string;
  etiqueta: string;
  resultados: ResultadoBusqueda[];
}

/** Un resultado con su posición en la lista completa (para moverse con las flechas) */
export type ResultadoIndexado = ResultadoBusqueda & { indice: number };

export type GrupoIndexado = Omit<GrupoBusqueda, 'resultados'> & { resultados: ResultadoIndexado[] };

/** Caracteres mínimos para buscar (BusquedaGlobal.MINIMO) */
export const MINIMO_BUSQUEDA = 2;

/** Espera tras la última tecla antes de buscar */
const ESPERA_MS = 250;

/** Numera los resultados en el orden en que se muestran (grupo por grupo). */
export function indexar(grupos: GrupoBusqueda[]): GrupoIndexado[] {
  let indice = 0;

  return grupos.map((grupo) => ({
    ...grupo,
    resultados: grupo.resultados.map((resultado) => ({ ...resultado, indice: indice++ })),
  }));
}

/** La selección al bajar o subir con las flechas: da la vuelta al llegar a un extremo. */
export function moverSeleccion(actual: number, paso: number, total: number): number {
  if (total <= 0) {
    return -1;
  }
  if (actual < 0) {
    return paso > 0 ? 0 : total - 1;
  }

  return (((actual + paso) % total) + total) % total;
}

/** Ctrl+K (o Cmd+K en Mac) abre el buscador desde cualquier pantalla. */
export function esAtajoDeBusqueda(
  evento: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
): boolean {
  // El autocompletado del navegador y algunos lectores de códigos disparan keydown sin "key"
  return (
    evento.key?.toLowerCase() === 'k' &&
    (evento.ctrlKey || evento.metaKey) &&
    !evento.altKey &&
    !evento.shiftKey
  );
}

/** Una acción del buscador: escribir "asignar" o "nuevo ticket" lleva directo a hacerla */
export interface AccionBusqueda {
  titulo: string;
  subtitulo: string;
  ruta: string;
  /** Sin permiso no se ofrece (sin permiso: todos) */
  permiso?: string;
  /** Otras palabras con que se la busca */
  palabras: string;
}

/** Las acciones que se ofrecen en el buscador, en el orden en que salen */
export const ACCIONES: AccionBusqueda[] = [
  {
    titulo: 'Nuevo ticket',
    subtitulo: 'Pedir ayuda a TI',
    ruta: '/soporte/tickets/nuevo',
    permiso: 'soporte.tickets.crear',
    palabras: 'crear ayuda problema soporte incidencia',
  },
  {
    titulo: 'Nueva solicitud',
    subtitulo: 'Pedir un equipo, acceso o servicio',
    ruta: '/soporte/solicitudes/nueva',
    permiso: 'soporte.solicitudes.crear',
    palabras: 'crear pedir requerimiento',
  },
  {
    titulo: 'Mis actas',
    subtitulo: 'Las actas de tus equipos',
    ruta: '/inventario/actas',
    palabras: 'firmar acta entrega devolucion',
  },
  {
    titulo: 'Asignar equipo',
    subtitulo: 'Entregar un equipo a una persona',
    ruta: '/inventario/asignaciones/nueva',
    permiso: 'inventario.asignaciones.asignar',
    palabras: 'entregar dar equipo laptop',
  },
  {
    titulo: 'Registrar equipo',
    subtitulo: 'Agregar un equipo al inventario',
    ruta: '/inventario/equipos/nuevo',
    permiso: 'inventario.equipos.crear',
    palabras: 'nuevo crear alta equipo',
  },
  {
    titulo: 'Registrar compra',
    subtitulo: 'Una compra o alquiler de equipos',
    ruta: '/operaciones/compras/nueva',
    permiso: 'operaciones.compras.crear',
    palabras: 'nueva compra alquiler orden',
  },
  {
    titulo: 'Programar mantenimiento',
    subtitulo: 'Mantenimiento preventivo de equipos',
    ruta: '/inventario/mantenimientos/nueva',
    permiso: 'inventario.mantenimientos.programar',
    palabras: 'nuevo preventivo',
  },
  {
    titulo: 'Unir personas duplicadas',
    subtitulo: 'Calidad de datos › Personas duplicadas',
    ruta: '/inventario/calidad-datos#personas',
    permiso: 'organizacion.personas.eliminar',
    palabras: 'duplicado duplicadas repetidas dni',
  },
  {
    titulo: 'Cesados con equipos',
    subtitulo: 'Quienes se fueron y aún tienen equipos',
    ruta: '/inventario/calidad-datos#cesados',
    permiso: 'inventario.equipos.editar',
    palabras: 'cese cesado recuperar salida',
  },
  {
    titulo: 'Ingresos sin equipo',
    subtitulo: 'Quienes entraron y aún no tienen equipo',
    ruta: '/inventario/calidad-datos#ingresos',
    permiso: 'inventario.equipos.editar',
    palabras: 'ingreso nuevo colaborador',
  },
  {
    titulo: 'Equipos asignados sin persona',
    subtitulo: 'Ponerlos a cargo de alguien',
    ruta: '/inventario/calidad-datos#sin-persona',
    permiso: 'inventario.equipos.editar',
    palabras: 'sin persona a cargo',
  },
  {
    titulo: 'Calidad de datos',
    subtitulo: 'Lo del inventario por corregir',
    ruta: '/inventario/calidad-datos',
    permiso: 'inventario.equipos.editar',
    palabras: 'errores revisar',
  },
];

/** Minúsculas y sin tildes, para comparar */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Las acciones que coinciden con lo escrito (cada palabra escrita es el inicio de alguna palabra de la acción) y que el usuario puede hacer */
export function accionesQueCoinciden(
  texto: string,
  puede: (permiso?: string) => boolean,
  acciones: AccionBusqueda[] = ACCIONES,
): AccionBusqueda[] {
  const buscadas = normalizar(texto).split(/\s+/).filter(Boolean);
  if (buscadas.length === 0) {
    return [];
  }

  return acciones.filter((accion) => {
    if (!puede(accion.permiso)) {
      return false;
    }
    const palabras = normalizar(`${accion.titulo} ${accion.palabras}`).split(/\s+/);
    return buscadas.every((buscada) => palabras.some((palabra) => palabra.startsWith(buscada)));
  });
}

/** Ícono de cada tipo de resultado */
const ICONOS: Record<string, string> = {
  accion: 'lucideZap',
  equipo: 'lucideBox',
  persona: 'lucideUser',
  ticket: 'lucideHeadset',
  solicitud: 'lucideClipboardList',
  acta: 'lucideFileCheck',
  asignacion: 'lucideArrowLeftRight',
  programacion: 'lucideCalendarCheck',
  informe: 'lucideWrench',
  compra: 'lucideShoppingCart',
  licencia: 'lucideKeyRound',
};

/**
 * Búsqueda global (paleta de comandos): el botón de la barra superior y Ctrl+K / Cmd+K abren una
 * ventana para encontrar un equipo, persona, ticket, solicitud, acta, asignación, mantenimiento,
 * compra o licencia. El servidor solo devuelve lo que el usuario puede ver; un código exacto
 * (OSFLAP0001, TIC-00012, MNT-2026-00001…) llega primero y queda seleccionado.
 */
@Component({
  selector: 'nx-buscador-global',
  imports: [NgIcon, HlmDialogImports, HlmKbdImports, HlmSpinnerImports],
  providers: [
    provideIcons({
      lucideArrowLeftRight,
      lucideBox,
      lucideCalendarCheck,
      lucideClipboardList,
      lucideCornerDownLeft,
      lucideFileCheck,
      lucideHeadset,
      lucideKeyRound,
      lucideSearch,
      lucideSearchX,
      lucideShoppingCart,
      lucideUser,
      lucideWrench,
      lucideZap,
    }),
  ],
  template: `
    <button
      type="button"
      class="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-accent-foreground md:flex md:h-9 md:w-60 md:items-center md:gap-2 md:rounded-lg md:border md:bg-muted/40 md:px-3 md:text-sm lg:w-72"
      title="Buscar (Ctrl+K)"
      aria-haspopup="dialog"
      (click)="abrir()"
    >
      <ng-icon name="lucideSearch" />
      <span class="hidden flex-1 text-left md:inline">Buscar…</span>
      <kbd hlmKbd class="hidden md:inline-flex">{{ atajo }}</kbd>
      <span class="sr-only md:hidden">Buscar</span>
    </button>

    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="gap-0 overflow-hidden p-0 sm:max-w-xl"
        [showCloseButton]="false"
      >
        <div class="flex items-center gap-2 border-b px-4">
          <!-- La lupa la pone el estilo global de los buscadores (placeholder "Buscar…") -->
          <input
            #campo
            type="text"
            class="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
            placeholder="Buscar equipo, persona, ticket, acta…"
            autocomplete="off"
            spellcheck="false"
            role="combobox"
            [attr.aria-label]="'Buscar en ' + app"
            aria-autocomplete="list"
            aria-controls="nx-busqueda-resultados"
            [attr.aria-expanded]="lista().length > 0"
            [attr.aria-activedescendant]="seleccion() >= 0 ? 'nx-busqueda-' + seleccion() : null"
            [value]="texto()"
            (input)="escribir($any($event.target).value)"
            (keydown)="teclear($event)"
          />
          @if (cargando()) {
            <hlm-spinner class="size-4 text-muted-foreground" />
          }
          <kbd hlmKbd class="hidden sm:inline-flex">Esc</kbd>
        </div>

        <div
          id="nx-busqueda-resultados"
          role="listbox"
          aria-label="Resultados"
          class="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain p-2"
        >
          @if (texto().trim().length < minimo) {
            <div class="px-3 py-8 text-center text-sm text-muted-foreground">
              <p class="font-medium text-foreground">Busca en todo {{ app }}</p>
              <p class="mt-1">
                Etiqueta, serie, nombre de PC o MAC; nombre, DNI o correo; TIC-, APP-, SOL-, código
                de acta, PRG- o MNT-; n.° de documento.
              </p>
              <p class="mt-2">
                También acciones: escribe «asignar», «nuevo ticket» o «duplicadas».
              </p>
            </div>
          } @else if (error(); as mensaje) {
            <p class="px-3 py-8 text-center text-sm text-destructive">{{ mensaje }}</p>
          } @else if (respondido() && lista().length === 0) {
            <div
              class="flex flex-col items-center gap-2 px-3 py-8 text-center text-sm text-muted-foreground"
            >
              <ng-icon name="lucideSearchX" size="22" />
              <p>Sin resultados para «{{ texto().trim() }}».</p>
            </div>
          } @else {
            @for (grupo of grupos(); track grupo.tipo) {
              <div
                role="group"
                [attr.aria-labelledby]="'nx-busqueda-grupo-' + grupo.tipo"
                class="pb-1"
              >
                <p
                  [id]="'nx-busqueda-grupo-' + grupo.tipo"
                  class="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
                >
                  {{ grupo.etiqueta }}
                </p>
                @for (resultado of grupo.resultados; track resultado.indice) {
                  <div
                    role="option"
                    [id]="'nx-busqueda-' + resultado.indice"
                    [attr.aria-selected]="resultado.indice === seleccion()"
                    class="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2"
                    [class.bg-accent]="resultado.indice === seleccion()"
                    [class.text-accent-foreground]="resultado.indice === seleccion()"
                    (mousemove)="seleccion.set(resultado.indice)"
                    (click)="ir(resultado)"
                  >
                    <span
                      class="grid size-8 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground"
                    >
                      <ng-icon [name]="icono(resultado.tipo)" size="16" />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="flex min-w-0 items-baseline gap-2">
                        @if (resultado.codigo && resultado.codigo !== resultado.titulo) {
                          <span class="shrink-0 font-mono text-xs font-semibold">{{
                            resultado.codigo
                          }}</span>
                        }
                        <span class="truncate text-sm font-medium">{{ resultado.titulo }}</span>
                      </span>
                      @if (resultado.subtitulo) {
                        <span class="block truncate text-xs text-muted-foreground">{{
                          resultado.subtitulo
                        }}</span>
                      }
                    </span>
                    @if (resultado.exacto) {
                      <span
                        class="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                        >Exacto</span
                      >
                    }
                    @if (resultado.indice === seleccion()) {
                      <ng-icon
                        name="lucideCornerDownLeft"
                        class="hidden shrink-0 text-muted-foreground sm:block"
                        size="14"
                      />
                    }
                  </div>
                }
              </div>
            }
          }
        </div>

        <div
          class="hidden items-center gap-4 border-t px-4 py-2 text-xs text-muted-foreground sm:flex"
        >
          <span class="flex items-center gap-1"
            ><kbd hlmKbd>↑</kbd><kbd hlmKbd>↓</kbd> moverse</span
          >
          <span class="flex items-center gap-1"><kbd hlmKbd>Enter</kbd> abrir</span>
          <span class="flex items-center gap-1"><kbd hlmKbd>Esc</kbd> cerrar</span>
        </div>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class BuscadorGlobal {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly vistas = inject(VistaRapidaService);
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');

  protected readonly minimo = MINIMO_BUSQUEDA;
  protected readonly atajo = /Mac|iPhone|iPad/i.test(globalThis.navigator?.userAgent ?? '')
    ? '⌘ K'
    : 'Ctrl K';

  readonly abierto = signal(false);
  readonly texto = signal('');
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  /** Si ya llegó la respuesta del texto actual (para no mostrar "sin resultados" mientras busca) */
  readonly respondido = signal(false);
  readonly seleccion = signal(-1);
  private readonly resultados = signal<GrupoBusqueda[]>([]);

  private readonly sesion = inject(SesionService);
  /** Las acciones que coinciden con lo escrito van primero, antes de lo que encontró el servidor */
  private readonly acciones = computed<GrupoBusqueda[]>(() => {
    const texto = this.texto().trim();
    const acciones =
      texto.length < MINIMO_BUSQUEDA
        ? []
        : accionesQueCoinciden(texto, (permiso) => this.sesion.puede(permiso));
    return acciones.length === 0
      ? []
      : [
          {
            tipo: 'accion',
            etiqueta: 'Acciones',
            resultados: acciones.map((a) => ({
              tipo: 'accion',
              codigo: null,
              titulo: a.titulo,
              subtitulo: a.subtitulo,
              ruta: a.ruta,
              exacto: false,
            })),
          },
        ];
  });

  readonly grupos = computed(() => indexar([...this.acciones(), ...this.resultados()]));
  readonly lista = computed(() => this.grupos().flatMap((grupo) => grupo.resultados));

  private espera?: ReturnType<typeof setTimeout>;
  /** Número del último pedido: una respuesta vieja que llega tarde se descarta */
  private pedido = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.espera));
  }

  @HostListener('window:keydown', ['$event'])
  protected alPresionar(evento: KeyboardEvent): void {
    if (esAtajoDeBusqueda(evento)) {
      evento.preventDefault();
      this.abrir();
    }
  }

  abrir(): void {
    this.abierto.set(true);
    setTimeout(() => this.campo()?.nativeElement.select());
  }

  cerrar(): void {
    this.abierto.set(false);
    clearTimeout(this.espera);
    this.pedido++;
    this.texto.set('');
    this.resultados.set([]);
    this.seleccion.set(-1);
    this.cargando.set(false);
    this.respondido.set(false);
    this.error.set(null);
  }

  protected escribir(valor: string): void {
    this.texto.set(valor);
    this.respondido.set(false);
    clearTimeout(this.espera);
    if (valor.trim().length < MINIMO_BUSQUEDA) {
      this.pedido++;
      this.resultados.set([]);
      this.seleccion.set(-1);
      this.cargando.set(false);
      this.error.set(null);
      return;
    }
    this.espera = setTimeout(() => this.buscar(valor.trim()), ESPERA_MS);
  }

  private async buscar(q: string): Promise<void> {
    const numero = ++this.pedido;
    this.cargando.set(true);
    try {
      const respuesta = await this.api.get<{ q: string; grupos: GrupoBusqueda[] }>('/api/buscar', {
        q,
      });
      if (numero !== this.pedido) {
        return;
      }
      this.resultados.set(respuesta.grupos);
      this.seleccion.set(this.lista().length > 0 ? 0 : -1);
      this.error.set(null);
    } catch (e) {
      if (numero !== this.pedido) {
        return;
      }
      this.resultados.set([]);
      this.seleccion.set(-1);
      this.error.set(ErrorApi.desde(e).message);
    } finally {
      if (numero === this.pedido) {
        this.cargando.set(false);
        this.respondido.set(true);
      }
    }
  }

  protected teclear(evento: KeyboardEvent): void {
    const total = this.lista().length;
    switch (evento.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        evento.preventDefault();
        this.seleccion.set(
          moverSeleccion(this.seleccion(), evento.key === 'ArrowDown' ? 1 : -1, total),
        );
        this.mostrarSeleccion();
        break;
      case 'Enter': {
        const elegido = this.lista()[this.seleccion()];
        if (elegido) {
          evento.preventDefault();
          this.ir(elegido);
        }
        break;
      }
    }
  }

  /** Una ficha (equipo, persona, ticket…) se abre en la vista rápida; el resto lleva a su pantalla */
  protected ir(resultado: ResultadoBusqueda): void {
    this.cerrar();
    const vista = resultado.tipo === 'accion' ? null : vistaDeRuta(resultado.ruta);
    if (vista) {
      this.vistas.abrir(vista.tipo, vista.id);
      return;
    }
    this.router.navigateByUrl(resultado.ruta);
  }

  protected icono(tipo: string): string {
    return ICONOS[tipo] ?? 'lucideSearch';
  }

  /** Mantiene a la vista el resultado elegido con las flechas */
  private mostrarSeleccion(): void {
    requestAnimationFrame(() =>
      document
        .getElementById('nx-busqueda-' + this.seleccion())
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }
}
