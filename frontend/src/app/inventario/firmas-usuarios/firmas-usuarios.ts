import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucidePencil, lucidePower, lucidePowerOff, lucideRotateCcw, lucideTrash2 } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { FirmaCanvas } from '../../actas/firma-canvas';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SesionService } from '../../nucleo/sesion.service';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { conservarEnUrl } from '../../compartido/listado-en-url';

export interface FilaFirma {
  id: number;
  userId: number;
  usuario: string | null;
  usuarioCorreo: string | null;
  nombreMostrar: string;
  cargo: string | null;
  emailContacto: string | null;
  notas: string | null;
  activo: boolean;
  creadoPor: string | null;
  creadoEn: string | null;
}

interface FilaPapeleraFirma {
  id: number;
  nombreMostrar: string;
  cargo: string | null;
  usuario: string | null;
  eliminadoEn: string;
  eliminadoPor: string | null;
}

export interface UsuarioSinFirma {
  id: number;
  nombre: string;
  correo: string | null;
  numeroDocumento: string | null;
  nombres: string | null;
  apellidos: string | null;
}

const API = '/api/inventario/firmas-usuarios';

/**
 * Firmas del personal de TI para las actas de entrega y los formatos de vacaciones (como v1):
 * tabla con búsqueda y filtro de estado, diálogo con buscador de usuario y lienzo para dibujar la
 * firma, y papelera (solo restaurar).
 */
