import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideEllipsis,
  lucidePencil,
  lucideEye,
  lucidePrinter,
  lucideSignature,
  lucideUpload,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../compartido/listado';
import { OrdenColumna } from '../compartido/orden-columna';
import { Paginacion } from '../compartido/paginacion';
import { ApiService, Pagina } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { CONFIGURACION } from '../nucleo/configuracion';
import { SesionService } from '../nucleo/sesion.service';
import {
  ConteosActas,
  ESTADOS_ACTA,
  EstadoActa,
  FilaActa,
  TIPOS_ACTA,
  accionesDeActa,
} from './actas.modelo';
import { EditarActa } from './editar-acta';
import { VisorDocumento } from '../compartido/visor-documento';
import { conservarEnUrl } from '../compartido/listado-en-url';

const API = '/api/inventario/actas';

/** Mensaje cuando una pestaña no tiene actas (ActaEmptyState de v1) */
const VACIO: Record<EstadoActa, { titulo: string; descripcion: string }> = {
  PENDIENTE: {
    titulo: 'No tienes actas pendientes',
    descripcion: 'Cuando te asignen un equipo, aparecerá aquí para que firmes.',
  },
  APROBADO: {
    titulo: 'No hay actas aprobadas',
    descripcion: 'Las actas que apruebes aparecerán en esta sección.',
  },
  RECHAZADO: {
    titulo: 'No hay actas rechazadas',
    descripcion: 'Las actas que rechaces aparecerán aquí con su motivo.',
  },
  EN_REVISION: { titulo: 'No hay actas por revisar', descripcion: 'Las que subas firmadas en papel aparecerán aquí hasta que TI las revise.' },
  SIN_FIRMA: {
    titulo: 'No hay actas cerradas sin firma',
    descripcion: 'Las que TI cerró sin tu firma aparecerán aquí con su motivo.',
  },
  ANULADO: {
    titulo: 'No hay actas anuladas',
    descripcion: 'Las actas firmadas que TI anule aparecerán aquí con su motivo.',
  },
};

