import { PanelSincronizacionMicrosoft } from '../sincronizacion/sincronizar-microsoft';
import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucideEye, lucideFileSpreadsheet, lucidePencil, lucidePower, lucideRotateCcw, lucideTrash2 } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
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
import { CONFIGURACION } from '../../nucleo/configuracion';
import { UsuarioFormulario } from './usuario-formulario';
import { API_USUARIOS, DetalleUsuario, FilaPapeleraUsuario, FilaUsuario } from './usuarios.modelo';
import { nombreApp } from '../../nucleo/marca';
import { conservarEnUrl } from '../../compartido/listado-en-url';

/**
 * Usuarios (como v1): tabla de 10 con búsqueda por nombre o correo, activar/desactivar, eliminar
 * (solo inactivos) y papelera con restaurar y eliminar definitivo.
 */
@Component({
  selector: 'nx-usuarios',
  imports: [RouterLink, DatePipe, HlmTableImports, HlmButtonImports, HlmBadgeImports, HlmInputImports, Paginacion, UsuarioFormulario, PanelSincronizacionMicrosoft, OrdenColumna, NgIcon, HlmDropdownMenuImports],
  providers: [provideIcons({ lucideEllipsis, lucideEye, lucideFileSpreadsheet, lucidePencil, lucidePower, lucideRotateCcw, lucideTrash2 })],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">{{ verPapelera() ? 'Papelera de usuarios' : 'Usuarios' }}</h1>
          <p class="text-sm text-muted-foreground">Cuentas de {{ app }}: entran con Microsoft y sus roles definen qué pueden hacer.</p>
          @if (!verPapelera()) {
            <nx-panel-sincronizacion-microsoft (sincronizado)="listado.cargar()" />
          }
        </div>
        <div class="flex gap-2">
          @if (!verPapelera()) {
            <a hlmBtn variant="outline" class="shrink-0" title="Exportar a Excel" aria-label="Exportar a Excel" [href]="urlExcel()" download><ng-icon name="lucideFileSpreadsheet" />Excel</a>
          }
          @if (puede('ver-papelera') && (enPapelera() > 0 || verPapelera())) {
            <button hlmBtn variant="outline" (click)="alternarPapelera()">{{ verPapelera() ? 'Volver al listado' : 'Papelera (' + enPapelera() + ')' }}</button>
          }
        </div>
      </div>

      <input
        hlmInput
        class="w-full max-w-sm"
        placeholder="Buscar por nombre o correo..."
        [value]="verPapelera() ? papelera.busqueda() : listado.busqueda()"
        (input)="(verPapelera() ? papelera : listado).buscar($any($event.target).value)"
      />

      @if (verPapelera()) {
        <div hlmTableContainer class="rounded-xl border">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>Nombre</th>
                <th hlmTh>Correo</th>
                <th hlmTh>Eliminado</th>
                <th hlmTh>Por</th>
                <th hlmTh class="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (u of papelera.filas(); track u.id) {
                <tr hlmTr>
                  <td hlmTd class="font-medium">{{ u.nombre }}</td>
                  <td hlmTd>{{ u.correo ?? '—' }}</td>
                  <td hlmTd>{{ u.eliminadoEn | date: 'dd/MM/yyyy HH:mm' }}</td>
                  <td hlmTd>{{ u.eliminadoPor ?? '—' }}</td>
                  <td hlmTd class="text-right">
                    @if (puede('restaurar') || puede('eliminar-definitivo')) {
                      <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="accionesPapelera" align="end" [attr.aria-label]="'Acciones de ' + u.nombre" title="Acciones">
                        <ng-icon name="lucideEllipsis" />
                      </button>
                      <ng-template #accionesPapelera>
                        <hlm-dropdown-menu class="w-52">
                          @if (puede('restaurar')) {
                            <button hlmDropdownMenuItem (click)="restaurar(u)"><ng-icon name="lucideRotateCcw" />Restaurar</button>
                          }
                          @if (puede('eliminar-definitivo')) {
                            <hlm-dropdown-menu-separator />
                            <button hlmDropdownMenuItem variant="destructive" (click)="eliminarDefinitivo(u)"><ng-icon name="lucideTrash2" />Eliminar para siempre</button>
                          }
                        </hlm-dropdown-menu>
                      </ng-template>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr><td hlmTd colspan="5" class="py-8 text-center text-muted-foreground">La papelera está vacía.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <nx-paginacion [pagina]="papelera.pagina()" [ultimaPagina]="papelera.ultimaPagina()" [total]="papelera.total()" (cambiar)="papelera.irA($event)" />
      } @else {
        <div hlmTableContainer class="rounded-xl border">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh nxOrden="nombre" [listado]="listado">Nombre</th>
                <th hlmTh nxOrden="correo" [listado]="listado">Correo</th>
                <th hlmTh>Roles</th>
                <th hlmTh nxOrden="estado" [listado]="listado">Estado</th>
                <th hlmTh nxOrden="creado" [listado]="listado">Creado</th>
                <th hlmTh class="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (u of listado.filas(); track u.id) {
                <tr hlmTr>
                  <td hlmTd>
                    @if (puede('ver-detalle')) {
                      <a class="font-medium hover:underline" [routerLink]="['/seguridad/usuarios', u.id]">{{ u.nombre }}</a>
                    } @else {
                      <span class="font-medium">{{ u.nombre }}</span>
                    }
                  </td>
                  <td hlmTd>{{ u.correo ?? '—' }}</td>
                  <td hlmTd>
                    <div class="flex flex-wrap gap-1">
                      @for (rol of u.roles; track rol) {
                        <span hlmBadge variant="outline">{{ rol }}</span>
                      } @empty {
                        <span class="text-muted-foreground">—</span>
                      }
                    </div>
                  </td>
                  <td hlmTd>
                    <span hlmBadge [variant]="u.activo ? 'default' : 'secondary'">{{ u.activo ? 'Activo' : 'Inactivo' }}</span>
                  </td>
                  <td hlmTd class="text-sm text-muted-foreground">
                    {{ u.creadoPor ? '@' + u.creadoPor : 'Sistema' }}{{ u.creadoEn ? ' · ' + (u.creadoEn | date: 'dd/MM/yyyy') : '' }}
                  </td>
                  <td hlmTd class="text-right">
                    @if (puede('ver-detalle') || puede('cambiar-estado') || (puede('eliminar') && !u.activo)) {
                      <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + u.nombre" title="Acciones">
                        <ng-icon name="lucideEllipsis" />
                      </button>
                      <ng-template #acciones>
                        <hlm-dropdown-menu class="w-48">
                          @if (puede('ver-detalle')) {
                            <a hlmDropdownMenuItem [routerLink]="['/seguridad/usuarios', u.id]"><ng-icon name="lucideEye" />Ver ficha</a>
                          }
                          @if (puede('editar') && puede('ver-detalle')) {
                            <button hlmDropdownMenuItem (click)="editar(u)"><ng-icon name="lucidePencil" />Editar</button>
                          }
                          @if (puede('cambiar-estado')) {
                            <button hlmDropdownMenuItem (click)="cambiarEstado(u)"><ng-icon name="lucidePower" />{{ u.activo ? 'Desactivar' : 'Activar' }}</button>
                          }
                          @if (puede('eliminar') && !u.activo) {
                            <hlm-dropdown-menu-separator />
                            <button hlmDropdownMenuItem variant="destructive" (click)="eliminar(u)"><ng-icon name="lucideTrash2" />Eliminar</button>
                          }
                        </hlm-dropdown-menu>
                      </ng-template>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr>
                  <td hlmTd colspan="6" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">{{ listado.cargando() ? 'Cargando...' : 'No se encontraron usuarios.' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
      }
    </div>

    <nx-usuario-formulario [usuario]="editando()" (cerrado)="editando.set(null)" (guardado)="guardado()" />
  `,
})
export class Usuarios implements OnInit {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;

  /** El Excel con todo el listado y sus filtros */
  urlExcel(): string {
    const consulta = new URLSearchParams(
      Object.entries({ busqueda: this.listado.busqueda() }).filter(([, valor]) => valor !== ''),
    ).toString();

    return `${this.apiUrl}/api/seguridad/usuarios/exportar${consulta ? '?' + consulta : ''}`;
  }

  readonly listado = new ListadoServidor<FilaUsuario>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaUsuario>>(API_USUARIOS, { busqueda, pagina, orden }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado);
  }
  readonly papelera = new ListadoServidor<FilaPapeleraUsuario>((busqueda, pagina) =>
    this.http.get<Pagina<FilaPapeleraUsuario>>(`${API_USUARIOS}/papelera`, { busqueda, pagina }),
  );
  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);
  readonly editando = signal<DetalleUsuario | null>(null);

  ngOnInit(): void {
    this.listado.cargar(1);
    this.contarPapelera();
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`seguridad.usuarios.${accion}`);
  }

  alternarPapelera(): void {
    this.verPapelera.update((ver) => !ver);
    (this.verPapelera() ? this.papelera : this.listado).cargar(1);
  }

  /** El formulario necesita la persona y los roles: se trae la ficha completa. */
  async editar(fila: FilaUsuario): Promise<void> {
    try {
      this.editando.set(await this.http.get<DetalleUsuario>(`${API_USUARIOS}/${fila.id}`));
    } catch (error) {
      avisos.error(error);
    }
  }

  async guardado(): Promise<void> {
    this.editando.set(null);
    await this.listado.cargar();
  }

  async cambiarEstado(u: FilaUsuario): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: u.activo ? 'Desactivar usuario' : 'Activar usuario',
      mensaje: `¿Estás seguro de ${u.activo ? 'desactivar' : 'activar'} a "${u.nombre}"?${u.activo ? ' No podrá entrar a ' + this.app + '.' : ''}`,
      textoConfirmar: u.activo ? 'Desactivar' : 'Activar',
      peligroso: u.activo,
    });
    if (confirmado) {
      await this.ejecutar(() => this.http.patch(`${API_USUARIOS}/${u.id}/estado`), 'Estado actualizado.');
    }
  }

  async eliminar(u: FilaUsuario): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar usuario',
      mensaje: `"${u.nombre}" se enviará a la papelera. Podrás restaurarlo después.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${API_USUARIOS}/${u.id}`), 'Usuario enviado a la papelera.');
    }
  }

  async restaurar(u: FilaPapeleraUsuario): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${API_USUARIOS}/papelera/${u.id}/restaurar`), 'Usuario restaurado.');
  }

  async eliminarDefinitivo(u: FilaPapeleraUsuario): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar para siempre',
      mensaje: `"${u.nombre}" se borrará definitivamente con sus roles, y su persona irá a la papelera. No se puede deshacer.`,
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    });
    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${API_USUARIOS}/papelera/${u.id}`), 'Usuario eliminado definitivamente.');
    }
  }

  private async ejecutar(accion: () => Promise<unknown>, mensaje: string): Promise<void> {
    try {
      await accion();
      avisos.exito(mensaje);
      await Promise.all([(this.verPapelera() ? this.papelera : this.listado).cargar(), this.contarPapelera()]);
    } catch (error) {
      avisos.error(error);
    }
  }

  private async contarPapelera(): Promise<void> {
    if (this.puede('ver-papelera')) {
      this.enPapelera.set((await this.http.get<{ total: number }>(`${API_USUARIOS}/papelera/total`)).total);
    }
  }
}
