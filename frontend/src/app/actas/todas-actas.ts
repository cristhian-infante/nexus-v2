import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBan,
  lucideBellRing,
  lucideEllipsis,
  lucideEye,
  lucideFileX,
  lucidePencil,
  lucidePrinter,
  lucideTrash2,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ListadoServidor } from '../compartido/listado';
import { Indicador, TonoIndicador } from '../compartido/indicador';
import { OrdenColumna } from '../compartido/orden-columna';
import { Paginacion } from '../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { CONFIGURACION } from '../nucleo/configuracion';
import { SesionService } from '../nucleo/sesion.service';
import {
  ConteosActas,
  ESTADOS_ACTA,
  EstadoActa,
  FilaActa,
  TIPOS_ACTA,
  TipoActa,
  accionesDeActa,
  sePuedeRecordar,
} from './actas.modelo';
import { SelectorBuscable } from '../compartido/selector-buscable';
import { VisorDocumento } from '../compartido/visor-documento';
import { EditarActa } from './editar-acta';
import { conservarEnUrl } from '../compartido/listado-en-url';

const API = '/api/inventario/actas/todas';
const API_ACTAS = '/api/inventario/actas';

/** Lo que se hace desde las acciones de la fila pidiendo un motivo */
type AccionConMotivo = 'eliminar' | 'anular' | 'sin-firma';

/**
 * Todas las actas del sistema (inventario.actas.ver-todas): estadísticas, filtros y búsqueda; 20 por página. Desde
 * las acciones de cada fila TI edita o elimina una que nadie firmó (pendiente o rechazada) y anula una firmada. Una
 * pendiente se edita aquí mismo, en un modal; una rechazada se regenera en su ficha.
 */
