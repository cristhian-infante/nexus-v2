import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucideEye, lucidePencil, lucideRotateCcw, lucideTrash2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { conservarEnUrl } from '../../compartido/listado-en-url';

export interface FilaCompra {
  id: number;
  numeroDocumento: string;
  tipoCompra: string;
  fechaCompra: string;
  proveedor: string;
  moneda: string;
  total: number | null;
  items: number;
  creadoPor: string | null;
  eliminadoEn: string | null;
  eliminadoPor: string | null;
}

export const API_COMPRAS = '/api/operaciones/compras';

/** "S/ 1,250.50" o "US$ 1,250.50" */
export function simboloMoneda(moneda: string | null | undefined): string {
  return moneda === 'USD' ? 'US$' : 'S/';
}

/** Compras y alquileres de equipos, con búsqueda por documento o proveedor y papelera (como v1). */
@Component({
  selector: 'nx-compras',
  imports: [RouterLink, DatePipe, DecimalPipe, NgIcon, HlmButtonImports, HlmInputImports, HlmTableImports, Paginacion, OrdenColumna, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucideEye, lucidePencil, lucideRotateCcw, lucideTrash2 })],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">{{ verPapelera() ? 'Papelera de compras' : 'Compras y alquileres' }}</h1>
          <p class="text-sm text-muted-foreground">Documentos de compra y alquiler de equipos</p>
        </div>
        <div class="flex gap-2">
          @if (puede('ver-papelera') && (enPapelera() > 0 || verPapelera())) {
            <button hlmBtn variant="outline" (click)="alternarPapelera()">{{ verPapelera() ? 'Volver al listado' : 'Papelera (' + enPapelera() + ')' }}</button>
          }
          @if (puede('crear') && !verPapelera()) {
            <a hlmBtn class="nx-fab" routerLink="/operaciones/compras/nueva"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Registrar compra</span></a>
          }
        </div>
      </div>

      <input hlmInput class="w-full max-w-sm" placeholder="Buscar por documento o proveedor..." [value]="actual().busqueda()" (input)="actual().buscar($any($event.target).value)" />
      <div hlmTableContainer class="rounded-xl border">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <!-- Solo el listado se ordena por columna; la papelera queda con su orden -->
              @if (verPapelera()) {
                <th hlmTh>Documento</th><th hlmTh>Proveedor</th><th hlmTh>Fecha</th><th hlmTh class="text-right">Total</th><th hlmTh class="text-right">Equipos</th>
              } @else {
                <th hlmTh nxOrden="documento" [listado]="listado">Documento</th>
                <th hlmTh nxOrden="proveedor" [listado]="listado">Proveedor</th>
                <th hlmTh nxOrden="fecha" [listado]="listado">Fecha</th>
                <th hlmTh nxOrden="total" [listado]="listado" class="text-right">Total</th>
                <th hlmTh nxOrden="items" [listado]="listado" class="text-right">Equipos</th>
              }
              <th hlmTh class="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (c of actual().filas(); track c.id) {
              <tr hlmTr>
                <td hlmTd>
                  @if (verPapelera()) {
                    <span class="font-semibold">{{ c.numeroDocumento }}</span>
                  } @else {
                    <a class="font-semibold hover:underline" [routerLink]="['/operaciones/compras', c.id]">{{ c.numeroDocumento }}</a>
                  }
                  <div class="text-xs text-muted-foreground">{{ c.tipoCompra === 'ALQUILER' ? 'Alquiler' : 'Compra' }}</div>
                </td>
                <td hlmTd>{{ c.proveedor }}</td>
                <td hlmTd>{{ c.fechaCompra | date: 'dd/MM/yyyy' }}</td>
                <td hlmTd class="text-right tabular-nums">{{ simbolo(c.moneda) }} {{ c.total ?? 0 | number: '1.2-2' }}</td>
                <td hlmTd class="text-right tabular-nums">{{ c.items }}</td>
                <td hlmTd class="text-right">
                  @if (verPapelera()) {
                    @if (puede('restaurar') || puede('eliminar-definitivo')) {
                      <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="accionesPapelera" align="end" [attr.aria-label]="'Acciones de ' + c.numeroDocumento" title="Acciones">
                        <ng-icon name="lucideEllipsis" />
                      </button>
                      <ng-template #accionesPapelera>
                        <hlm-dropdown-menu class="w-52">
                          @if (puede('restaurar')) {
                            <button hlmDropdownMenuItem (click)="restaurar(c)"><ng-icon name="lucideRotateCcw" />Restaurar</button>
                          }
                          @if (puede('eliminar-definitivo')) {
                            <hlm-dropdown-menu-separator />
                            <button hlmDropdownMenuItem variant="destructive" (click)="eliminarDefinitivo(c)"><ng-icon name="lucideTrash2" />Eliminar para siempre</button>
                          }
                        </hlm-dropdown-menu>
                      </ng-template>
                    }
                  } @else if (puede('ver-detalles') || puede('editar') || puede('eliminar')) {
                    <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + c.numeroDocumento" title="Acciones">
                      <ng-icon name="lucideEllipsis" />
                    </button>
                    <ng-template #acciones>
                      <hlm-dropdown-menu class="w-48">
                        @if (puede('ver-detalles')) {
                          <a hlmDropdownMenuItem [routerLink]="['/operaciones/compras', c.id]"><ng-icon name="lucideEye" />Ver</a>
                        }
                        @if (puede('editar')) {
                          <a hlmDropdownMenuItem [routerLink]="['/operaciones/compras', c.id, 'editar']"><ng-icon name="lucidePencil" />Editar</a>
                        }
                        @if (puede('eliminar')) {
                          <hlm-dropdown-menu-separator />
                          <button hlmDropdownMenuItem variant="destructive" (click)="eliminar(c)"><ng-icon name="lucideTrash2" />Eliminar</button>
                        }
                      </hlm-dropdown-menu>
                    </ng-template>
                  }
                </td>
              </tr>
            } @empty {
              <tr hlmTr><td hlmTd colspan="6" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="actual().cargando()">{{ actual().cargando() ? 'Cargando...' : verPapelera() ? 'La papelera está vacía.' : 'No hay compras registradas.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      <nx-paginacion [pagina]="actual().pagina()" [ultimaPagina]="actual().ultimaPagina()" [total]="actual().total()" (cambiar)="actual().irA($event)" />
    </div>
  `,
})
export class Compras implements OnInit {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly simbolo = simboloMoneda;
  readonly listado = new ListadoServidor<FilaCompra>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaCompra>>(API_COMPRAS, { busqueda, pagina, orden }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado);
  }
  readonly papelera = new ListadoServidor<FilaCompra>((busqueda, pagina) => this.http.get<Pagina<FilaCompra>>(`${API_COMPRAS}/papelera`, { busqueda, pagina }));
  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);

  actual(): ListadoServidor<FilaCompra> {
    return this.verPapelera() ? this.papelera : this.listado;
  }

  ngOnInit(): void {
    this.listado.cargar(1);
    this.contarPapelera();
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`operaciones.compras.${accion}`);
  }

  alternarPapelera(): void {
    this.verPapelera.update((ver) => !ver);
    this.actual().cargar(1);
  }

  async eliminar(c: FilaCompra): Promise<void> {
    if (await this.confirmacion.pedir({ titulo: 'Eliminar compra', mensaje: `La compra ${c.numeroDocumento} irá a la papelera.`, textoConfirmar: 'Eliminar', peligroso: true })) {
      await this.ejecutar(() => this.http.delete(`${API_COMPRAS}/${c.id}`), 'Compra enviada a la papelera.');
    }
  }

  async restaurar(c: FilaCompra): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${API_COMPRAS}/papelera/${c.id}/restaurar`), `Compra ${c.numeroDocumento} restaurada.`);
  }

  async eliminarDefinitivo(c: FilaCompra): Promise<void> {
    if (await this.confirmacion.pedir({ titulo: 'Eliminar para siempre', mensaje: `La compra ${c.numeroDocumento} se borrará con sus equipos y documentos. No se puede deshacer.`, textoConfirmar: 'Eliminar para siempre', peligroso: true })) {
      await this.ejecutar(() => this.http.delete(`${API_COMPRAS}/papelera/${c.id}`), 'Compra eliminada permanentemente.');
    }
  }

  private async ejecutar(accion: () => Promise<unknown>, mensaje: string): Promise<void> {
    try {
      await accion();
      avisos.exito(mensaje);
      await Promise.all([this.actual().cargar(), this.contarPapelera()]);
    } catch (error) {
      avisos.error(error);
    }
  }

  private async contarPapelera(): Promise<void> {
    if (this.puede('ver-papelera')) {
      this.enPapelera.set((await this.http.get<{ total: number }>(`${API_COMPRAS}/papelera/total`)).total);
    }
  }
}
