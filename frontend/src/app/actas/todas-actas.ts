import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucideEye, lucidePrinter } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../compartido/listado';
import { Indicador, TonoIndicador } from '../compartido/indicador';
import { OrdenColumna } from '../compartido/orden-columna';
import { Paginacion } from '../compartido/paginacion';
import { ApiService, Pagina } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { CONFIGURACION } from '../nucleo/configuracion';
import { SesionService } from '../nucleo/sesion.service';
import { ConteosActas, ESTADOS_ACTA, EstadoActa, FilaActa, TIPOS_ACTA, TipoActa } from './actas.modelo';
import { SelectorBuscable } from '../compartido/selector-buscable';
import { VisorDocumento } from '../compartido/visor-documento';

const API = '/api/inventario/actas/todas';

/** Todas las actas del sistema (inventario.actas.ver-todas): estadísticas, filtros y búsqueda; 20 por página. */
@Component({
  selector: 'nx-todas-actas',
  imports: [VisorDocumento, SelectorBuscable, RouterLink, DatePipe, HlmButtonImports, HlmInputImports, HlmTableImports, Indicador, Paginacion, OrdenColumna, NgIcon, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucideEye, lucidePrinter })],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Todas las actas</h1>
        <p class="text-sm text-muted-foreground">Supervisa todas las actas de entrega, devolución y venta del sistema</p>
      </div>

      <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
        <!-- Cada tarjeta filtra la tabla por su estado; tocarla otra vez (o "Total") quita el filtro -->
        @for (tarjeta of tarjetas; track tarjeta.clave) {
          <button
            type="button"
            class="rounded-xl text-left"
            [attr.aria-pressed]="tarjeta.estado !== '' && estado() === tarjeta.estado"
            [title]="tarjeta.estado ? 'Ver solo las ' + tarjeta.nombre.toLowerCase() : 'Ver todas'"
            (click)="filtrarEstado(tarjeta.estado !== '' && estado() !== tarjeta.estado ? tarjeta.estado : '')"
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
        <select class="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Tipo" [value]="tipo()" (change)="filtrarTipo($any($event.target).value)">
          <option value="" [selected]="!tipo()">Todos los tipos</option>
          @for (t of listaTipos; track t[0]) {
            <option [value]="t[0]" [selected]="t[0] === tipo()">{{ t[1].nombre }}</option>
          }
        </select>
        <select class="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Estado" [value]="estado()" (change)="filtrarEstado($any($event.target).value)">
          <option value="" [selected]="!estado()">Todos los estados</option>
          @for (e of listaEstados; track e[0]) {
            <option [value]="e[0]" [selected]="e[0] === estado()">{{ e[1].nombre }}</option>
          }
        </select>
        @if (tipo() || estado() || listado.busqueda()) {
          <button hlmBtn variant="ghost" size="sm" (click)="limpiar()">Limpiar filtros</button>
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
                  <a class="font-mono font-semibold hover:underline" [routerLink]="['/inventario/actas', acta.id]">{{ acta.codigo }}</a>
                  @if (acta.version > 1) {
                    <span class="ml-1 rounded bg-muted px-1 font-mono text-xs text-muted-foreground">v{{ acta.version }}</span>
                  }
                </td>
                <td hlmTd>
                  <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" [class]="tipos[acta.tipo].clase">{{ tipos[acta.tipo].nombre }}</span>
                </td>
                <td hlmTd>
                  <div class="font-mono">{{ acta.etiqueta ?? '—' }}</div>
                  <div class="text-xs text-muted-foreground">{{ acta.equipo ?? '' }}</div>
                </td>
                <td hlmTd>{{ acta.persona ?? '—' }}</td>
                <td hlmTd>
                  <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" [class]="estados[acta.estado].clase">{{ estados[acta.estado].nombre }}</span>
                  @if (acta.estado === 'APROBADO' && acta.aprobadaEn) {
                    <div class="mt-1 text-xs text-muted-foreground">{{ acta.aprobadaEn | date: 'dd/MM/yyyy' }}</div>
                  }
                </td>
                <td hlmTd>{{ acta.creadaEn | date: 'dd/MM/yyyy' }}</td>
                <td hlmTd class="text-right">
                  <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + acta.codigo" title="Acciones">
                    <ng-icon name="lucideEllipsis" />
                  </button>
                  <ng-template #acciones>
                    <hlm-dropdown-menu class="w-48">
                      <a hlmDropdownMenuItem [routerLink]="['/inventario/actas', acta.id]"><ng-icon name="lucideEye" />Ver</a>
                      @if (puedePdf()) {
                        <button hlmDropdownMenuItem (click)="documentoAbierto.set({ url: urlPdf(acta), titulo: 'Acta ' + acta.codigo })"><ng-icon name="lucidePrinter" />Ver PDF</button>
                      }
                    </hlm-dropdown-menu>
                  </ng-template>
                </td>
              </tr>
            } @empty {
              <tr hlmTr>
                <td hlmTd colspan="7" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">{{ listado.cargando() ? 'Cargando...' : 'No hay actas para mostrar.' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
    </div>
    <nx-visor-documento [url]="documentoAbierto()?.url ?? null" [titulo]="documentoAbierto()?.titulo ?? null" (cerrar)="documentoAbierto.set(null)" />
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
  protected readonly tarjetas: { clave: keyof ConteosActas; nombre: string; icono: string; tono: TonoIndicador; estado: EstadoActa | '' }[] = [
    { clave: 'pendientes', nombre: 'Pendientes', icono: 'lucideClock', tono: 'aviso', estado: 'PENDIENTE' },
    { clave: 'aprobadas', nombre: 'Aprobadas', icono: 'lucideCircleCheck', tono: 'exito', estado: 'APROBADO' },
    { clave: 'porRevisar', nombre: 'En papel por revisar', icono: 'lucideTriangleAlert', tono: 'aviso', estado: 'EN_REVISION' },
    { clave: 'rechazadas', nombre: 'Rechazadas', icono: 'lucideCircleX', tono: 'peligro', estado: 'RECHAZADO' },
    { clave: 'total', nombre: 'Total', icono: 'lucideFiles', tono: 'neutro', estado: '' },
  ];

  readonly tipo = signal<TipoActa | ''>('');
  readonly estado = signal<EstadoActa | ''>('');
  readonly conteos = signal<ConteosActas | null>(null);
  readonly listado = new ListadoServidor<FilaActa>((buscar, pagina, orden) =>
    this.http.get<Pagina<FilaActa>>(API, { tipo: this.tipo(), estado: this.estado(), buscar, pagina, orden }),
  );

  /** ?estado=EN_REVISION (desde el dashboard): abre filtrada por ese estado */
  readonly estadoPedido = input<string | undefined>(undefined, { alias: 'estado' });

  ngOnInit(): void {
    if (this.estadoPedido()) {
      this.estado.set(this.estadoPedido() as EstadoActa);
    }
    this.listado.cargar(1).catch(avisos.error);
    this.http
      .get<ConteosActas>(`${API}/conteos`)
      .then((conteos) => this.conteos.set(conteos))
      .catch(avisos.error);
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