@Component({
  selector: 'nx-todas-actas',
  imports: [
    EditarActa,
    VisorDocumento,
    SelectorBuscable,
    RouterLink,
    DatePipe,
    FormsModule,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTableImports,
    HlmTextareaImports,
    Indicador,
    Paginacion,
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
  ],
  providers: [
    provideIcons({
      lucideBan,
      lucideBellRing,
      lucideEllipsis,
      lucideEye,
      lucideFileX,
      lucidePencil,
      lucidePrinter,
      lucideTrash2,
    }),
  ],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Todas las actas</h1>
        <p class="text-sm text-muted-foreground">
          Supervisa todas las actas de entrega, devolución y venta del sistema
        </p>
      </div>

      <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <!-- Cada tarjeta filtra la tabla por su estado; tocarla otra vez (o "Total") quita el filtro -->
        @for (tarjeta of tarjetas; track tarjeta.clave) {
          <button
            type="button"
            class="rounded-xl text-left"
            [attr.aria-pressed]="tarjeta.estado !== '' && estado() === tarjeta.estado"
            [title]="tarjeta.estado ? 'Ver solo las ' + tarjeta.nombre.toLowerCase() : 'Ver todas'"
            (click)="
              filtrarEstado(
                tarjeta.estado !== '' && estado() !== tarjeta.estado ? tarjeta.estado : ''
              )
            "
          >
            <nx-indicador
              [valor]="conteos()?.[tarjeta.clave]"
              [etiqueta]="tarjeta.nombre"
              [icono]="tarjeta.icono"
              [tono]="tarjeta.tono"
              [activo]="tarjeta.estado !== '' && estado() === tarjeta.estado"
            />
          </button>
        }
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <input
          hlmInput
          class="w-full max-w-sm"
          placeholder="Buscar por código, equipo o persona..."
          [value]="listado.busqueda()"
          (input)="listado.buscar($any($event.target).value)"
        />
        <select
          class="h-9 rounded-md border bg-background px-2 text-sm"
          aria-label="Tipo"
          [value]="tipo()"
          (change)="filtrarTipo($any($event.target).value)"
        >
          <option value="" [selected]="!tipo()">Todos los tipos</option>
          @for (t of listaTipos; track t[0]) {
            <option [value]="t[0]" [selected]="t[0] === tipo()">{{ t[1].nombre }}</option>
          }
        </select>
        <select
          class="h-9 rounded-md border bg-background px-2 text-sm"
          aria-label="Estado"
          [value]="estado()"
          (change)="filtrarEstado($any($event.target).value)"
        >
          <option value="" [selected]="!estado()">Todos los estados</option>
          @for (e of listaEstados; track e[0]) {
            <option [value]="e[0]" [selected]="e[0] === estado()">{{ e[1].nombre }}</option>
          }
        </select>
        @if (tipo() || estado() || listado.busqueda()) {
          <button hlmBtn variant="ghost" size="sm" (click)="limpiar()">Limpiar filtros</button>
        }
        @if (puedeRecordar() && (conteos()?.pendientes ?? 0) > 0) {
          <button
            hlmBtn
            variant="outline"
            size="sm"
            class="ml-auto"
            [disabled]="recordando()"
            title="Avisa a cada persona con un acta pendiente que aún no se recordó hoy"
            (click)="recordarTodas()"
          >
            <ng-icon name="lucideBellRing" class="mr-1.5" />
            {{ recordando() ? 'Recordando…' : 'Recordar firma a todos (' + conteos()?.pendientes + ')' }}
          </button>
        }
      </div>

      <div hlmTableContainer class="rounded-xl border">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh nxOrden="codigo" [listado]="listado">Código</th>
              <th hlmTh nxOrden="tipo" [listado]="listado">Tipo</th>
              <th hlmTh nxOrden="equipo" [listado]="listado">Equipo</th>
              <th hlmTh nxOrden="persona" [listado]="listado">Beneficiario</th>
              <th hlmTh nxOrden="estado" [listado]="listado">Estado</th>
              <th hlmTh nxOrden="fecha" [listado]="listado">Fecha</th>
              <th hlmTh class="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (acta of listado.filas(); track acta.id) {
              <tr hlmTr>
                <td hlmTd>
                  <a
                    class="font-mono font-semibold hover:underline"
                    [routerLink]="['/inventario/actas', acta.id]"
                    >{{ acta.codigo }}</a
                  >
                  @if (acta.version > 1) {
                    <span class="ml-1 rounded bg-muted px-1 font-mono text-xs text-muted-foreground"
                      >v{{ acta.version }}</span
                    >
                  }
                </td>
                <td hlmTd>
                  <span
                    class="rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                    [class]="tipos[acta.tipo].clase"
                    >{{ tipos[acta.tipo].nombre }}</span
                  >
                </td>
                <td hlmTd>
                  <div class="font-mono">{{ acta.etiqueta ?? '—' }}</div>
                  <div class="text-xs text-muted-foreground">{{ acta.equipo ?? '' }}</div>
                </td>
                <td hlmTd>{{ acta.persona ?? '—' }}</td>
                <td hlmTd>
                  <span
                    class="rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                    [class]="estados[acta.estado].clase"
                    >{{ estados[acta.estado].nombre }}</span
                  >
                  @if (acta.estado === 'APROBADO' && acta.aprobadaEn) {
                    <div class="mt-1 text-xs text-muted-foreground">
                      {{ acta.aprobadaEn | date: 'dd/MM/yyyy' }}
                    </div>
                  }
                  @if (acta.estado === 'PENDIENTE') {
                    @if (acta.sinFormaDeAvisar) {
                      <div class="mt-1 text-xs text-amber-700 dark:text-amber-400" title="Agrega su correo en Personas o pídele que firme en papel">
                        Sin usuario ni correo
                      </div>
                    } @else if (acta.firmaRecordadaEn) {
                      <div class="mt-1 text-xs text-muted-foreground">
                        Recordada {{ acta.firmaRecordadaEn | date: 'dd/MM' }}{{ (acta.firmaRecordatorios ?? 0) > 1 ? ' · ' + acta.firmaRecordatorios + ' veces' : '' }}
                      </div>
                    }
                  }
                </td>
                <td hlmTd>{{ acta.creadaEn | date: 'dd/MM/yyyy' }}</td>
                <td hlmTd class="text-right">
                  <button
                    hlmBtn
                    size="icon-sm"
                    variant="ghost"
                    [hlmDropdownMenuTrigger]="acciones"
                    align="end"
                    [attr.aria-label]="'Acciones de ' + acta.codigo"
                    title="Acciones"
                  >
                    <ng-icon name="lucideEllipsis" />
                  </button>
                  <ng-template #acciones>
                    <hlm-dropdown-menu class="w-48">
                      <a hlmDropdownMenuItem [routerLink]="['/inventario/actas', acta.id]"
                        ><ng-icon name="lucideEye" />Ver</a
                      >
                      @if (puedePdf()) {
                        <button
                          hlmDropdownMenuItem
                          (click)="
                            documentoAbierto.set({
                              url: urlPdf(acta),
                              titulo: 'Acta ' + acta.codigo,
                            })
                          "
                        >
                          <ng-icon name="lucidePrinter" />Ver PDF
                        </button>
                      }
                      @if (puedeEditar(acta)) {
                        @if (acta.estado === 'PENDIENTE') {
                          <button hlmDropdownMenuItem (click)="editar(acta)">
                            <ng-icon name="lucidePencil" />Editar
                          </button>
                        } @else {
                          <a
                            hlmDropdownMenuItem
                            [routerLink]="['/inventario/actas', acta.id]"
                            [queryParams]="{ editar: 1 }"
                            ><ng-icon name="lucidePencil" />Editar</a
                          >
                        }
                      }
                      @if (puedeRecordar() && acta.estado === 'PENDIENTE') {
                        <button
                          hlmDropdownMenuItem
                          [disabled]="!sePuedeRecordar(acta, hoy)"
                          [title]="
                            acta.sinFormaDeAvisar
                              ? 'La persona no tiene usuario ni correo'
                              : sePuedeRecordar(acta, hoy)
                                ? ''
                                : 'Ya se le recordó hoy'
                          "
                          (click)="recordar(acta)"
                        >
                          <ng-icon name="lucideBellRing" />Recordar firma
                        </button>
                      }
                      @if (puedeCerrarSinFirma(acta)) {
                        <button hlmDropdownMenuItem (click)="abrir('sin-firma', acta)">
                          <ng-icon name="lucideFileX" />Cerrar sin firma
                        </button>
                      }
                      @if (puedeEliminar(acta)) {
                        <button
                          hlmDropdownMenuItem
                          class="text-destructive"
                          (click)="abrir('eliminar', acta)"
                        >
                          <ng-icon name="lucideTrash2" />Eliminar
                        </button>
                      }
                      @if (puedeAnular(acta)) {
                        <button
                          hlmDropdownMenuItem
                          class="text-destructive"
                          (click)="abrir('anular', acta)"
                        >
                          <ng-icon name="lucideBan" />Anular
                        </button>
                      }
                    </hlm-dropdown-menu>
                  </ng-template>
                </td>
              </tr>
            } @empty {
              <tr hlmTr>
                <td
                  hlmTd
                  colspan="7"
                  class="py-8 text-center text-muted-foreground"
                  [attr.aria-busy]="listado.cargando()"
                >
                  {{ listado.cargando() ? 'Cargando...' : 'No hay actas para mostrar.' }}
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
    <nx-visor-documento
      [url]="documentoAbierto()?.url ?? null"
      [titulo]="documentoAbierto()?.titulo ?? null"
      (cerrar)="documentoAbierto.set(null)"
    />

    <!-- Editar una pendiente sin salir de la lista -->
    <nx-editar-acta
      [(abierto)]="editorAbierto"
      [actaId]="actaEnEdicion()"
      (guardado)="alGuardarEdicion()"
    />

    <!-- Eliminar (pendiente o rechazada) o anular (firmada), siempre con su motivo -->
    <hlm-dialog [state]="accion() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        @if (accion(); as pedido) {
          <form class="space-y-4" (ngSubmit)="confirmar()">
            <hlm-dialog-header>
              @if (pedido.tipo === 'eliminar') {
                <h3 hlmDialogTitle>Eliminar el acta {{ pedido.acta.codigo }}</h3>
                <p hlmDialogDescription>
                  El acta deja de estar en la lista y ya no se podrá firmar. La asignación sigue
                  vigente, pero queda sin acta: podrás generarle otra.
                </p>
              } @else if (pedido.tipo === 'sin-firma') {
                <h3 hlmDialogTitle>Cerrar sin firma el acta {{ pedido.acta.codigo }}</h3>
                <p hlmDialogDescription>
                  Deja de esperar la firma y queda en el historial con su motivo. La asignación o
                  devolución que registra no cambia.
                </p>
              } @else {
                <h3 hlmDialogTitle>Anular el acta {{ pedido.acta.codigo }}</h3>
                <p hlmDialogDescription>
                  El acta está firmada y tiene valor legal: no se borra. Queda marcada como anulada,
                  con su motivo, y sigue visible con su PDF.
                </p>
              }
            </hlm-dialog-header>

            <div class="space-y-1.5">
              <label hlmLabel for="motivo-accion-acta">Motivo</label>
              <textarea
                hlmTextarea
                id="motivo-accion-acta"
                name="motivo"
                rows="3"
                maxlength="500"
                class="w-full"
                [placeholder]="
                  pedido.tipo === 'eliminar'
                    ? 'Se generó por error / datos equivocados…'
                    : pedido.tipo === 'sin-firma'
                      ? 'Ya no está en la empresa / se generó por error…'
                      : 'Se firmó con datos equivocados…'
                "
                [disabled]="guardando()"
                [(ngModel)]="motivo"
              ></textarea>
              @if (errores()['motivo']) {
                <p class="text-sm text-destructive">{{ errores()['motivo'] }}</p>
              }
              @if (errores()['general']) {
                <p class="text-sm text-destructive">{{ errores()['general'] }}</p>
              }
            </div>

            <hlm-dialog-footer>
              <button
                hlmBtn
                type="button"
                variant="outline"
                [disabled]="guardando()"
                (click)="cerrar()"
              >
                Cancelar
              </button>
              <button
                hlmBtn
                type="submit"
                [variant]="pedido.tipo === 'sin-firma' ? 'default' : 'destructive'"
                [disabled]="guardando() || motivo.trim().length < 5"
              >
                @if (pedido.tipo === 'eliminar') {
                  {{ guardando() ? 'Eliminando...' : 'Eliminar acta' }}
                } @else if (pedido.tipo === 'sin-firma') {
                  {{ guardando() ? 'Cerrando...' : 'Cerrar sin firma' }}
                } @else {
                  {{ guardando() ? 'Anulando...' : 'Anular acta' }}
                }
              </button>
            </hlm-dialog-footer>
          </form>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class TodasActas implements OnInit {
  /** El documento abierto en el visor (sin abrir otra pestaña) */
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);

  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  private readonly sesion = inject(SesionService);

  protected readonly tipos = TIPOS_ACTA;
  protected readonly estados = ESTADOS_ACTA;
  protected readonly listaTipos = Object.entries(TIPOS_ACTA);
  protected readonly listaEstados = Object.entries(ESTADOS_ACTA);
  protected readonly tarjetas: {
    clave: keyof ConteosActas;
    nombre: string;
    icono: string;
    tono: TonoIndicador;
    estado: EstadoActa | '';
  }[] = [
    {
      clave: 'pendientes',
      nombre: 'Pendientes',
      icono: 'lucideClock',
      tono: 'aviso',
      estado: 'PENDIENTE',
    },
    {
      clave: 'aprobadas',
      nombre: 'Aprobadas',
      icono: 'lucideCircleCheck',
      tono: 'exito',
      estado: 'APROBADO',
    },
    {
      clave: 'porRevisar',
      nombre: 'En papel por revisar',
      icono: 'lucideTriangleAlert',
      tono: 'aviso',
      estado: 'EN_REVISION',
    },
    {
      clave: 'rechazadas',
      nombre: 'Rechazadas',
      icono: 'lucideCircleX',
      tono: 'peligro',
      estado: 'RECHAZADO',
    },
    {
      clave: 'anuladas',
      nombre: 'Anuladas',
      icono: 'lucideBan',
      tono: 'neutro',
      estado: 'ANULADO',
    },
    { clave: 'total', nombre: 'Total', icono: 'lucideFiles', tono: 'neutro', estado: '' },
  ];

  readonly tipo = signal<TipoActa | ''>('');
  readonly estado = signal<EstadoActa | ''>('');
  readonly conteos = signal<ConteosActas | null>(null);
  readonly listado = new ListadoServidor<FilaActa>((buscar, pagina, orden) =>
    this.http.get<Pagina<FilaActa>>(API, {
      tipo: this.tipo(),
      estado: this.estado(),
      buscar,
      pagina,
      orden,
    }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, { tipo: this.tipo, estado: this.estado });
  }

  /** ?estado=EN_REVISION (desde el dashboard): abre filtrada por ese estado */
  readonly estadoPedido = input<string | undefined>(undefined, { alias: 'estado' });

  /** El diálogo abierto: eliminar, anular o cerrar sin firma esta acta */
  readonly accion = signal<{ tipo: AccionConMotivo; acta: FilaActa } | null>(null);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});
  motivo = '';

  /** El acta pendiente que se edita en el modal, sin ir a su ficha */
  readonly actaEnEdicion = signal<number | null>(null);
  readonly editorAbierto = signal(false);

  ngOnInit(): void {
    if (this.estadoPedido()) {
      this.estado.set(this.estadoPedido() as EstadoActa);
    }
    this.listado.cargar(1).catch(avisos.error);
    this.cargarConteos();
  }

  /**
   * Al volver de la ficha de un acta (firmada, cerrada o corregida allí): la tabla sigue en su página, filtros y
   * búsqueda, y solo se actualizan sus filas y los contadores.
   */
  alVolver(): Promise<void> {
    this.cargarConteos();

    return this.listado.refrescar().catch((error) => {
      avisos.error(error);
    });
  }

  private cargarConteos(): void {
    this.http
      .get<ConteosActas>(`${API}/conteos`)
      .then((conteos) => this.conteos.set(conteos))
      .catch(avisos.error);
  }

  /** Pendiente: se corrige en un modal aquí mismo; rechazada: se corrige y se reenvía (en la página del acta) */
  puedeEditar(acta: FilaActa): boolean {
    return accionesDeActa(acta).editar && this.sesion.puede('inventario.actas.regenerar');
  }

  /** Nadie la firmó (pendiente o rechazada): se elimina con su motivo */
  puedeEliminar(acta: FilaActa): boolean {
    return accionesDeActa(acta).eliminar && this.sesion.puede('inventario.actas.eliminar');
  }

  /** Firmada: no se borra, se anula con su motivo */
  puedeAnular(acta: FilaActa): boolean {
    return accionesDeActa(acta).anular && this.sesion.puede('inventario.actas.anular');
  }

  protected readonly sePuedeRecordar = sePuedeRecordar;
  /** Hoy (AAAA-MM-DD, hora local): una misma acta se recuerda una vez al día */
  protected readonly hoy = new Date().toLocaleDateString('en-CA');
  readonly recordando = signal(false);

  /** Recordar la firma lo hace quien corrige actas */
  puedeRecordar(): boolean {
    return this.sesion.puede('inventario.actas.regenerar');
  }

  /** Le recuerda a la persona que firme (campana, correo y Teams; sin usuario, al correo de su ficha) */
  async recordar(acta: FilaActa): Promise<void> {
    try {
      const { via } = await this.http.post<{ via: 'USUARIO' | 'CORREO' }>(`${API_ACTAS}/${acta.id}/recordar-firma`, {});
      avisos.exito(
        via === 'CORREO'
          ? `Recordatorio enviado al correo de ${acta.persona ?? 'la persona'} (no tiene usuario en ORVEX).`
          : `Recordatorio enviado a ${acta.persona ?? 'la persona'}.`,
      );
      this.listado.cargar(this.listado.pagina()).catch(avisos.error);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      avisos.error(errorApi.estado === 422 ? (errorApi.errores['general'] ?? errorApi.message) : errorApi);
    }
  }

  /** Recuerda a todas las pendientes que aún no se recordaron hoy */
  async recordarTodas(): Promise<void> {
    this.recordando.set(true);
    try {
      const resultado = await this.http.post<{ recordadas: number; sinFormaDeAvisar: string[] }>(
        `${API_ACTAS}/recordar-firmas`,
        {},
      );
      if (resultado.recordadas) {
        avisos.exito(
          `${resultado.recordadas} ${resultado.recordadas === 1 ? 'recordatorio enviado' : 'recordatorios enviados'}.`,
        );
      } else {
        avisos.exito('No había actas por recordar: las pendientes ya se recordaron hoy.');
      }
      if (resultado.sinFormaDeAvisar.length) {
        avisos.error(
          `Sin usuario ni correo para avisar: ${resultado.sinFormaDeAvisar.join(', ')}. Agrega su correo en Personas o pide que firmen en papel.`,
        );
      }
      this.listado.cargar(this.listado.pagina()).catch(avisos.error);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.recordando.set(false);
    }
  }

  /** Pendiente que nadie va a firmar: se cierra sin firma con su motivo, sin entrar a su ficha */
  puedeCerrarSinFirma(acta: FilaActa): boolean {
    return accionesDeActa(acta).cerrarSinFirma && this.sesion.puede('inventario.actas.regenerar');
  }

  /** Abre el editor de una pendiente aquí mismo */
  editar(acta: FilaActa): void {
    this.actaEnEdicion.set(acta.id);
    this.editorAbierto.set(true);
  }

  /** Guardada la edición: la fila refleja lo corregido */
  alGuardarEdicion(): void {
    this.listado.cargar(this.listado.pagina()).catch(avisos.error);
  }

  abrir(tipo: AccionConMotivo, acta: FilaActa): void {
    this.motivo = '';
    this.errores.set({});
    this.accion.set({ tipo, acta });
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.accion.set(null);
    }
  }

  /** Elimina, anula o cierra sin firma; los errores 422 quedan en el diálogo y, si sale bien, se recargan la lista y los contadores */
  async confirmar(): Promise<void> {
    const pedido = this.accion();
    if (!pedido) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const ruta = pedido.tipo === 'sin-firma' ? 'cerrar-sin-firma' : pedido.tipo;
      await this.http.post(`${API_ACTAS}/${pedido.acta.id}/${ruta}`, {
        motivo: this.motivo.trim(),
      });
      this.guardando.set(false);
      this.accion.set(null);
      avisos.exito(
        pedido.tipo === 'eliminar'
          ? `Acta ${pedido.acta.codigo} eliminada. La asignación quedó sin acta.`
          : pedido.tipo === 'sin-firma'
            ? `Acta ${pedido.acta.codigo} cerrada sin firma: ya no espera la firma de nadie.`
            : `Acta ${pedido.acta.codigo} anulada. Sigue visible con su motivo.`,
      );
      this.listado.cargar(this.listado.pagina()).catch(avisos.error);
      this.cargarConteos();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  /** Imprimir el acta en PDF (como en la ficha) */
  puedePdf(): boolean {
    return this.sesion.puede('inventario.actas.descargar-pdf');
  }

  urlPdf(acta: FilaActa): string {
    return `${this.apiUrl}/api/inventario/actas/${acta.id}/pdf`;
  }

  filtrarTipo(tipo: TipoActa | ''): void {
    this.tipo.set(tipo);
    this.listado.cargar(1).catch(avisos.error);
  }

  filtrarEstado(estado: EstadoActa | ''): void {
    this.estado.set(estado);
    this.listado.cargar(1).catch(avisos.error);
  }

  limpiar(): void {
    this.tipo.set('');
    this.estado.set('');
    this.listado.busqueda.set('');
    this.listado.cargar(1).catch(avisos.error);
  }
}
