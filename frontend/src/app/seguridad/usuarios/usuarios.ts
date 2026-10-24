import { PanelSincronizacionMicrosoft } from '../sincronizacion/sincronizar-microsoft';
import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ListadoServidor } from '../../compartido/listado';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { UsuarioFormulario } from './usuario-formulario';
import { API_USUARIOS, DetalleUsuario, FilaPapeleraUsuario, FilaUsuario } from './usuarios.modelo';

/**
 * Usuarios (como v1): tabla de 10 con búsqueda por nombre o correo, activar/desactivar, eliminar
 * (solo inactivos) y papelera con restaurar y eliminar definitivo.
 */
@Component({
  selector: 'nx-usuarios',
  imports: [RouterLink, DatePipe, HlmTableImports, HlmButtonImports, HlmBadgeImports, HlmInputImports, Paginacion, UsuarioFormulario, PanelSincronizacionMicrosoft],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">{{ verPapelera() ? 'Papelera de usuarios' : 'Usuarios' }}</h1>
          <p class="text-muted-foreground">Cuentas de Nexus: entran con Microsoft y sus roles definen qué pueden hacer.</p>
          @if (!verPapelera()) {
            <nx-panel-sincronizacion-microsoft (sincronizado)="listado.cargar()" />
          }
        </div>
        <div class="flex gap-2">
          @if (puede('ver-papelera') && (enPapelera() > 0 || verPapelera())) {
            <button hlmBtn variant="outline" (click)="alternarPapelera()">{{ verPapelera() ? 'Volver al listado' : 'Papelera (' + enPapelera() + ')' }}</button>
          }
          @if (puede('crear') && !verPapelera()) {
            <button hlmBtn class="nx-fab" (click)="editando.set('nuevo')"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nuevo usuario</span></button>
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
                  <td hlmTd class="space-x-1 text-right whitespace-nowrap">
                    @if (puede('restaurar')) {
                      <button hlmBtn (click)="restaurar(u)" title="Restaurar" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg><span><span class="sr-only">Restaurar</span></span></button>
                    }
                    @if (puede('eliminar-definitivo')) {
                      <button hlmBtn (click)="eliminarDefinitivo(u)" class="text-destructive hover:text-destructive" title="Eliminar para siempre" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span><span class="sr-only">Eliminar para siempre</span></span></button>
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
                <th hlmTh>Nombre</th>
                <th hlmTh>Correo</th>
                <th hlmTh>Roles</th>
                <th hlmTh>Estado</th>
                <th hlmTh>Creado</th>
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
                  <td hlmTd class="space-x-1 text-right whitespace-nowrap">
                    @if (puede('editar') && puede('ver-detalle')) {
                      <button hlmBtn size="icon-sm" variant="ghost" title="Editar" (click)="editar(u)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/></svg><span><span class="sr-only">Editar</span></span></button>
                    }
                    @if (puede('cambiar-estado')) {
                      <button hlmBtn (click)="cambiarEstado(u)" size="icon-sm" variant="ghost" [title]="u.activo ? 'Desactivar' : 'Activar'"><span class="contents" [class]="u.activo ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg></span><span class="sr-only">{{ u.activo ? 'Desactivar' : 'Activar' }}</span></button>
                    }
                    @if (puede('eliminar') && !u.activo) {
                      <button hlmBtn size="icon-sm" variant="ghost" title="Eliminar" class="text-destructive hover:text-destructive" (click)="eliminar(u)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span><span class="sr-only">Eliminar</span></span></button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr>
                  <td hlmTd colspan="6" class="py-8 text-center text-muted-foreground">{{ listado.cargando() ? 'Cargando...' : 'No se encontraron usuarios.' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
      }
    </div>

    <nx-usuario-formulario [usuario]="editando()" (cerrado)="editando.set(null)" (guardado)="guardado($event)" />
  `,
})
export class Usuarios implements OnInit {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly router = inject(Router);

  readonly listado = new ListadoServidor<FilaUsuario>((busqueda, pagina) => this.http.get<Pagina<FilaUsuario>>(API_USUARIOS, { busqueda, pagina }));
  readonly papelera = new ListadoServidor<FilaPapeleraUsuario>((busqueda, pagina) =>
    this.http.get<Pagina<FilaPapeleraUsuario>>(`${API_USUARIOS}/papelera`, { busqueda, pagina }),
  );
  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);
  readonly editando = signal<DetalleUsuario | 'nuevo' | null>(null);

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

  async guardado(id: number): Promise<void> {
    const eraNuevo = this.editando() === 'nuevo';
    this.editando.set(null);
    if (eraNuevo && this.puede('ver-detalle')) {
      await this.router.navigate(['/seguridad/usuarios', id]);
    } else {
      await this.listado.cargar();
    }
  }

  async cambiarEstado(u: FilaUsuario): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: u.activo ? 'Desactivar usuario' : 'Activar usuario',
      mensaje: `¿Estás seguro de ${u.activo ? 'desactivar' : 'activar'} a "${u.nombre}"?${u.activo ? ' No podrá entrar a Nexus.' : ''}`,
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