@Component({
  selector: 'nx-firmas-usuarios',
  imports: [
    SelectorBuscable,
    FormsModule,
    DatePipe,
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    Paginacion,
    FirmaCanvas,
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
  ],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower, lucidePowerOff, lucideRotateCcw, lucideTrash2 })],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">{{ verPapelera() ? 'Papelera de firmas' : 'Firmas de usuarios' }}</h1>
          <p class="text-sm text-muted-foreground">Firmas del personal de TI para las actas de entrega.</p>
        </div>
        <div class="flex gap-2">
          @if (puede('ver-papelera') && (enPapelera() > 0 || verPapelera())) {
            <button hlmBtn variant="outline" (click)="alternarPapelera()">{{ verPapelera() ? 'Volver al listado' : 'Papelera (' + enPapelera() + ')' }}</button>
          }
          @if (puede('crear') && !verPapelera()) {
            <button hlmBtn class="nx-fab" (click)="abrir(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nueva firma</span></button>
          }
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        <input
          hlmInput
          class="w-full max-w-sm"
          placeholder="Buscar por nombre, cargo o usuario..."
          [value]="verPapelera() ? papelera.busqueda() : listado.busqueda()"
          (input)="(verPapelera() ? papelera : listado).buscar($any($event.target).value)"
        />
        @if (!verPapelera()) {
          <select class="h-9 rounded-md border bg-background px-2 text-sm" [value]="activo()" (change)="filtrarEstado($any($event.target).value)">
            <option value="">Todos los estados</option>
            <option value="true">Activas</option>
            <option value="false">Inactivas</option>
          </select>
        }
      </div>

      @if (verPapelera()) {
        <div hlmTableContainer class="rounded-xl border">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>Nombre</th>
                <th hlmTh>Usuario</th>
                <th hlmTh>Eliminada</th>
                <th hlmTh>Por</th>
                <th hlmTh class="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (f of papelera.filas(); track f.id) {
                <tr hlmTr>
                  <td hlmTd>
                    <div class="font-medium">{{ f.nombreMostrar }}</div>
                    <div class="text-xs text-muted-foreground">{{ f.cargo ?? '' }}</div>
                  </td>
                  <td hlmTd>{{ f.usuario ?? '—' }}</td>
                  <td hlmTd>{{ f.eliminadoEn | date: 'dd/MM/yyyy HH:mm' }}</td>
                  <td hlmTd>{{ f.eliminadoPor ?? '—' }}</td>
                  <td hlmTd class="text-right">
                    @if (puede('restaurar')) {
                      <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="accionesPapelera" align="end" [attr.aria-label]="'Acciones de ' + f.nombreMostrar" title="Acciones">
                        <ng-icon name="lucideEllipsis" />
                      </button>
                      <ng-template #accionesPapelera>
                        <hlm-dropdown-menu class="w-48">
                          <button hlmDropdownMenuItem (click)="restaurar(f)"><ng-icon name="lucideRotateCcw" />Restaurar</button>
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
                <th hlmTh nxOrden="usuario" [listado]="listado">Usuario</th>
                <th hlmTh>Firma</th>
                <th hlmTh nxOrden="estado" [listado]="listado">Estado</th>
                <th hlmTh nxOrden="creada" [listado]="listado">Creada</th>
                <th hlmTh class="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (f of listado.filas(); track f.id) {
                <tr hlmTr>
                  <td hlmTd>
                    <div class="font-medium">{{ f.nombreMostrar }}</div>
                    <div class="text-xs text-muted-foreground">{{ f.cargo ?? '' }}</div>
                  </td>
                  <td hlmTd>
                    <div>{{ f.usuario ?? '—' }}</div>
                    <div class="text-xs text-muted-foreground">{{ f.usuarioCorreo ?? '' }}</div>
                  </td>
                  <td hlmTd>
                    <img [src]="imagen(f.id)" alt="Firma de {{ f.nombreMostrar }}" class="h-10 max-w-32 rounded border bg-white object-contain" loading="lazy" />
                  </td>
                  <td hlmTd>
                    <span hlmBadge [variant]="f.activo ? 'default' : 'secondary'">{{ f.activo ? 'Activa' : 'Inactiva' }}</span>
                  </td>
                  <td hlmTd class="text-sm text-muted-foreground">{{ f.creadoEn ? (f.creadoEn | date: 'dd/MM/yyyy') : '—' }} · {{ f.creadoPor ?? 'Sistema' }}</td>
                  <td hlmTd class="text-right">
                    @if (puede('editar') || puede('eliminar')) {
                      <button hlmBtn size="icon-sm" variant="ghost" [hlmDropdownMenuTrigger]="acciones" align="end" [attr.aria-label]="'Acciones de ' + f.nombreMostrar" title="Acciones">
                        <ng-icon name="lucideEllipsis" />
                      </button>
                      <ng-template #acciones>
                        <hlm-dropdown-menu class="w-48">
                          @if (puede('editar')) {
                            <button hlmDropdownMenuItem (click)="abrir(f)"><ng-icon name="lucidePencil" />Editar</button>
                            <button hlmDropdownMenuItem (click)="cambiarEstado(f)"><ng-icon [name]="f.activo ? 'lucidePowerOff' : 'lucidePower'" />{{ f.activo ? 'Desactivar' : 'Activar' }}</button>
                          }
                          @if (puede('eliminar')) {
                            <hlm-dropdown-menu-separator />
                            <button hlmDropdownMenuItem variant="destructive" (click)="eliminar(f)"><ng-icon name="lucideTrash2" />Eliminar</button>
                          }
                        </hlm-dropdown-menu>
                      </ng-template>
                    }
                  </td>
                </tr>
              } @empty {
                <tr hlmTr>
                  <td hlmTd colspan="6" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="listado.cargando()">{{ listado.cargando() ? 'Cargando...' : 'No hay firmas registradas.' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <nx-paginacion [pagina]="listado.pagina()" [ultimaPagina]="listado.ultimaPagina()" [total]="listado.total()" (cambiar)="listado.irA($event)" />
      }
    </div>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="flex max-h-[90vh] flex-col sm:max-w-2xl">
        <form class="flex min-h-0 flex-col gap-4" (ngSubmit)="guardar()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ editando() === 'nueva' ? 'Nueva firma' : 'Editar firma' }}</h3>
            <p hlmDialogDescription>La firma aparece en las actas que crea el usuario y en los formatos de vacaciones que aprueba.</p>
          </hlm-dialog-header>

          <div class="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
            <div class="space-y-1.5">
              <span hlmLabel>Usuario</span>
              @if (usuarioElegido(); as u) {
                <div class="flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
                  <div>
                    <div class="font-medium">{{ u.nombre }}</div>
                    <div class="text-xs text-muted-foreground">{{ u.correo ?? '' }}</div>
                  </div>
                  <button hlmBtn type="button" size="sm" variant="ghost" (click)="usuarioElegido.set(null)">Cambiar</button>
                </div>
              } @else {
                <input hlmInput class="w-full" name="buscarUsuario" placeholder="Buscar por nombre, correo o DNI (mínimo 2 letras)..." [ngModel]="textoUsuario()" (ngModelChange)="buscarUsuarios($event)" autocomplete="off" />
                @if (resultados().length > 0) {
                  <ul class="max-h-48 overflow-y-auto rounded-md border text-sm">
                    @for (u of resultados(); track u.id) {
                      <li>
                        <button type="button" class="w-full px-3 py-2 text-left hover:bg-muted" (click)="elegirUsuario(u)">
                          <div class="font-medium">{{ u.nombre }}</div>
                          <div class="text-xs text-muted-foreground">{{ u.correo ?? '' }}{{ u.numeroDocumento ? ' · DNI ' + u.numeroDocumento : '' }}</div>
                        </button>
                      </li>
                    }
                  </ul>
                } @else if (textoUsuario().trim().length >= 2 && !buscando()) {
                  <p class="text-sm text-muted-foreground">No hay usuarios sin firma que coincidan.</p>
                }
              }
              @if (errores()['userId']) {
                <p class="text-sm text-destructive">{{ errores()['userId'] }}</p>
              }
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <div class="space-y-1.5">
                <label hlmLabel for="nombreMostrar">Nombre a mostrar</label>
                <input hlmInput id="nombreMostrar" name="nombreMostrar" class="w-full" [(ngModel)]="nombreMostrar" />
                @if (errores()['nombreMostrar']) {
                  <p class="text-sm text-destructive">{{ errores()['nombreMostrar'] }}</p>
                }
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="cargo">Cargo</label>
                <input hlmInput id="cargo" name="cargo" class="w-full" [(ngModel)]="cargo" placeholder="Analista de Infraestructura" />
                @if (errores()['cargo']) {
                  <p class="text-sm text-destructive">{{ errores()['cargo'] }}</p>
                }
              </div>
              <div class="space-y-1.5 sm:col-span-2">
                <label hlmLabel for="emailContacto">Correo</label>
                <input hlmInput id="emailContacto" name="emailContacto" type="email" class="w-full" [(ngModel)]="emailContacto" />
                @if (errores()['emailContacto']) {
                  <p class="text-sm text-destructive">{{ errores()['emailContacto'] }}</p>
                }
              </div>
              <div class="space-y-1.5 sm:col-span-2">
                <label hlmLabel for="notas">Notas</label>
                <textarea hlmTextarea id="notas" name="notas" rows="2" maxlength="1000" class="w-full" [(ngModel)]="notas"></textarea>
                @if (errores()['notas']) {
                  <p class="text-sm text-destructive">{{ errores()['notas'] }}</p>
                }
              </div>
            </div>

            <div class="space-y-1.5">
              <span hlmLabel>Firma</span>
              @if (firmaActual(); as actual) {
                <div class="flex items-center gap-3 text-sm text-muted-foreground">
                  <img [src]="actual" alt="Firma actual" class="h-14 max-w-48 rounded border bg-white object-contain" />
                  <span>Si no dibujas otra, se conserva la actual.</span>
                </div>
              }
              <nx-firma-canvas (cambio)="firmaBase64.set($event)" />
              @if (errores()['firmaBase64']) {
                <p class="text-sm text-destructive">{{ errores()['firmaBase64'] }}</p>
              }
            </div>

            <label class="flex items-center gap-2 text-sm">
              <input type="checkbox" class="size-4 accent-primary" name="activo" [(ngModel)]="activoFirma" />
              Activa
            </label>
          </div>

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="cerrar()">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando()">{{ guardando() ? 'Guardando...' : 'Guardar' }}</button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class FirmasUsuarios implements OnInit {
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  /** Filtro de estado: '' todos, 'true' activas, 'false' inactivas */
  readonly activo = signal('');
  readonly listado = new ListadoServidor<FilaFirma>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaFirma>>(API, { busqueda, pagina, orden, activo: this.activo() }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, { activo: this.activo });
  }
  readonly papelera = new ListadoServidor<FilaPapeleraFirma>((busqueda, pagina) =>
    this.http.get<Pagina<FilaPapeleraFirma>>(`${API}/papelera`, { busqueda, pagina }),
  );
  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);
  /** Cambia al guardar, para que el navegador no muestre la imagen anterior de su caché */
  private readonly version = signal(Date.now());

  readonly editando = signal<FilaFirma | 'nueva' | null>(null);
  readonly usuarioElegido = signal<UsuarioSinFirma | null>(null);
  readonly textoUsuario = signal('');
  readonly resultados = signal<UsuarioSinFirma[]>([]);
  readonly buscando = signal(false);
  readonly firmaBase64 = signal<string | null>(null);
  readonly firmaActual = signal<string | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  nombreMostrar = '';
  cargo = '';
  emailContacto = '';
  notas = '';
  activoFirma = true;

  private espera?: ReturnType<typeof setTimeout>;
  private pedidoUsuarios = 0;

  ngOnInit(): void {
    this.listado.cargar(1);
    this.contarPapelera();
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`inventario.firmas-usuarios.${accion}`);
  }

  imagen(id: number): string {
    return `${this.apiUrl}${API}/${id}/imagen?v=${this.version()}`;
  }

  filtrarEstado(valor: string): void {
    this.activo.set(valor);
    this.listado.cargar(1);
  }

  alternarPapelera(): void {
    this.verPapelera.update((ver) => !ver);
    (this.verPapelera() ? this.papelera : this.listado).cargar(1);
  }

  abrir(firma: FilaFirma | null): void {
    this.usuarioElegido.set(
      firma ? { id: firma.userId, nombre: firma.usuario ?? '', correo: firma.usuarioCorreo, numeroDocumento: null, nombres: null, apellidos: null } : null,
    );
    this.textoUsuario.set('');
    this.resultados.set([]);
    this.nombreMostrar = firma?.nombreMostrar ?? '';
    this.cargo = firma?.cargo ?? '';
    this.emailContacto = firma?.emailContacto ?? '';
    this.notas = firma?.notas ?? '';
    this.activoFirma = firma?.activo ?? true;
    this.firmaBase64.set(null);
    this.firmaActual.set(firma ? this.imagen(firma.id) : null);
    this.errores.set({});
    this.editando.set(firma ?? 'nueva');
  }

  cerrar(): void {
    this.editando.set(null);
  }

  /** Busca 300 ms después de la última tecla, con 2 letras como mínimo (como v1). */
  buscarUsuarios(texto: string): void {
    this.textoUsuario.set(texto);
    clearTimeout(this.espera);
    if (texto.trim().length < 2) {
      this.resultados.set([]);
      return;
    }
    this.espera = setTimeout(async () => {
      const pedido = ++this.pedidoUsuarios;
      this.buscando.set(true);
      try {
        const usuarios = await this.http.get<UsuarioSinFirma[]>(`${API}/buscar-usuarios`, { q: texto.trim() });
        if (pedido === this.pedidoUsuarios) {
          this.resultados.set(usuarios);
        }
      } catch (error) {
        avisos.error(error);
      } finally {
        if (pedido === this.pedidoUsuarios) {
          this.buscando.set(false);
        }
      }
    }, 300);
  }

  /** Prellena el nombre (en mayúsculas, con los datos de su persona si los hay) y el correo. */
  elegirUsuario(usuario: UsuarioSinFirma): void {
    this.usuarioElegido.set(usuario);
    const nombrePersona = [usuario.nombres, usuario.apellidos].filter((parte) => !!parte).join(' ');
    this.nombreMostrar = (nombrePersona || usuario.nombre).toUpperCase();
    this.emailContacto = usuario.correo ?? '';
    this.resultados.set([]);
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    const datos = {
      userId: this.usuarioElegido()?.id ?? null,
      nombreMostrar: this.nombreMostrar,
      cargo: this.cargo,
      emailContacto: this.emailContacto,
      notas: this.notas,
      activo: this.activoFirma,
      firmaBase64: this.firmaBase64(),
    };

    try {
      if (editando === 'nueva') {
        await this.http.post(API, datos);
        avisos.exito('Firma registrada correctamente.');
      } else {
        await this.http.put(`${API}/${editando.id}`, datos);
        avisos.exito('Firma actualizada correctamente.');
      }
      this.version.set(Date.now());
      this.cerrar();
      await this.listado.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  async cambiarEstado(firma: FilaFirma): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${API}/${firma.id}/estado`), 'Estado actualizado correctamente.');
  }

  async eliminar(firma: FilaFirma): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar firma',
      mensaje: `La firma de "${firma.nombreMostrar}" irá a la papelera y dejará de usarse en las actas.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${API}/${firma.id}`), 'Firma enviada a la papelera.');
    }
  }

  async restaurar(firma: FilaPapeleraFirma): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${API}/papelera/${firma.id}/restaurar`), 'Firma restaurada.');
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
      this.enPapelera.set((await this.http.get<{ total: number }>(`${API}/papelera/total`)).total);
    }
  }
}
