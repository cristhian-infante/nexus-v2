import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAlarmClock,
  lucideArchive,
  lucideCircleCheckBig,
  lucideInbox,
  lucideInfo,
  lucideMessageSquare,
  lucidePlus,
  lucideUserCheck,
  lucideUserX,
  lucideHourglass,
} from '@ng-icons/lucide';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { FiltroMultiple, OpcionFiltro } from '../../compartido/filtro-multiple';
import { PanelFiltros } from '../../compartido/panel-filtros';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { SesionService } from '../../nucleo/sesion.service';
import { TiempoRealService, agrupar } from '../../nucleo/tiempo-real.service';
import { avisos } from '../../nucleo/avisos';
import {
  EstadoTicketInsignia,
  IconoCategoria,
  PlazoTicket,
  PrioridadTicketInsignia,
} from './piezas';
import {
  API_TICKETS,
  Bandeja,
  Contadores,
  ESTADOS,
  GRUPOS,
  PRIORIDADES,
  Tecnico,
  TicketResumen,
  fechaHora,
  haceCuanto,
} from './tickets.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { conservarEnUrl } from '../../compartido/listado-en-url';

interface TarjetaBandeja {
  clave: string;
  titulo: string;
  ayuda: string;
  /** Qué muestra la tarjeta, explicado (el botón ⓘ) */
  explicacion: string;
  valor: number;
  icono: string;
  color: string;
  vista: string | null;
  estados: string[];
}

/** Cada cuánto se actualiza la bandeja (en v1 llegaba en vivo por Reverb) */
const ACTUALIZAR_CADA_MS = 60_000;

/** Bandejas a las que se puede llegar con ?bandeja= (los conteos del Dashboard): vista y estados de su tarjeta */
const BANDEJAS: Record<string, { vista: string | null; estados: string[] }> = {
  activos: { vista: null, estados: ['activos'] },
  asignados: { vista: 'asignados', estados: ['activos'] },
  sin_asignar: { vista: 'sin_asignar', estados: [] },
  en_espera: { vista: null, estados: ['nuevo'] },
  vencidos: { vista: 'vencidos', estados: [] },
  por_confirmar: { vista: 'reportados', estados: ['resuelto'] },
  cerrados: { vista: null, estados: ['cerrado'] },
};

/**
 * Bandeja de tickets (Index de v1). TI (ver-todos) ve todos con sus bandejas de atención; el resto,
 * solo los suyos. Se actualiza sola cada minuto.
 */