/** "Mis actas": las actas de los equipos asignados al usuario, por estado (15 por página). */
@Component({
  selector: 'nx-mis-actas',
  imports: [
    VisorDocumento,
    RouterLink,
    DatePipe,
    HlmButtonImports,
    HlmTableImports,
    Paginacion,
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
    EditarActa,
  ],
  providers: [
    provideIcons({
      lucideEllipsis,
      lucideEye,
      lucidePencil,
      lucidePrinter,
      lucideSignature,
      lucideUpload,
    }),
  ],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Mis actas</h1>
        <p class="text-sm text-muted-foreground">
          Revisa y aprueba las actas de tus equipos asignados
        </p>
      </div>

      <div class="inline-flex w-full max-w-md rounded-lg bg-muted p-1" role="tablist">
        @for (pestana of pestanas; track pestana.estado) {
          <button
            type="button"
            role="tab"
            class="flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
            [class]="
              estado() === pestana.estado
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            "
            [attr.aria-selected]="estado() === pestana.estado"
            (click)="elegir(pestana.estado)"
          >
            {{ pestana.nombre }}
            @if (conteos()?.[pestana.conteo]; as cantidad) {
              <span
                class="rounded-full bg-secondary px-2 text-xs tabular-nums text-secondary-foreground"
                >{{ cantidad }}</span
              >
            }
          </button>
        }
      </div>

      @if (!listado.cargando() && listado.filas().length === 0) {
        <div
          class="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-4 py-12 text-center"
        >
          <h3 class="mb-1 text-lg font-semibold">{{ vacio[estado()].titulo }}</h3>
          <p class="max-w-sm text-sm text-muted-foreground">{{ vacio[estado()].descripcion }}</p>
        </div>
      } @else {
        <!-- En el celular (donde se suele firmar): tarjetas; desde md, la tabla -->
        <div class="space-y-2 md:hidden">
          @for (acta of listado.filas(); track acta.id) {
            <a
              class="block rounded-xl border bg-card p-3.5 shadow-xs active:bg-muted"
              [routerLink]="['/inventario/actas', acta.id]"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono font-semibold">{{ acta.codigo }}</span>
                <span
                  class="rounded-full px-2 py-0.5 text-xs font-semibold"
                  [class]="estados[acta.estado].clase"
                  >{{ estados[acta.estado].nombre }}</span
                >
              </div>
              <p class="text-sm">
                {{ tipos[acta.tipo].nombre }} ·
                <span class="font-mono">{{ acta.etiqueta ?? '—' }}</span>
              </p>
              <p class="text-xs text-muted-foreground">
                {{ acta.equipo ?? '' }} · {{ acta.creadaEn | date: 'dd/MM/yyyy' }}
              </p>
              @if (acta.estado === 'PENDIENTE') {
                <span
                  class="mt-2 inline-block rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
                  >Revisar y firmar</span
                >
              }
            </a>
          }
        </div>

        <div hlmTableContainer class="hidden rounded-xl border md:block">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh nxOrden="codigo" [listado]="listado">Código</th>
                <th hlmTh nxOrden="tipo" [listado]="listado">Tipo</th>
                <th hlmTh nxOrden="equipo" [listado]="listado">Equipo</th>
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
                      <span
                        class="ml-1 rounded bg-muted px-1 font-mono text-xs text-muted-foreground"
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
                  <td hlmTd>
                    <span
                      class="rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                      [class]="estados[acta.estado].clase"
                      >{{ estados[acta.estado].nombre }}</span
                    >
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
                        @if (acta.estado === 'PENDIENTE') {
                          <a hlmDropdownMenuItem [routerLink]="['/inventario/actas', acta.id]"
                            ><ng-icon name="lucideSignature" />Revisar y firmar</a
                          >
                          <!-- La otra forma: imprimirla, firmarla a mano y subirla -->
                          @if (acta.tipo !== 'VENTA') {
                            <a
                              hlmDropdownMenuItem
                              [routerLink]="['/inventario/actas', acta.id]"
                              [queryParams]="{ subir: 1 }"
                              ><ng-icon name="lucideUpload" />Subir acta firmada</a
                            >
                          }
                        } @else {
                          <a hlmDropdownMenuItem [routerLink]="['/inventario/actas', acta.id]"
                            ><ng-icon name="lucideEye" />Ver</a
                          >
                          @if (acta.estado === 'EN_REVISION') {
                            <!-- Subió otro archivo por error: lo cambia mientras TI no la revisa -->
                            <a hlmDropdownMenuItem [routerLink]="['/inventario/actas', acta.id]" [queryParams]="{ subir: 1 }"
                              ><ng-icon name="lucideUpload" />Cambiar PDF firmado</a
                            >
                          }
                        }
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
                          <button hlmDropdownMenuItem (click)="editar(acta)">
                            <ng-icon name="lucidePencil" />Editar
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
                    colspan="6"
                    class="py-8 text-center text-muted-foreground"
                    aria-busy="true"
                  >
                    Cargando...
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
      }
    </div>
    <nx-editar-acta
      [(abierto)]="editorAbierto"
      [actaId]="actaEnEdicion()"
      (guardado)="alGuardarEdicion()"
    />

    <nx-visor-documento
      [url]="documentoAbierto()?.url ?? null"
      [titulo]="documentoAbierto()?.titulo ?? null"
      (cerrar)="documentoAbierto.set(null)"
    />
  `,
})
export class MisActas implements OnInit {
  /** El documento abierto en el visor (sin abrir otra pestaña) */
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);

  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  private readonly sesion = inject(SesionService);

  protected readonly tipos = TIPOS_ACTA;
  protected readonly estados = ESTADOS_ACTA;
  protected readonly vacio = VACIO;
  protected readonly pestanas: {
    estado: EstadoActa;
    nombre: string;
    conteo: keyof ConteosActas;
  }[] = [
    { estado: 'PENDIENTE', nombre: 'Pendientes', conteo: 'pendientes' },
    { estado: 'APROBADO', nombre: 'Aprobadas', conteo: 'aprobadas' },
    { estado: 'RECHAZADO', nombre: 'Rechazadas', conteo: 'rechazadas' },
  ];

  readonly estado = signal<EstadoActa>('PENDIENTE');
  readonly conteos = signal<ConteosActas | null>(null);
  readonly listado = new ListadoServidor<FilaActa>((_busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaActa>>(API, { estado: this.estado(), pagina, orden }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, { estado: this.estado });
  }

  /** TI (también en sus propias actas) corrige una pendiente sin entrar al acta */
  readonly actaEnEdicion = signal<number | null>(null);
  readonly editorAbierto = signal(false);

  puedeEditar(acta: FilaActa): boolean {
    return acta.estado === 'PENDIENTE' && accionesDeActa(acta).editar && this.sesion.puede('inventario.actas.regenerar');
  }

  editar(acta: FilaActa): void {
    this.actaEnEdicion.set(acta.id);
    this.editorAbierto.set(true);
  }

  alGuardarEdicion(): void {
    this.listado.cargar(this.listado.pagina()).catch(avisos.error);
  }

  ngOnInit(): void {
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

  elegir(estado: EstadoActa): void {
    if (estado !== this.estado()) {
      this.estado.set(estado);
      this.listado.filas.set([]);
      this.listado.cargar(1).catch(avisos.error);
    }
  }
}
