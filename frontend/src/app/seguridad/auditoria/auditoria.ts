import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideChevronRight, lucideExternalLink } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { vistaDeRuta } from '../../compartido/vista-de-ruta';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { ACCIONES, MovimientoAuditoria, OpcionesAuditoria } from './auditoria.modelo';
import { ListaCambios } from './lista-cambios';
import { conservarEnUrl } from '../../compartido/listado-en-url';

const API = '/api/auditoria';

/**
 * Auditoría (seguridad.auditoria.ver): cada alta, cambio, envío a la papelera y restauración de los
 * datos principales, con quién y cuándo; al abrir una fila se ven los campos con su valor anterior y
 * el nuevo. Filtros por tabla, usuario (o Sistema) y fechas.
 */
@Component({
  selector: 'nx-auditoria',
  imports: [SelectorBuscable, RouterLink, Ver, DatePipe, NgIcon, HlmButtonImports, HlmInputImports, HlmTableImports, OrdenColumna, Paginacion, ListaCambios],
  providers: [provideIcons({ lucideChevronDown, lucideChevronRight, lucideExternalLink })],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Auditoría</h1>
        <p class="text-sm text-muted-foreground">Quién cambió qué datos y cuándo, con el valor anterior y el nuevo</p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <input hlmInput class="w-full max-w-xs" placeholder="Buscar por usuario, valor o etiqueta..." [value]="listado.busqueda()" (input)="listado.buscar($any($event.target).value)" />
        <select class="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Datos" (change)="filtrar('tabla', $any($event.target).value)">
          <option value="" [selected]="!tabla()">Todos los datos</option>
          @for (t of opciones()?.tablas ?? []; track t.valor) {
            <option [value]="t.valor" [selected]="t.valor === tabla()">{{ t.nombre }}</option>
          }
        </select>
        <select class="h-9 min-w-44 rounded-md border bg-background px-2 text-sm" aria-label="Usuario" (change)="filtrar('usuario', $any($event.target).value)">
          <option value="" [selected]="!usuario()">Todos los usuarios</option>
          @for (u of opciones()?.usuarios ?? []; track u.id) {
            <option [value]="u.id" [selected]="'' + u.id === usuario()">{{ u.nombre }}</option>
          }
        </select>
        <label class="flex items-center gap-1.5 text-sm text-muted-foreground">
          Desde
          <input hlmInput type="date" class="h-9 w-40" [max]="hasta() || null" [value]="desde()" (change)="filtrar('desde', $any($event.target).value)" />
        </label>
        <label class="flex items-center gap-1.5 text-sm text-muted-foreground">
          Hasta
          <input hlmInput type="date" class="h-9 w-40" [min]="desde() || null" [value]="hasta()" (change)="filtrar('hasta', $any($event.target).value)" />
        </label>
        @if (tabla() || usuario() || desde() || hasta() || listado.busqueda()) {
          <button hlmBtn variant="ghost" size="sm" (click)="limpiar()">Limpiar filtros</button>
        }
      </div>

      <!-- En el celular: tarjetas; desde md, la tabla -->
      <div class="space-y-2 md:hidden">
        @for (m of listado.filas(); track m.id) {
          <div class="rounded-xl border bg-card p-3.5 shadow-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="acciones[m.accion].clase">{{ acciones[m.accion].nombre }}</span>
              <span class="text-xs text-muted-foreground tabular-nums">{{ m.fecha | date: 'dd/MM/yyyy HH:mm' }}</span>
            </div>
            <p class="mt-1 text-sm">
              <span class="text-muted-foreground">{{ m.tablaNombre }}:</span>
              @if (vistaDe(m.enlace); as vista) {
                <a class="font-medium hover:text-primary hover:underline" [nxVer]="vista.tipo" [nxVerId]="vista.id">{{ m.registro }}</a>
              } @else if (m.enlace) {
                <a class="font-medium hover:text-primary hover:underline" [routerLink]="m.enlace">{{ m.registro }}</a>
              } @else {
                <span class="font-medium">{{ m.registro }}</span>
              }
            </p>
            <p class="text-xs text-muted-foreground">{{ m.usuario }}</p>
            @if (m.descripcion) {
              <p class="mt-1 text-sm">{{ m.descripcion }}</p>
            }
            @if (m.cambios.length > 1) {
              <nx-lista-cambios class="mt-2 block rounded-lg bg-muted/40 p-2.5" [cambios]="m.cambios" />
            }
          </div>
        } @empty {
          <p class="py-8 text-center text-muted-foreground">{{ listado.cargando() ? 'Cargando...' : 'No hay cambios registrados con estos filtros.' }}</p>
        }
      </div>

      <div hlmTableContainer class="hidden rounded-xl border md:block">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh class="w-10"><span class="sr-only">Ver cambios</span></th>
              <th hlmTh nxOrden="fecha" [listado]="listado">Fecha</th>
              <th hlmTh nxOrden="usuario" [listado]="listado">Usuario</th>
              <th hlmTh>Acción</th>
              <th hlmTh nxOrden="tabla" [listado]="listado">Datos</th>
              <th hlmTh>Registro</th>
              <th hlmTh>Cambios</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (m of listado.filas(); track m.id) {
              <tr hlmTr [class.cursor-pointer]="m.cambios.length > 0" (click)="alternar(m)">
                <td hlmTd>
                  @if (m.cambios.length) {
                    <button hlmBtn size="icon-sm" variant="ghost" [attr.aria-expanded]="abierta(m)" [attr.aria-label]="(abierta(m) ? 'Ocultar' : 'Ver') + ' los cambios'"
                      (click)="$event.stopPropagation(); alternar(m)">
                      <ng-icon [name]="abierta(m) ? 'lucideChevronDown' : 'lucideChevronRight'" />
                    </button>
                  }
                </td>
                <td hlmTd class="whitespace-nowrap tabular-nums">{{ m.fecha | date: 'dd/MM/yyyy HH:mm' }}</td>
                <td hlmTd>{{ m.usuario }}</td>
                <td hlmTd><span class="rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" [class]="acciones[m.accion].clase">{{ acciones[m.accion].nombre }}</span></td>
                <td hlmTd>{{ m.tablaNombre }}</td>
                <td hlmTd>
                  @if (vistaDe(m.enlace); as vista) {
                    <a class="inline-flex items-center gap-1 font-medium hover:text-primary hover:underline" [nxVer]="vista.tipo" [nxVerId]="vista.id" (click)="$event.stopPropagation()"
                      [title]="'Ver ' + m.registro">{{ m.registro }}</a>
                  } @else if (m.enlace) {
                    <a class="inline-flex items-center gap-1 font-medium hover:text-primary hover:underline" [routerLink]="m.enlace" (click)="$event.stopPropagation()"
                      [title]="'Abrir ' + m.registro">{{ m.registro }}<ng-icon name="lucideExternalLink" size="12" class="text-muted-foreground" /></a>
                  } @else {
                    <span class="font-medium">{{ m.registro }}</span>
                  }
                </td>
                <td hlmTd>
                  @if (m.descripcion) {
                    <span class="block max-w-96 truncate" [title]="m.descripcion">{{ m.descripcion }}</span>
                  } @else {
                    <span class="text-muted-foreground">—</span>
                  }
                </td>
              </tr>
              @if (abierta(m)) {
                <tr hlmTr class="bg-muted/30 hover:bg-muted/30">
                  <td hlmTd></td>
                  <td hlmTd colspan="6" class="py-3"><nx-lista-cambios [cambios]="m.cambios" /></td>
                </tr>
              }
            } @empty {
              <tr hlmTr>
                <td hlmTd colspan="7" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">
                  {{ listado.cargando() ? 'Cargando...' : 'No hay cambios registrados con estos filtros.' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
    </div>
  `,
})
export class Auditoria implements OnInit {
  private readonly http = inject(ApiService);

  protected readonly acciones = ACCIONES;
  /** Si el enlace del registro es la ficha de algo, se ve en la vista rápida sin salir de la auditoría */
  protected readonly vistaDe = vistaDeRuta;
  readonly opciones = signal<OpcionesAuditoria | null>(null);
  readonly tabla = signal('');
  readonly usuario = signal('');
  readonly desde = signal('');
  readonly hasta = signal('');
  /** Filas abiertas (por id) */
  readonly abiertas = signal<ReadonlySet<number>>(new Set());

  readonly listado = new ListadoServidor<MovimientoAuditoria>((busqueda, pagina, orden) =>
    this.http.get<Pagina<MovimientoAuditoria>>(API, {
      busqueda,
      tabla: this.tabla(),
      usuarioId: this.usuario(),
      desde: this.desde(),
      hasta: this.hasta(),
      pagina,
      orden,
    }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, { tabla: this.tabla, usuarioId: this.usuario, desde: this.desde, hasta: this.hasta });
  }

  async ngOnInit(): Promise<void> {
    this.listado.cargar(1);
    try {
      this.opciones.set(await this.http.get<OpcionesAuditoria>(`${API}/opciones`));
    } catch (error) {
      avisos.error(error);
    }
  }

  filtrar(filtro: 'tabla' | 'usuario' | 'desde' | 'hasta', valor: string): void {
    ({ tabla: this.tabla, usuario: this.usuario, desde: this.desde, hasta: this.hasta })[filtro].set(valor);
    this.listado.cargar(1);
  }

  limpiar(): void {
    this.tabla.set('');
    this.usuario.set('');
    this.desde.set('');
    this.hasta.set('');
    this.listado.busqueda.set('');
    this.listado.cargar(1);
  }

  abierta(movimiento: MovimientoAuditoria): boolean {
    return this.abiertas().has(movimiento.id);
  }

  alternar(movimiento: MovimientoAuditoria): void {
    if (!movimiento.cambios.length) {
      return;
    }
    const abiertas = new Set(this.abiertas());
    if (!abiertas.delete(movimiento.id)) {
      abiertas.add(movimiento.id);
    }
    this.abiertas.set(abiertas);
  }

}