@Component({
  selector: 'nx-tickets',
  imports: [
    SelectorBuscable,
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmInputImports,
    HlmTableImports,
    HlmPopoverImports,
    FiltroMultiple,
    PanelFiltros,
    Paginacion,
    EstadoTicketInsignia,
    PrioridadTicketInsignia,
    PlazoTicket,
    IconoCategoria,
    OrdenColumna,
  ],
  providers: [
    provideIcons({
      lucideInbox,
      lucideUserCheck,
      lucideUserX,
      lucideHourglass,
      lucideAlarmClock,
      lucideCircleCheckBig,
      lucidePlus,
      lucideMessageSquare,
      lucideArchive,
      lucideInfo,
    }),
  ],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">
            {{ esTi() ? 'Bandeja de tickets' : 'Mis tickets' }}
          </h1>
          <p class="text-sm text-muted-foreground">
            {{
              esTi()
                ? 'Solicitudes de soporte técnico, SIGA y aplicaciones de toda la empresa.'
                : 'Reporta un problema y sigue su atención en un solo lugar.'
            }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <span
            class="mr-2 text-xs text-muted-foreground"
            title="La bandeja se actualiza cada minuto"
            >Actualizado {{ actualizado() }}</span
          >
          @if (hayBandeja()) {
            <button hlmBtn variant="ghost" size="sm" (click)="elegir(null)">Ver todos</button>
          }
          @if (puedeCrear()) {
            <a
              hlmBtn
              class="nx-fab"
              routerLink="/soporte/tickets/nuevo"
              data-recorrido="tickets-nuevo"
              ><ng-icon name="lucidePlus" size="16" /><span>Nuevo ticket</span></a
            >
          }
        </div>
      </div>

      <div
        class="grid grid-cols-2 gap-3"
        data-recorrido="tickets-tarjetas"
        [class]="esTi() ? 'sm:grid-cols-3 2xl:grid-cols-6' : 'sm:grid-cols-3 lg:max-w-3xl'"
      >
        @for (tarjeta of tarjetas(); track tarjeta.clave) {
          <div class="relative min-w-0">
            <button
              type="button"
              class="flex h-full w-full items-center gap-3 rounded-xl border bg-card p-4 text-left shadow-xs transition"
              [class]="
                esActiva(tarjeta)
                  ? 'border-primary ring-2 ring-primary/15'
                  : 'hover:border-primary/40 hover:shadow-sm'
              "
              (click)="elegir(esActiva(tarjeta) ? null : tarjeta)"
            >
              <span
                class="flex size-10 shrink-0 items-center justify-center rounded-lg"
                [class]="tarjeta.color"
                ><ng-icon [name]="tarjeta.icono" size="20"
              /></span>
              <span class="min-w-0">
                <span class="flex flex-col pr-5 sm:flex-row sm:items-baseline sm:gap-2">
                  <span class="text-2xl leading-none font-bold tabular-nums">{{
                    tarjeta.valor
                  }}</span>
                  <span
                    class="mt-1 text-xs leading-tight font-medium sm:mt-0 sm:truncate sm:text-sm"
                    >{{ tarjeta.titulo }}</span
                  >
                </span>
                <span class="mt-1 hidden truncate text-xs text-muted-foreground sm:block">{{
                  tarjeta.ayuda
                }}</span>
              </span>
            </button>
            <hlm-popover sideOffset="6" align="end" class="absolute top-1.5 right-1.5">
              <button
                hlmPopoverTrigger
                data-recorrido="tickets-info"
                type="button"
                class="grid size-6 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
                [attr.aria-label]="'Qué es ' + tarjeta.titulo"
              >
                <ng-icon name="lucideInfo" size="14" />
              </button>
              <hlm-popover-content class="w-64 p-3 text-sm" *hlmPopoverPortal="let ctx">
                <p class="font-semibold">{{ tarjeta.titulo }}</p>
                <p class="mt-1 text-muted-foreground">{{ tarjeta.explicacion }}</p>
              </hlm-popover-content>
            </hlm-popover>
          </div>
        }
      </div>

      @if (acotado(); as a) {
        <div
          class="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200"
        >
          <span class="font-medium">Mostrando:</span> {{ a.etiqueta }}
          <button
            type="button"
            class="ml-auto text-xs font-medium underline-offset-2 hover:underline"
            (click)="acotado.set(null)"
          >
            Quitar
          </button>
        </div>
      }
      <div class="flex flex-wrap items-center gap-2">
        <input
          hlmInput
          data-recorrido="tickets-buscar"
          class="w-full max-w-sm"
          [placeholder]="
            esTi()
              ? 'Buscar por código (TIC-12), título o solicitante…'
              : 'Buscar por código o título…'
          "
          [value]="listado.busqueda()"
          (input)="listado.buscar($any($event.target).value)"
        />
        <nx-panel-filtros>
          <nx-filtro-multiple titulo="Estado" [opciones]="opcionesEstado" [(seleccion)]="estados" />
          <nx-filtro-multiple
            titulo="Prioridad"
            [opciones]="opcionesPrioridad"
            [(seleccion)]="prioridades"
          />
          @if (esTi()) {
            <nx-filtro-multiple titulo="Tipo" [opciones]="opcionesGrupo" [(seleccion)]="grupos" />
          }
        </nx-panel-filtros>
      </div>

      <!-- En el celular: tarjetas; desde md, la tabla -->
      <div class="space-y-2 md:hidden" data-recorrido="tickets-lista">
        @for (t of listado.filas(); track t.id) {
          <a
            class="flex gap-3 rounded-xl border bg-card p-3.5 shadow-xs active:bg-muted"
            [routerLink]="['/soporte/tickets', t.id]"
          >
            <span
              class="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"
            >
              <nx-icono-categoria [icono]="t.categoriaIcono" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="font-mono text-xs text-muted-foreground">{{ t.codigo }}</span>
                <nx-estado-ticket [estado]="t.estado" [etiqueta]="t.estadoEtiqueta" />
              </span>
              <span class="mt-1 line-clamp-2 block font-medium">{{ t.titulo }}</span>
              <span class="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <nx-prioridad-ticket [prioridad]="t.prioridad" [etiqueta]="t.prioridadEtiqueta" />
                <span>{{ t.categoria ?? 'Sin categoría' }}</span>
                @if (esTi()) {
                  <nx-plazo-ticket [sla]="t.sla" />
                }
              </span>
            </span>
          </a>
        } @empty {
          <div
            class="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card py-10 text-center text-sm text-muted-foreground"
          >
            <ng-icon name="lucideInbox" size="28" class="opacity-40" />
            <span>{{ listado.cargando() ? 'Cargando...' : 'No hay tickets.' }}</span>
          </div>
        }
      </div>

      <div
        hlmTableContainer
        class="hidden rounded-xl border md:block"
        data-recorrido="tickets-lista"
      >
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh nxOrden="titulo" [listado]="listado">Ticket</th>
              <th hlmTh nxOrden="estado" [listado]="listado">Estado</th>
              <th hlmTh nxOrden="prioridad" [listado]="listado">Prioridad</th>
              @if (esTi()) {
                <th hlmTh nxOrden="solicitante" [listado]="listado">Solicitante</th>
              }
              <th hlmTh nxOrden="responsable" [listado]="listado">Responsable</th>
              <th hlmTh nxOrden="actividad" [listado]="listado">Última actividad</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (t of listado.filas(); track t.id) {
              <tr hlmTr>
                <td hlmTd class="max-w-md">
                  <a class="group flex items-start gap-2" [routerLink]="['/soporte/tickets', t.id]">
                    <span
                      class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                    >
                      <nx-icono-categoria [icono]="t.categoriaIcono" />
                    </span>
                    <span class="min-w-0">
                      <span class="block truncate font-medium group-hover:underline">{{
                        t.titulo
                      }}</span>
                      <span class="block text-xs text-muted-foreground">
                        <span class="font-mono">{{ t.codigo }}</span> ·
                        {{ t.categoria ?? 'Sin categoría' }}
                        @if (t.respuestas > 0) {
                          · <ng-icon name="lucideMessageSquare" size="12" class="align-middle" />
                          {{ t.respuestas }}
                        }
                      </span>
                    </span>
                  </a>
                </td>
                <td hlmTd>
                  <nx-estado-ticket [estado]="t.estado" [etiqueta]="t.estadoEtiqueta" />
                  @if (esTi()) {
                    <div class="mt-1"><nx-plazo-ticket [sla]="t.sla" /></div>
                  }
                </td>
                <td hlmTd>
                  <nx-prioridad-ticket [prioridad]="t.prioridad" [etiqueta]="t.prioridadEtiqueta" />
                </td>
                @if (esTi()) {
                  <td hlmTd>
                    <div class="text-sm">{{ t.creador ?? '—' }}</div>
                    <div class="text-xs text-muted-foreground">{{ t.sede ?? '' }}</div>
                  </td>
                }
                <td hlmTd>
                  @if (puedeRepartir() && t.estado !== 'cerrado') {
                    <select
                      class="h-8 max-w-48 rounded-md border bg-background px-2 text-xs"
                      [value]="t.asignadoId ?? ''"
                      [attr.aria-label]="'Responsable de ' + t.codigo"
                      (change)="asignar(t, $any($event.target).value)"
                    >
                      <!-- [selected] en cada opción: el [value] del select llega antes de que existan las opciones del @for -->
                      <option value="" [selected]="!t.asignadoId">Sin asignar</option>
                      @if (t.asignadoId && !esTecnico(t.asignadoId)) {
                        <option [value]="t.asignadoId" selected>{{ t.asignado }}</option>
                      }
                      @for (tecnico of tecnicos(); track tecnico.id) {
                        <option [value]="tecnico.id" [selected]="tecnico.id === t.asignadoId">
                          {{ tecnico.name }}
                        </option>
                      }
                    </select>
                  } @else {
                    <span class="text-sm" [class.text-muted-foreground]="!t.asignado">{{
                      t.asignado ?? 'Sin asignar'
                    }}</span>
                  }
                </td>
                <td
                  hlmTd
                  class="text-xs whitespace-nowrap text-muted-foreground"
                  [title]="fecha(t.actualizadoEn)"
                >
                  {{ hace(t.actualizadoEn) }}
                </td>
              </tr>
            } @empty {
              <tr hlmTr>
                <td
                  hlmTd
                  [attr.colspan]="esTi() ? 6 : 5"
                  class="py-10 text-center text-muted-foreground"
                  [attr.aria-busy]="listado.cargando()"
                >
                  {{
                    listado.cargando()
                      ? 'Cargando…'
                      : esTi()
                        ? 'No hay tickets con estos filtros'
                        : 'Aún no has reportado ningún problema'
                  }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <nx-paginacion
        [pagina]="listado.pagina()"
        [ultimaPagina]="listado.ultimaPagina()"
        [total]="listado.total()"
        (cambiar)="listado.irA($event)"
      />
    </div>
  `,
})
export class Tickets implements OnInit, OnDestroy {
  /** ?bandeja=asignados (desde el Dashboard): abre con esa tarjeta elegida */
  readonly bandeja = input<string | undefined>(undefined);
  /**
   * Desde los indicadores del dashboard: ?categoria=, ?desde=AAAA-MM-DD, ?hasta= (sin incluir), ?resueltos=1 (el periodo
   * es de la resolución) y ?etiqueta= (lo que se muestra arriba para poder quitarlo)
   */
  readonly categoriaPedida = input<string | undefined>(undefined, { alias: 'categoria' });
  readonly desdePedido = input<string | undefined>(undefined, { alias: 'desde' });
  readonly hastaPedido = input<string | undefined>(undefined, { alias: 'hasta' });
  readonly resueltosPedido = input<string | undefined>(undefined, { alias: 'resueltos' });
  readonly etiquetaPedida = input<string | undefined>(undefined, { alias: 'etiqueta' });
  /** El acotamiento venido del dashboard (null: ninguno o ya se quitó) */
  readonly acotado = signal<{
    categoria?: string;
    desde?: string;
    hasta?: string;
    resueltos?: boolean;
    etiqueta: string;
  } | null>(null);
  private readonly http = inject(ApiService);

  readonly esTi = signal(false);
  readonly puedeRepartir = signal(false);
  readonly puedeCrear = signal(false);
  readonly tecnicos = signal<Tecnico[]>([]);
  readonly resumen = signal<Contadores | null>(null);
  readonly ultimaCarga = signal<number | null>(null);
  readonly reloj = signal(Date.now());

  // Filtros (multiselección) y bandeja elegida en las tarjetas
  readonly estados = signal<string[]>([]);
  readonly prioridades = signal<string[]>([]);
  readonly grupos = signal<string[]>([]);
  readonly vista = signal<string | null>(null);

  readonly opcionesEstado: OpcionFiltro[] = [
    { valor: 'activos', etiqueta: 'Por resolver (todos)' },
    ...ESTADOS.map((e) => ({ valor: e.valor, etiqueta: e.etiqueta })),
  ];
  readonly opcionesPrioridad: OpcionFiltro[] = PRIORIDADES.map((p) => ({
    valor: p.valor,
    etiqueta: p.etiqueta,
  }));
  readonly opcionesGrupo: OpcionFiltro[] = GRUPOS.map((g) => ({
    valor: g.valor,
    etiqueta: g.etiqueta,
  }));
  protected readonly fecha = fechaHora;

  readonly listado: ListadoServidor<TicketResumen> = new ListadoServidor<TicketResumen>(
    async (busqueda, pagina, orden) => {
      const bandeja = await this.http.get<Bandeja>(API_TICKETS, {
        busqueda,
        pagina,
        orden,
        estado: this.estados().join(','),
        prioridad: this.prioridades().join(','),
        grupo: this.grupos().join(','),
        vista: this.vista(),
        categoria: this.acotado()?.categoria,
        desde: this.acotado()?.desde,
        hasta: this.acotado()?.hasta,
        resueltos: this.acotado()?.resueltos ? true : undefined,
      });
      this.esTi.set(bandeja.esTi);
      this.puedeRepartir.set(bandeja.puedeRepartir);
      this.puedeCrear.set(bandeja.puedeCrear);
      this.tecnicos.set(bandeja.tecnicos);
      this.resumen.set(bandeja.resumen);
      this.ultimaCarga.set(Date.now());

      return bandeja.tickets as Pagina<TicketResumen>;
    },
  );

  readonly tarjetas = computed<TarjetaBandeja[]>(() => {
    const r = this.resumen();
    const esTi = this.esTi();
    const tarjetas: TarjetaBandeja[] = [
      {
        clave: 'activos',
        titulo: 'Por resolver',
        ayuda: esTi ? 'Todos los que aún no se resuelven' : 'Tus tickets que aún no se resuelven',
        explicacion: esTi
          ? 'Todos los tickets que siguen abiertos (en espera, en atención o esperando al usuario), de cualquier técnico.'
          : 'Tus tickets que TI todavía está atendiendo. Entra a cada uno para ver la conversación.',
        valor: r?.activos ?? 0,
        icono: 'lucideInbox',
        color: 'text-sky-600 bg-sky-500/10',
        vista: null,
        estados: ['activos'],
      },
    ];
    if (esTi) {
      tarjetas.push(
        {
          clave: 'en_espera',
          titulo: 'En espera',
          ayuda: 'Nadie empezó a atenderlos',
          explicacion:
            'Tickets abiertos que ningún técnico empezó a atender. Pasan a En atención cuando su responsable pulsa Atender.',
          valor: r?.enEspera ?? 0,
          icono: 'lucideHourglass',
          color: 'text-orange-600 bg-orange-500/10',
          vista: null,
          estados: ['nuevo'],
        },
        {
          clave: 'asignados',
          titulo: 'Asignados a mí',
          ayuda: 'Pendientes de tu atención',
          explicacion:
            'Los tickets abiertos que tienes a tu cargo. Tómalos, responde y márcalos como resueltos.',
          valor: r?.asignados ?? 0,
          icono: 'lucideUserCheck',
          color: 'text-indigo-600 bg-indigo-500/10',
          vista: 'asignados',
          estados: ['activos'],
        },
        {
          clave: 'sin_asignar',
          titulo: 'Sin asignar',
          ayuda: 'Esperan un responsable',
          explicacion:
            'Tickets abiertos que todavía no tiene ningún técnico. Quien reparte los asigna, o un técnico los toma.',
          valor: r?.sinAsignar ?? 0,
          icono: 'lucideUserX',
          color: 'text-amber-600 bg-amber-500/10',
          vista: 'sin_asignar',
          estados: [],
        },
        {
          clave: 'vencidos',
          titulo: 'Vencidos',
          ayuda: 'Pasaron su plazo de resolución',
          explicacion:
            'Tickets abiertos que pasaron el plazo de resolución de su prioridad. Son los primeros que hay que atender.',
          valor: r?.vencidos ?? 0,
          icono: 'lucideAlarmClock',
          color: 'text-red-600 bg-red-500/10',
          vista: 'vencidos',
          estados: [],
        },
      );
    }
    tarjetas.push({
      clave: 'por_confirmar',
      titulo: 'Por confirmar',
      ayuda: 'Resueltos que esperan tu visto bueno',
      explicacion:
        'Tickets que reportaste y TI ya resolvió. Entra y confirma si quedó bien (se cierra) o di qué sigue fallando. Si no respondes, se cierran solos.',
      valor: r?.resueltosPorConfirmar ?? 0,
      icono: 'lucideCircleCheckBig',
      color: 'text-emerald-600 bg-emerald-500/10',
      vista: 'reportados',
      estados: ['resuelto'],
    });
    tarjetas.push({
      clave: 'cerrados',
      titulo: 'Cerrados',
      ayuda: esTi ? 'Tickets terminados' : 'Tus tickets terminados',
      explicacion:
        'Tickets ya terminados: confirmados o cerrados automáticamente. Durante una semana desde el cierre, quien lo reportó puede reabrirlo; después queda como constancia.',
      valor: r?.cerrados ?? 0,
      icono: 'lucideArchive',
      color: 'text-slate-600 bg-slate-500/10',
      vista: null,
      estados: ['cerrado'],
    });

    return tarjetas;
  });

  readonly hayBandeja = computed(() => this.tarjetas().some((t) => this.esActiva(t)));

  readonly actualizado = computed(() => {
    const carga = this.ultimaCarga();
    this.reloj();

    return carga ? haceCuanto(new Date(carga).toISOString()) : '…';
  });

  private temporizador?: ReturnType<typeof setInterval>;

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado);

    // Cualquier cambio de filtro o bandeja vuelve a la página 1
    effect(() => {
      this.estados();
      this.prioridades();
      this.grupos();
      this.vista();
      this.acotado();
      untracked(() => this.listado.cargar(1).catch((error) => avisos.error(error)));
    });
  }

  /** Con tiempo real la bandeja se recarga sola; el sondeo queda de respaldo */
  private readonly tiempoReal = inject(TiempoRealService);
  private readonly sesion = inject(SesionService);
  private dejarDeEscuchar?: () => void;
  private readonly recargar = agrupar(() => this.listado.cargar().catch(() => undefined));

  ngOnInit(): void {
    if (this.categoriaPedida() || this.desdePedido() || this.hastaPedido()) {
      this.acotado.set({
        categoria: this.categoriaPedida(),
        desde: this.desdePedido(),
        hasta: this.hastaPedido(),
        resueltos: !!this.resueltosPedido(),
        etiqueta: this.etiquetaPedida() ?? 'Desde el dashboard',
      });
    }
    const bandeja = BANDEJAS[this.bandeja() ?? ''];
    if (bandeja) {
      this.vista.set(bandeja.vista);
      this.estados.set([...bandeja.estados]);
    }
    this.dejarDeEscuchar = this.tiempoReal.escuchar((evento) => {
      if (evento.tipo !== 'ticket') {
        return;
      }
      this.recargar();
      // A TI solo se le avisa de los tickets nuevos (como v1), y no a quien ya le llegó su notificación por ese ticket:
      // el técnico asignado ("Te asignaron un ticket") o, si no tiene responsable, quien reparte ("Ticket sin asignar")
      const yo = this.sesion.usuario()?.id;
      const asignadoId = Number(evento.datos['asignadoId'] ?? 0);
      const yaNotificado = asignadoId
        ? asignadoId === yo
        : this.sesion.puede('soporte.tickets.repartir');
      if (
        evento.datos['accion'] === 'creado' &&
        this.sesion.puede('soporte.tickets.ver-todos') &&
        evento.datos['actorId'] !== yo &&
        !yaNotificado
      ) {
        avisos.info(`Nuevo ticket ${evento.datos['codigo']}`);
      }
    });
    this.temporizador = setInterval(() => {
      this.reloj.set(Date.now());
      if (document.visibilityState === 'visible') {
        this.listado.cargar().catch(() => undefined);
      }
    }, ACTUALIZAR_CADA_MS);
  }

  ngOnDestroy(): void {
    this.dejarDeEscuchar?.();
    clearInterval(this.temporizador);
  }

  hace(iso: string): string {
    this.reloj();

    return haceCuanto(iso);
  }

  esActiva(tarjeta: TarjetaBandeja): boolean {
    const mismos = [...this.estados()].sort().join(',') === [...tarjeta.estados].sort().join(',');

    return this.vista() === tarjeta.vista && mismos;
  }

  /** Una tarjeta fija la vista y el estado; null vuelve a "todos" */
  elegir(tarjeta: TarjetaBandeja | null): void {
    this.vista.set(tarjeta?.vista ?? null);
    this.estados.set(tarjeta ? [...tarjeta.estados] : []);
  }

  /** El responsable está entre los técnicos que se pueden elegir (si no, se muestra igual en el select) */
  esTecnico(id: number): boolean {
    return this.tecnicos().some((tecnico) => tecnico.id === id);
  }

  async asignar(ticket: TicketResumen, valor: string): Promise<void> {
    const asignadoId = valor ? Number(valor) : null;
    try {
      await this.http.post(`${API_TICKETS}/${ticket.id}/asignar`, { asignadoId });
      const tecnico = this.tecnicos().find((t) => t.id === asignadoId);
      avisos.exito(
        tecnico
          ? `${ticket.codigo} asignado a ${tecnico.name}.`
          : `Se quitó el responsable de ${ticket.codigo}.`,
      );
    } catch (error) {
      avisos.error(error);
    }
    await this.listado.cargar();
  }
}
