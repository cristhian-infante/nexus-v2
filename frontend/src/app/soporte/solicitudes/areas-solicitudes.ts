import {
  Component,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideArrowRight,
  lucidePencil,
  lucidePlus,
  lucideRefreshCw,
  lucideTrash2,
  lucideTriangleAlert,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_SOLICITUDES, AreaConfig, iniciales } from './solicitudes.modelo';
import { Paginacion } from '../../compartido/paginacion';
import { SelectorBuscable } from '../../compartido/selector-buscable';

/** Lo que haría "Actualizar áreas" (GET .../sincronizar-ad/vista-previa) */
interface VistaPreviaAreas {
  areasNuevas: string[];
  cambios: { area: string; nueva: boolean; campo: 'Gerente' | 'Jefe'; actual: string | null; propuesto: string; origen: string }[];
  gerentesSinUsuario: { area: string; gerente: string }[];
}

interface Usuario {
  id: number;
  nombre: string;
  correo: string | null;
}

/** Usuario de esta área (según RR.HH. o Microsoft) */
interface PersonaDelArea extends Usuario {
  /** Supervisor de RR.HH. (o el jefe de Microsoft si RR.HH. no lo tiene) */
  jefe: string | null;
  /** Gerente de RR.HH. */
  gerente: string | null;
  cargo: string | null;
}

const API = `${API_SOLICITUDES}/areas`;
const POR_PAGINA = 10;

/** Elige a una persona entre los usuarios activos, con búsqueda por nombre o correo (hay cientos). */
@Component({
  selector: 'nx-elegir-usuario',
  imports: [FormsModule, HlmInputImports],
  template: `
    <div class="relative">
      <button
        type="button"
        class="flex h-9 w-full items-center justify-between rounded-md border bg-background px-3 text-left text-sm hover:bg-muted"
        (click)="abierto.set(!abierto())"
      >
        <span class="truncate" [class.text-muted-foreground]="!elegido()">{{
          elegido()?.nombre ?? placeholder()
        }}</span>
        <span class="text-muted-foreground">▾</span>
      </button>
      @if (abierto()) {
        <div class="absolute z-30 mt-1 w-full rounded-md border bg-popover p-2 shadow-md">
          <!-- Sin ngModel: este selector vive dentro del formulario del área y un ngModel sin name lo deja sin filtrar -->
          <input
            hlmInput
            class="mb-2 h-8 w-full"
            placeholder="Buscar por nombre o correo..."
            [value]="texto()"
            (input)="texto.set($any($event.target).value)"
          />
          <ul class="max-h-60 overflow-y-auto">
            <li>
              <button
                type="button"
                class="w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted"
                (click)="elegir(null)"
              >
                Sin asignar
              </button>
            </li>
            @for (u of visibles(); track u.id) {
              <li>
                <button
                  type="button"
                  class="w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                  [class.bg-muted]="u.id === valor()"
                  (click)="elegir(u.id)"
                >
                  <p class="truncate text-sm">{{ u.nombre }}</p>
                  <p class="truncate text-xs text-muted-foreground">{{ u.correo }}</p>
                </button>
              </li>
            } @empty {
              <li class="px-2 py-1.5 text-sm text-muted-foreground">Nadie coincide.</li>
            }
          </ul>
        </div>
      }
    </div>
  `,
})
export class ElegirUsuario {
  readonly usuarios = input.required<Usuario[]>();
  readonly valor = model<number | null>(null);
  readonly placeholder = input('');

  readonly abierto = signal(false);
  readonly texto = signal('');
  readonly elegido = computed(() => this.usuarios().find((u) => u.id === this.valor()));
  readonly visibles = computed(() => {
    const texto = this.texto().toLowerCase();
    return this.usuarios()
      .filter((u) => `${u.nombre} ${u.correo ?? ''}`.toLowerCase().includes(texto))
      .slice(0, 100);
  });

  private readonly elemento = inject(ElementRef);

  elegir(id: number | null): void {
    this.valor.set(id);
    this.abierto.set(false);
    this.texto.set('');
  }

