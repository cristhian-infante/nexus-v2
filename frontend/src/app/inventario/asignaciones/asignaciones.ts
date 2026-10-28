import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { ESTADOS_ACTA, FilaAsignacion, TIPOS_ASIGNACION } from './asignaciones.modelo';

interface FilaPapelera {
  id: number;
  etiqueta: string | null;
  persona: string | null;
  fechaAsignacion: string;
  eliminadoEn: string;
  eliminadoPor: string | null;
}

const API = '/api/inventario/asignaciones';

/** Listado de asignaciones (vigentes y devueltas), con búsqueda y papelera, como v1. */
@Component({
  selector: 'nx-asignaciones',
  imports: [RouterLink, DatePipe, HlmButtonImports, HlmInputImports, HlmTableImports, Paginacion, OrdenColumna],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">{{ verPapelera() ? 'Papelera de asignaciones' : 'Asignaciones' }}</h1>
          <p class="text-muted-foreground">Equipos entregados al personal y sus devoluciones</p>
        </div>
        <div class="flex gap-2">
          @if (puede('ver-papelera') && (enPapelera() > 0 || verPapelera())) {
            <button hlmBtn variant="outline" (click)="alternarPapelera()">{{ verPapelera() ? 'Volver al listado' : 'Papelera (' + enPapelera() + ')' }}</button>
          }
          @if (puede('asignar') && !verPapelera()) {
            <a hlmBtn class="nx-fab" routerLink="/inventario/asignaciones/nueva"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Asignar equipo</span></a>
          }
        </div>
      </div>

      @if (verPapelera()) {
        <input hlmInput class="w-full max-w-sm" placeholder="Buscar por equipo o persona..." [value]="papelera.busqueda()" (input)="papelera.buscar($any($event.target).value)" />
        <div hlmTableContainer class="rounded-xl border">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr><th hlmTh>Equipo</th><th hlmTh>Persona</th><th hlmTh>Eliminada</th><th hlmTh>Por</th><th hlmTh class="text-right">Acciones</th></tr>
            </thead>
            <tbody hlmTBody>
              @for (fila of papelera.filas(); track fila.id) {
                <tr hlmTr>
                  <td hlmTd class="font-mono font-semibold">{{ fila.etiqueta ?? '—' }}</td>
                  <td hlmTd>{{ fila.persona ?? '—' }}</td>
                  <td hlmTd>{{ fila.eliminadoEn | date: 'dd/MM/yyyy HH:mm' }}</td>
                  <td hlmTd>{{ fila.eliminadoPor ?? '—' }}</td>
                  <td hlmTd class="space-x-2 text-right whitespace-nowrap">
                    @if (puede('restaurar')) {
                      <button hlmBtn (click)="restaurar(fila)" title="Restaurar" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg><span class="sr-only">Restaurar</span></button>
                    }
                    @if (puede('eliminar-definitivo')) {
                      <button hlmBtn (click)="eliminarDefinitivo(fila)" class="text-destructive hover:text-destructive" title="Eliminar para siempre" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="sr-only">Eliminar para siempre</span></button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="5" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="papelera.cargando()">{{ papelera.cargando() ? 'Cargando...' : 'La papelera está vacía.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <nx-paginacion [pagina]="papelera.pagina()" [ultimaPagina]="papelera.ultimaPagina()" [total]="papelera.total()" (cambiar)="papelera.irA($event)" />
      } @else {
        <input hlmInput class="w-full max-w-sm" placeholder="Buscar por etiqueta, persona o DNI..." [value]="listado.busqueda()" (input)="listado.buscar($any($event.target).value)" />
        <!-- En el celular: tarjetas; desde md, la tabla -->
        <div class="space-y-2 md:hidden">
          @for (fila of listado.filas(); track fila.id) {
            <a class="block rounded-xl border bg-card p-3.5 shadow-xs active:bg-muted" [routerLink]="['/inventario/asignaciones', fila.id]">
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono font-semibold">{{ fila.etiqueta ?? '—' }}</span>
                <span class="text-xs" [class]="fila.fechaDevolucion ? 'text-muted-foreground' : 'font-semibold text-blue-700 dark:text-blue-400'">
                  {{ fila.fechaDevolucion ? 'Devuelta' : 'Vigente' }}
                </span>
              </div>
              <p class="text-sm">{{ fila.persona ?? '—' }} <span class="text-muted-foreground">· {{ fila.dni ?? '' }}</span></p>
              <p class="text-xs text-muted-foreground">Desde {{ fila.fechaAsignacion | date: 'dd/MM/yyyy' }} · {{ fila.equipo ?? fila.tipoActivo ?? '' }}</p>
            </a>
          } @empty {
            <p class="py-8 text-center text-muted-foreground">{{ listado.cargando() ? 'Cargando...' : 'No hay asignaciones.' }}</p>
          }
        </div>

        <div hlmTableContainer class="hidden rounded-xl border md:block">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh nxOrden="etiqueta" [listado]="listado">Equipo</th>
                <th hlmTh nxOrden="persona" [listado]="listado">Asignado a</th>
                <th hlmTh nxOrden="fechaAsignacion" [listado]="listado">Desde</th>
                <th hlmTh nxOrden="estado" [listado]="listado">Estado</th>
                <th hlmTh nxOrden="acta" [listado]="listado">Acta</th>
                <th hlmTh class="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (fila of listado.filas(); track fila.id) {
                <tr hlmTr>
                  <td hlmTd>
                    <a class="font-mono font-semibold hover:underline" [routerLink]="['/inventario/asignaciones', fila.id]">{{ fila.etiqueta ?? '—' }}</a>
                    <div class="text-xs text-muted-foreground">{{ fila.equipo ?? fila.tipoActivo ?? '' }}</div>
                  </td>
                  <td hlmTd>
                    <div>{{ fila.persona ?? '—' }}</div>
                    <div class="text-xs text-muted-foreground">{{ fila.dni ?? '' }}</div>
                  </td>
                  <td hlmTd>
                    <div>{{ fila.fechaAsignacion | date: 'dd/MM/yyyy' }}</div>
                    <div class="text-xs text-muted-foreground">{{ tipos[fila.tipoAsignacion ?? ''] ?? fila.tipoAsignacion ?? '' }}</div>
                  </td>
                  <td hlmTd>
                    @if (fila.fechaDevolucion) {
                      <span class="rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">Devuelta {{ fila.fechaDevolucion | date: 'dd/MM/yyyy' }}</span>
                    } @else {
                      <span class="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-300">Vigente</span>
                    }
                  </td>
                  <td hlmTd>
                    @if (fila.estadoActaEntrega; as estado) {
                      <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="estadosActa[estado]?.clase">{{ estadosActa[estado]?.nombre ?? estado }}</span>
                    } @else {
                      <span class="text-xs text-muted-foreground">Sin acta</span>
                    }
                  </td>
                  <td hlmTd class="space-x-1 text-right whitespace-nowrap">
                    <a hlmBtn size="icon-sm" variant="ghost" title="Ver" [routerLink]="['/inventario/asignaciones', fila.id]"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg><span class="sr-only">Ver</span></a>
                    @if (!fila.fechaDevolucion && puede('devolver') && fila.tipoAsignacion !== 'VENTA') {
                      <a hlmBtn [routerLink]="['/inventario/asignaciones', fila.id, 'devolver']" title="Devolver" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/></svg><span class="sr-only">Devolver</span></a>
                    }
                    @if (fila.fechaDevolucion && puede('eliminar')) {
                      <button hlmBtn size="icon-sm" variant="ghost" title="Eliminar" class="text-destructive hover:text-destructive" (click)="eliminar(fila)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="sr-only">Eliminar</span></button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="6" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">{{ listado.cargando() ? 'Cargando...' : 'No hay asignaciones.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
      }
    </div>
  `,
})
export class Asignaciones implements OnInit {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly tipos = TIPOS_ASIGNACION;
  protected readonly estadosActa = ESTADOS_ACTA;

  readonly listado = new ListadoServidor<FilaAsignacion>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaAsignacion>>(API, { busqueda, pagina, orden }),
  );
  readonly papelera = new ListadoServidor<FilaPapelera>((busqueda, pagina) => this.http.get<Pagina<FilaPapelera>>(`${API}/papelera`, { busqueda, pagina }));
  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);

  ngOnInit(): void {
    this.listado.cargar(1);
    this.contarPapelera();
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`inventario.asignaciones.${accion}`);
  }

  alternarPapelera(): void {
    this.verPapelera.update((ver) => !ver);
    (this.verPapelera() ? this.papelera : this.listado).cargar(1);
  }

  async eliminar(fila: FilaAsignacion): Promise<void> {
    if (await this.confirmacion.pedir({ titulo: 'Eliminar asignación', mensaje: `La asignación de ${fila.etiqueta} a ${fila.persona} irá a la papelera.`, textoConfirmar: 'Eliminar', peligroso: true })) {
      await this.ejecutar(() => this.http.delete(`${API}/${fila.id}`), 'Asignación enviada a la papelera.', this.listado);
    }
  }

  async restaurar(fila: FilaPapelera): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${API}/${fila.id}/restaurar`), 'Asignación restaurada.', this.papelera);
  }

  async eliminarDefinitivo(fila: FilaPapelera): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar para siempre',
      mensaje: `La asignación de ${fila.etiqueta} se borrará con sus actas y fotos. No se puede deshacer.`,
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    });
    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${API}/${fila.id}/definitivo`), 'Asignación eliminada permanentemente.', this.papelera);
    }
  }

  private async ejecutar(accion: () => Promise<unknown>, mensaje: string, listado: { cargar: () => Promise<void> }): Promise<void> {
    try {
      await accion();
      avisos.exito(mensaje);
      await Promise.all([listado.cargar(), this.contarPapelera()]);
    } catch (error) {
      avisos.error(error);
    }
  }

  private async contarPapelera(): Promise<void> {
    if (this.puede('ver-papelera')) {
      this.enPapelera.set((await this.http.get<{ total: number }>(`${API}/papelera/total`)).total);
    }
  }
}