  /** Se cierra al hacer clic fuera */
  @HostListener('document:click', ['$event'])
  cerrarAfuera(evento: MouseEvent): void {
    if (!this.elemento.nativeElement.contains(evento.target)) {
      this.abierto.set(false);
    }
  }
}

/**
 * Áreas y sus aprobadores de solicitudes (Areas de v1): aprueba el gerente (antes, el primer filtro si el área lo tiene);
 * el jefe del área ya no aprueba.
 * Pide soporte.solicitudes.configurar.
 */
@Component({
  selector: 'nx-areas-solicitudes',
  imports: [
    SelectorBuscable,
    FormsModule,
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTableImports,
    ElegirUsuario,
    Paginacion,
  ],
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucideArrowRight,
      lucidePencil,
      lucidePlus,
      lucideRefreshCw,
      lucideTrash2,
      lucideTriangleAlert,
    }),
  ],
  template: `
    <div class="flex flex-col gap-6">
      <div class="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div class="min-w-0 max-w-3xl flex-1">
          <a
            routerLink="/soporte/solicitudes"
            class="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"
          >
            <ng-icon name="lucideArrowLeft" size="14" />
            Solicitudes
          </a>
          <h1 class="mt-1 text-2xl font-bold tracking-tight">Áreas y aprobadores</h1>
          <p class="text-sm text-muted-foreground">
            Cada solicitud la aprueba el gerente que RR.HH. tiene para quien la pide (antes, el primer
            filtro si el área lo tiene) y luego TI la atiende. Las áreas y su gerente salen de RR.HH.:
            al actualizar, el gerente de RR.HH. reemplaza al que haya. El gerente del área solo se usa
            para quien no tiene gerente en RR.HH.
          </p>
        </div>
        <div class="flex shrink-0 flex-wrap gap-2">
          <button
            hlmBtn
            variant="outline"
            [disabled]="sincronizando()"
            title="Muestra las áreas que faltan y los gerentes y jefes que tiene RR.HH. para revisarlos antes de aplicarlos"
            (click)="sincronizar()"
          >
            <ng-icon name="lucideRefreshCw" [class.animate-spin]="sincronizando()" />Actualizar
            áreas
          </button>
          @if (vacias() > 0) {
            <button
              hlmBtn
              variant="outline"
              class="text-destructive hover:text-destructive"
              [disabled]="limpiando()"
              title="Elimina las áreas sin personas, sin solicitudes y sin subáreas"
              (click)="quitarVacias()"
            >
              <ng-icon name="lucideTrash2" />Quitar áreas vacías ({{ vacias() }})
            </button>
          }
          <button hlmBtn class="nx-fab" (click)="abrir(null)">
            <ng-icon name="lucidePlus" /><span>Nueva área</span>
          </button>
        </div>
      </div>

      @if (sinGerente() > 0) {
        <div
          class="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
        >
          <ng-icon name="lucideTriangleAlert" />
          <span
            ><strong>{{
              sinGerente() === 1
                ? '1 área activa no tiene gerente'
                : sinGerente() + ' áreas activas no tienen gerente'
            }}</strong
            >: no pueden recibir solicitudes.</span
          >
        </div>
      }

      @if (areas().length > 0) {
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            hlmInput
            class="w-full sm:max-w-sm"
            placeholder="Buscar área o gerente..."
            [ngModel]="busqueda()"
            (ngModelChange)="busqueda.set($event); pagina.set(1)"
          />
          <label class="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              class="size-4 accent-primary"
              [ngModel]="soloSinGerente()"
              (ngModelChange)="soloSinGerente.set($event); pagina.set(1)"
            />
            Solo sin gerente
          </label>
          <span class="text-sm text-muted-foreground sm:ml-auto"
            >{{ visibles().length }} de {{ areas().length }} áreas</span
          >
        </div>
      }

      @if (cargado() && areas().length === 0) {
        <p
          class="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground"
        >
          Aún no hay áreas. Crea la primera para que la gente pueda pedir solicitudes.
        </p>
      } @else {
        <div hlmTableContainer class="rounded-xl border">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh>Área</th>
                <th hlmTh>Recorrido de aprobación</th>
                <th
                  hlmTh
                  class="text-right"
                  title="Usuarios activos de esta área según RR.HH. (o Microsoft)"
                >
                  Personas
                </th>
                <th hlmTh class="text-right">Solicitudes</th>
                <th hlmTh class="w-24"></th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (a of enPagina(); track a.id) {
                <tr hlmTr [class.opacity-60]="!a.estado">
                  <td hlmTd>
                    <p class="font-medium">{{ a.nombre }}</p>
                    <p class="text-xs text-muted-foreground">
                      {{ a.padre ? 'Dentro de ' + a.padre : !a.estado ? 'Inactiva' : '' }}
                    </p>
                  </td>
                  <td hlmTd>
                    <div class="flex flex-wrap items-center gap-1.5 text-sm">
                      @if (a.filtro) {
                        <span class="inline-flex items-center gap-1.5" title="Primer filtro">
                          <span
                            class="flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold"
                            >{{ iniciales(a.filtro) }}</span
                          >
                          {{ a.filtro }}
                        </span>
                        <ng-icon name="lucideArrowRight" size="12" class="text-muted-foreground" />
                      }
                      @if (a.gerente) {
                        <span class="inline-flex items-center gap-1.5">
                          <span
                            class="flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold"
                            >{{ iniciales(a.gerente) }}</span
                          >
                          {{ a.gerente }}
                        </span>
                      } @else {
                        <span
                          class="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          >Sin gerente</span
                        >
                      }
                    </div>
                    @if (a.gerenteRrhhSinUsuario) {
                      <p class="mt-1 text-xs text-amber-700 dark:text-amber-400">
                        Gerente según RR.HH.: {{ a.gerenteRrhhSinUsuario }}, que aún no tiene usuario. Cuando lo tenga, pulsa "Actualizar áreas".
                      </p>
                    }
                  </td>
                  <td hlmTd class="text-right tabular-nums">
                    @if (a.personas > 0) {
                      <button
                        type="button"
                        class="rounded-md px-2 py-1 font-medium text-primary underline-offset-4 hover:bg-primary/10 hover:underline"
                        [title]="'Ver las personas de ' + a.nombre"
                        (click)="verPersonas(a)"
                      >
                        {{ a.personas }}
                      </button>
                    } @else {
                      <span class="px-2 text-muted-foreground">0</span>
                    }
                  </td>
                  <td hlmTd class="text-right tabular-nums">{{ a.solicitudes }}</td>
                  <td hlmTd>
                    <div class="flex justify-end gap-1">
                      <button
                        hlmBtn
                        variant="ghost"
                        size="icon"
                        [attr.aria-label]="'Editar ' + a.nombre"
                        (click)="abrir(a)"
                      >
                        <ng-icon name="lucidePencil" />
                      </button>
                      <button
                        hlmBtn
                        variant="ghost"
                        size="icon"
                        class="text-destructive"
                        [disabled]="a.solicitudes > 0"
                        [attr.aria-label]="'Eliminar ' + a.nombre"
                        [title]="
                          a.solicitudes > 0
                            ? 'Tiene solicitudes: desactívala en lugar de eliminarla'
                            : 'Eliminar'
                        "
                        (click)="eliminar(a)"
                      >
                        <ng-icon name="lucideTrash2" />
                      </button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr hlmTr>
                  <td
                    hlmTd
                    colspan="5"
                    class="py-8 text-center text-muted-foreground"
                    [attr.aria-busy]="!cargado()"
                  >
                    {{ cargado() ? 'Ninguna área coincide.' : 'Cargando...' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <nx-paginacion
          [pagina]="pagina()"
          [ultimaPagina]="ultimaPagina()"
          [total]="visibles().length"
          (cambiar)="pagina.set($event)"
        />
      }
    </div>

    <hlm-dialog [state]="personasDe() ? 'open' : 'closed'" (closed)="personasDe.set(null)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="flex max-h-[85vh] flex-col sm:max-w-2xl"
      >
        @if (personasDe(); as area) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ area.nombre }}</h3>
            <p hlmDialogDescription>
              {{ area.personas === 1 ? '1 persona es' : area.personas + ' personas son' }} de esta
              área según RR.HH. (o Microsoft, si RR.HH. no las tiene). Puedes poner a una de gerente
              desde aquí.
            </p>
          </hlm-dialog-header>
          @if (personas().length > 8) {
            <input
              hlmInput
              class="w-full"
              placeholder="Buscar por nombre, correo o jefe..."
              [ngModel]="buscarPersona()"
              (ngModelChange)="buscarPersona.set($event)"
            />
          }
          <ul class="-mx-1 min-h-0 flex-1 divide-y overflow-y-auto">
            @for (p of personasVisibles(); track p.id) {
              <li class="flex items-center gap-3 px-1 py-2.5">
                <span
                  class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                  >{{ iniciales(p.nombre) }}</span
                >
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium">
                    {{ p.nombre }}
                    @if (p.id === area.gerenteId) {
                      <span
                        class="ml-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary"
                        >Gerente</span
                      >
                    }
                  </p>
                  <p class="truncate text-xs text-muted-foreground">
                    {{ p.cargo ? p.cargo + ' · ' : '' }}{{ p.correo }}
                  </p>
                  <p class="truncate text-xs text-muted-foreground">
                    Jefe inmediato: {{ p.jefe ?? '—' }} · Gerente: {{ p.gerente ?? '—' }}
                  </p>
                </div>
                <div class="flex shrink-0 gap-1">
                  <button
                    hlmBtn
                    size="sm"
                    variant="outline"
                    [disabled]="asignando() || p.id === area.gerenteId"
                    (click)="asignar(area, 'gerenteId', p)"
                  >
                    Gerente
                  </button>
                </div>
              </li>
            } @empty {
              <li class="py-8 text-center text-sm text-muted-foreground">
                {{ cargandoPersonas() ? 'Cargando...' : 'Nadie coincide.' }}
              </li>
            }
          </ul>
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <hlm-dialog [state]="editando() ? 'open' : 'closed'" (closed)="editando.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-lg">
        @if (editando(); as e) {
          <form class="space-y-4" (ngSubmit)="guardar()">
            <hlm-dialog-header>
              <h3 hlmDialogTitle>{{ e === 'nueva' ? 'Nueva área' : 'Editar área' }}</h3>
              <p hlmDialogDescription>Quién aprueba las solicitudes de la gente de esta área.</p>
            </hlm-dialog-header>

            <div class="grid gap-1.5">
              <label hlmLabel for="nombre">Nombre</label>
              <input
                hlmInput
                id="nombre"
                name="nombre"
                maxlength="150"
                [(ngModel)]="datos.nombre"
              />
              <p class="text-xs text-muted-foreground">
                Escríbelo como el área en RR.HH. (o el Departamento en Microsoft): así se sugiere
                solo al pedir.
              </p>
              @if (errores()['nombre']) {
                <p class="text-sm text-destructive">{{ errores()['nombre'] }}</p>
              }
            </div>
            <div class="grid gap-1.5">
              <span hlmLabel>Primer filtro (aprueba antes que el gerente)</span>
              <nx-elegir-usuario
                [usuarios]="usuarios()"
                [(valor)]="datos.filtroId"
                placeholder="Sin primer filtro: va directo al gerente"
              />
              @if (datos.filtroId) {
                <label class="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    name="filtroEnTodasLasAreas"
                    class="size-4 accent-primary"
                    [(ngModel)]="datos.filtroEnTodasLasAreas"
                  />
                  Usar este primer filtro en todas las áreas
                </label>
              }
              @if (errores()['filtroId']) {
                <p class="text-sm text-destructive">{{ errores()['filtroId'] }}</p>
              }
            </div>
            <div class="grid gap-1.5">
              <span hlmLabel>Gerente</span>
              <nx-elegir-usuario
                [usuarios]="usuarios()"
                [(valor)]="datos.gerenteId"
                placeholder="Elige al gerente"
              />
              @if (!datos.gerenteId) {
                <p class="text-xs text-amber-600">
                  Sin gerente el área no puede recibir solicitudes.
                </p>
              }
              @if (errores()['gerenteId']) {
                <p class="text-sm text-destructive">{{ errores()['gerenteId'] }}</p>
              }
            </div>
            <div class="grid gap-1.5">
              <label hlmLabel for="padre">Área padre (opcional, solo para ordenar)</label>
              <select
                id="padre"
                name="padre"
                class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                [(ngModel)]="datos.padreId"
              >
                <option [ngValue]="null">Ninguna</option>
                @for (a of areas(); track a.id) {
                  @if (e === 'nueva' || a.id !== e.id) {
                    <option [ngValue]="a.id">{{ a.nombre }}</option>
                  }
                }
              </select>
              @if (errores()['padreId']) {
                <p class="text-sm text-destructive">{{ errores()['padreId'] }}</p>
              }
            </div>
            <label
              class="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
            >
              Activa
              <input
                type="checkbox"
                name="estado"
                class="size-4 accent-primary"
                [(ngModel)]="datos.estado"
              />
            </label>

            <hlm-dialog-footer>
              <button
                hlmBtn
                type="button"
                variant="outline"
                [disabled]="guardando()"
                (click)="editando.set(null)"
              >
                Cancelar
              </button>
              <button hlmBtn type="submit" [disabled]="guardando()">
                {{ guardando() ? 'Guardando...' : 'Guardar' }}
              </button>
            </hlm-dialog-footer>
          </form>
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <!-- Actualizar áreas: primero se revisa lo que cambiaría y luego se aplica -->
    <hlm-dialog [state]="vistaPrevia() ? 'open' : 'closed'" (closed)="aplicando() || vistaPrevia.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[94vh] w-[calc(100vw-1.5rem)] overflow-y-auto sm:max-w-[min(80rem,calc(100vw-4rem))]">
        @if (vistaPrevia(); as v) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Actualizar áreas desde RR.HH.</h3>
            <p hlmDialogDescription>
              Revisa lo que cambiará. Nada se guarda hasta que pulses "Aplicar cambios".
            </p>
          </hlm-dialog-header>

          @if (!hayCambios(v)) {
            <p class="rounded-lg border bg-muted/40 p-4 text-sm">Las áreas, sus gerentes y sus jefes ya están al día.</p>
          }
          <!-- A lo ancho: a la izquierda los aprobadores que cambian, a la derecha las áreas nuevas y los gerentes sin usuario (todo a la vista, sin bajar) -->
          <div
            class="grid gap-4 lg:items-start"
            [class.lg:grid-cols-2]="v.cambios.length > 0 && (v.areasNuevas.length > 0 || v.gerentesSinUsuario.length > 0)"
          >
          @if (v.cambios.length) {
            <section class="space-y-1.5">
              <h4 class="text-sm font-semibold">Aprobadores ({{ v.cambios.length }})</h4>
              <ul class="divide-y rounded-lg border text-sm">
                @for (c of v.cambios; track $index) {
                  <li class="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2">
                    <span class="font-medium">{{ c.area }}</span>
                    <span class="text-xs text-muted-foreground">· {{ c.campo }}</span>
                    <span class="ml-auto flex items-center gap-1.5">
                      <span class="text-muted-foreground line-through">{{ c.actual ?? 'sin ' + c.campo.toLowerCase() }}</span>
                      <ng-icon name="lucideArrowRight" size="12" class="text-muted-foreground" />
                      <span class="font-medium">{{ c.propuesto }}</span>
                      <span class="text-[10px] text-muted-foreground">({{ c.origen }})</span>
                    </span>
                  </li>
                }
              </ul>
            </section>
          }
          @if (v.areasNuevas.length || v.gerentesSinUsuario.length) {
          <div class="space-y-4">
          @if (v.areasNuevas.length) {
            <section class="space-y-1.5">
              <h4 class="text-sm font-semibold">Áreas nuevas ({{ v.areasNuevas.length }})</h4>
              <p class="text-sm text-muted-foreground">{{ v.areasNuevas.join(', ') }}</p>
            </section>
          }
          @if (v.gerentesSinUsuario.length) {
            <section class="space-y-1.5">
              <h4 class="flex items-center gap-1.5 text-sm font-semibold text-amber-700 dark:text-amber-400">
                <ng-icon name="lucideTriangleAlert" size="14" />Gerentes de RR.HH. sin usuario ({{ v.gerentesSinUsuario.length }})
              </h4>
              <p class="text-xs text-muted-foreground">No se ponen hasta que tengan usuario (por su DNI): sincroniza los usuarios de Microsoft o créalos y vuelve a actualizar.</p>
              <ul class="divide-y rounded-lg border border-amber-200 text-sm dark:border-amber-900">
                @for (g of v.gerentesSinUsuario; track g.area) {
                  <li class="px-3 py-2"><span class="font-medium">{{ g.area }}</span> · {{ g.gerente }}</li>
                }
              </ul>
            </section>
          }
          </div>
          }
          </div>

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" [disabled]="aplicando()" (click)="vistaPrevia.set(null)">
              {{ hayCambios(v) ? 'Cancelar' : 'Cerrar' }}
            </button>
            @if (hayCambios(v)) {
              <button hlmBtn type="button" [disabled]="aplicando()" (click)="aplicarCambios()">
                {{ aplicando() ? 'Aplicando...' : 'Aplicar cambios' }}
              </button>
            }
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class AreasSolicitudes implements OnInit {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);
  protected readonly iniciales = iniciales;

  readonly areas = signal<AreaConfig[]>([]);
  readonly usuarios = signal<Usuario[]>([]);
  readonly cargado = signal(false);
  readonly sincronizando = signal(false);
  /** Lo que haría "Actualizar áreas": se revisa en una ventana y se aplica con "Aplicar cambios" */
  readonly vistaPrevia = signal<VistaPreviaAreas | null>(null);
  readonly aplicando = signal(false);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});
  readonly editando = signal<AreaConfig | 'nueva' | null>(null);
  readonly sinGerente = computed(() => this.areas().filter((a) => a.estado && !a.gerenteId).length);
  readonly busqueda = signal('');
  readonly soloSinGerente = signal(false);
  readonly limpiando = signal(false);
  /** Áreas sin personas ni solicitudes (las que tienen subáreas se conservan al quitar) */
  readonly vacias = computed(
    () => this.areas().filter((a) => a.personas === 0 && a.solicitudes === 0).length,
  );
  /** Las áreas que coinciden con la búsqueda (nombre, jefe o gerente) y el filtro */
  readonly visibles = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    return this.areas().filter(
      (a) =>
        (!this.soloSinGerente() || (a.estado && !a.gerenteId)) &&
        (!texto ||
          [a.nombre, a.filtro, a.gerente, a.padre].some((valor) =>
            valor?.toLowerCase().includes(texto),
          )),
    );
  });

  /** El área cuyas personas se están viendo */
  readonly personasDe = signal<AreaConfig | null>(null);
  readonly personas = signal<PersonaDelArea[]>([]);
  readonly cargandoPersonas = signal(false);
  readonly buscarPersona = signal('');
  readonly asignando = signal(false);
  readonly personasVisibles = computed(() => {
    const texto = this.buscarPersona().trim().toLowerCase();
    return this.personas().filter(
      (p) =>
        !texto ||
        [p.nombre, p.correo, p.jefe, p.cargo].some((valor) => valor?.toLowerCase().includes(texto)),
    );
  });

  /** Paginación en el navegador (ya están todas cargadas): como las demás tablas */
  readonly pagina = signal(1);
  readonly ultimaPagina = computed(() =>
    Math.max(1, Math.ceil(this.visibles().length / POR_PAGINA)),
  );
  readonly enPagina = computed(() => {
    const pagina = Math.min(this.pagina(), this.ultimaPagina());
    return this.visibles().slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  });

  datos = {
    nombre: '',
    padreId: null as number | null,
    filtroId: null as number | null,
    jefeId: null as number | null,
    gerenteId: null as number | null,
    estado: true,
    filtroEnTodasLasAreas: false,
  };

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  abrir(area: AreaConfig | null): void {
    this.datos = {
      nombre: area?.nombre ?? '',
      padreId: area?.padreId ?? null,
      filtroId: area?.filtroId ?? null,
      jefeId: area?.jefeId ?? null,
      gerenteId: area?.gerenteId ?? null,
      estado: area?.estado ?? true,
      filtroEnTodasLasAreas: false,
    };
    this.errores.set({});
    this.editando.set(area ?? 'nueva');
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const { mensaje } =
        editando === 'nueva'
          ? await this.http.post<{ mensaje: string }>(API, this.datos)
          : await this.http.put<{ mensaje: string }>(`${API}/${editando.id}`, this.datos);
      avisos.exito(mensaje);
      this.guardando.set(false);
      this.editando.set(null);
      await this.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  async eliminar(area: AreaConfig): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${area.nombre}`,
      mensaje: 'Esta acción no se puede deshacer.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    try {
      await this.http.delete(`${API}/${area.id}`);
      avisos.exito('Área eliminada.');
      await this.cargar();
    } catch (error) {
      avisos.error(error);
    }
  }

  async verPersonas(area: AreaConfig): Promise<void> {
    this.personas.set([]);
    this.buscarPersona.set('');
    this.personasDe.set(area);
    this.cargandoPersonas.set(true);
    try {
      this.personas.set(await this.http.get<PersonaDelArea[]>(`${API}/${area.id}/personas`));
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargandoPersonas.set(false);
    }
  }

  /** Pone a la persona de jefe o gerente del área (el resto del área queda igual). */
  async asignar(
    area: AreaConfig,
    campo: 'jefeId' | 'gerenteId',
    persona: PersonaDelArea,
  ): Promise<void> {
    const datos = {
      nombre: area.nombre,
      padreId: area.padreId,
      filtroId: area.filtroId,
      jefeId: area.jefeId,
      gerenteId: area.gerenteId,
      estado: area.estado,
      [campo]: persona.id,
    };
    this.asignando.set(true);
    try {
      await this.http.put(`${API}/${area.id}`, datos);
      avisos.exito(
        `${persona.nombre} es ahora ${campo === 'jefeId' ? 'jefe' : 'gerente'} de ${area.nombre}.`,
      );
      await this.cargar();
      this.personasDe.set(this.areas().find((a) => a.id === area.id) ?? null);
    } catch (error) {
      avisos.error(ErrorApi.desde(error));
    } finally {
      this.asignando.set(false);
    }
  }

  async quitarVacias(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Quitar áreas vacías',
      mensaje: `Se eliminarán las áreas sin personas en RR.HH., sin solicitudes y sin subáreas (hasta ${this.vacias()}). Esta acción no se puede deshacer.`,
      textoConfirmar: 'Quitar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    this.limpiando.set(true);
    try {
      const { mensaje } = await this.http.delete<{ eliminadas: number; mensaje: string }>(
        `${API}/vacias`,
      );
      avisos.exito(mensaje);
      await this.cargar();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.limpiando.set(false);
    }
  }

  /** Trae lo que cambiaría (sin guardar) y lo muestra para revisarlo */
  async sincronizar(): Promise<void> {
    this.sincronizando.set(true);
    try {
      this.vistaPrevia.set(await this.http.get<VistaPreviaAreas>(`${API}/sincronizar-ad/vista-previa`));
    } catch (error) {
      avisos.error(error);
    } finally {
      this.sincronizando.set(false);
    }
  }

  /** Hay algo que aplicar (las áreas sin usuario son solo un aviso) */
  hayCambios(vista: VistaPreviaAreas): boolean {
    return vista.areasNuevas.length > 0 || vista.cambios.length > 0;
  }

  async aplicarCambios(): Promise<void> {
    this.aplicando.set(true);
    try {
      const { mensaje } = await this.http.post<{ mensaje: string }>(`${API}/sincronizar-ad`);
      avisos.exito(mensaje);
      this.vistaPrevia.set(null);
      await this.cargar();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.aplicando.set(false);
    }
  }

  private async cargar(): Promise<void> {
    try {
      const { areas, usuarios } = await this.http.get<{ areas: AreaConfig[]; usuarios: Usuario[] }>(
        API,
      );
      this.areas.set(areas);
      this.usuarios.set(usuarios);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargado.set(true);
    }
  }
}
