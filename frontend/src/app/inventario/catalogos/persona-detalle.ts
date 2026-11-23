import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowRight,
  lucideArrowRightLeft,
  lucideLaptop,
  lucidePencil,
  lucidePlus,
  lucideSmartphone,
  lucideUndo2,
  lucideUserRound,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { FichaPersona, FichaPersonaComponente } from '../../compartido/ficha-persona';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { nombreApp } from '../../nucleo/marca';
import { SesionService } from '../../nucleo/sesion.service';
import { CorregirAsignacion, TransferirAsignacion } from '../asignaciones/transferir-y-corregir';

/** Un equipo que la persona tiene ahora; acta: el estado de su acta de entrega más reciente */
interface EquipoDePersona {
  asignacionId: number;
  etiqueta: string;
  tipo: string | null;
  modelo: string | null;
  desde: string | null;
  tipoAsignacion: string | null;
  acta: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | null;
}

/** Lo que la persona tiene ahora, y cuántas asignaciones de equipos tuvo en total */
interface Pertenencias {
  equipos: EquipoDePersona[];
  lineas: {
    lineaId: number;
    numero: string;
    operador: string | null;
    plan: string | null;
    equipo: string | null;
  }[];
  historial: number;
}

/**
 * Ficha de una persona (Registro maestro › Personas): la misma que ve cada uno en Mi perfil (portada con el logo de su
 * empresa, trabajo y a quién reporta, de RR.HH.), su usuario de Nexus, si tiene, y lo que tiene ahora (equipos y
 * líneas) con sus acciones: asignar, transferir, devolver y corregir, sin ir a otra pantalla.
 */
@Component({
  selector: 'nx-persona-detalle',
  imports: [
    RouterLink, Ver,
    DatePipe,
    NgIcon,
    HlmButtonImports,
    FichaPersonaComponente,
    TransferirAsignacion,
    CorregirAsignacion,
  ],
  providers: [
    provideIcons({
      lucideArrowRight,
      lucideArrowRightLeft,
      lucideLaptop,
      lucidePencil,
      lucidePlus,
      lucideSmartphone,
      lucideUndo2,
      lucideUserRound,
    }),
  ],
  template: `
    <a
      routerLink="/inventario/personas"
      class="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:hidden"
      ><svg
        class="size-3.5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m12 19-7-7 7-7" />
        <path d="M19 12H5" /></svg
      ><span>Personas</span></a
    >
    @if (noEncontrada()) {
      <div class="mt-4 rounded-xl border bg-card p-10 text-center shadow-xs">
        <p class="font-semibold">La persona no existe.</p>
      </div>
    } @else {
      <nx-ficha-persona class="mt-4" [ficha]="ficha()">
        <section class="rounded-xl border bg-card shadow-xs">
          <h2 class="border-b px-5 py-3 font-semibold">Usuario de {{ app }}</h2>
          <div class="flex flex-wrap items-center gap-3 px-5 py-4 text-sm">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
              ><ng-icon name="lucideUserRound" size="16"
            /></span>
            <div class="min-w-0 flex-1">
              @if (ficha(); as f) {
                @if (f.usuarioId) {
                  <p class="font-medium">{{ f.correo ?? f.nombre }}</p>
                  <p
                    class="text-xs"
                    [class]="f.usuarioActivo ? 'text-emerald-600' : 'text-muted-foreground'"
                  >
                    {{
                      f.usuarioActivo
                        ? 'Usuario activo: la persona sigue su estado'
                        : 'Usuario inactivo: la persona también queda inactiva'
                    }}
                  </p>
                } @else {
                  <p class="font-medium">Sin usuario</p>
                  <p class="text-xs text-muted-foreground">
                    Recibe equipos y líneas, pero no entra a {{ app }}.
                  </p>
                }
              } @else {
                <p class="text-muted-foreground">…</p>
              }
            </div>
            @if (ficha()?.usuarioId && sesion.puede('seguridad.usuarios.ver')) {
              <a
                hlmBtn
                variant="outline"
                size="sm"
                [routerLink]="['/seguridad/usuarios', ficha()!.usuarioId]"
                >Ver usuario<ng-icon name="lucideArrowRight"
              /></a>
            }
          </div>
        </section>

        <!-- Lo que tiene ahora: desde aquí se transfiere, devuelve o corrige sin ir a otra pantalla -->
        <section class="rounded-xl border bg-card shadow-xs">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
            <h2 class="font-semibold">Lo que tiene ahora</h2>
            @if (sesion.puede('inventario.asignaciones.asignar')) {
              <a
                hlmBtn
                size="sm"
                variant="outline"
                routerLink="/inventario/asignaciones/nueva"
                [queryParams]="{
                  persona: ficha()?.numeroDocumento ?? ficha()?.nombre,
                  personaId: id(),
                }"
                ><ng-icon name="lucidePlus" />Asignar equipo</a
              >
            }
          </div>
          @if (pertenencias(); as p) {
            <ul class="divide-y">
              @for (e of p.equipos; track e.asignacionId) {
                <li class="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <span
                    class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
                    ><ng-icon name="lucideLaptop" size="16"
                  /></span>
                  <div class="min-w-0 flex-1">
                    <a
                      class="font-mono font-medium hover:text-primary hover:underline"
                      nxVer="asignacion" [nxVerId]="e.asignacionId"
                      >{{ e.etiqueta }}</a
                    >
                    <p class="truncate text-xs text-muted-foreground">
                      {{ e.tipo ?? 'Equipo' }}{{ e.modelo ? ' · ' + e.modelo : ''
                      }}{{ e.desde ? ' · desde ' + (e.desde | date: 'dd/MM/yyyy') : '' }} ·
                      {{
                        e.acta === 'APROBADO'
                          ? 'acta firmada'
                          : e.acta === 'PENDIENTE'
                            ? 'acta por firmar'
                            : 'sin acta'
                      }}
                    </p>
                  </div>
                  @if (e.tipoAsignacion !== 'VENTA') {
                    <div class="flex flex-wrap gap-1.5">
                      @if (
                        e.acta !== 'APROBADO' && sesion.puede('inventario.asignaciones.asignar')
                      ) {
                        <button
                          hlmBtn
                          size="sm"
                          variant="ghost"
                          type="button"
                          (click)="corrigiendo.set(e)"
                        >
                          <ng-icon name="lucidePencil" />Corregir
                        </button>
                      }
                      @if (
                        sesion.puede('inventario.asignaciones.asignar') &&
                        sesion.puede('inventario.asignaciones.devolver')
                      ) {
                        <button
                          hlmBtn
                          size="sm"
                          variant="ghost"
                          type="button"
                          (click)="transfiriendo.set(e)"
                        >
                          <ng-icon name="lucideArrowRightLeft" />Transferir
                        </button>
                      }
                      @if (sesion.puede('inventario.asignaciones.devolver')) {
                        <a
                          hlmBtn
                          size="sm"
                          variant="ghost"
                          [routerLink]="['/inventario/asignaciones', e.asignacionId, 'devolver']"
                          ><ng-icon name="lucideUndo2" />Devolver</a
                        >
                      }
                    </div>
                  }
                </li>
              }
              @for (l of p.lineas; track l.lineaId) {
                <li class="flex items-center gap-3 px-5 py-3 text-sm">
                  <span
                    class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
                    ><ng-icon name="lucideSmartphone" size="16"
                  /></span>
                  <div class="min-w-0 flex-1">
                    <p class="font-medium tabular-nums">{{ l.numero }}</p>
                    <p class="truncate text-xs text-muted-foreground">
                      Línea {{ l.operador ?? '' }}{{ l.plan ? ' · ' + l.plan : ''
                      }}{{ l.equipo ? ' · en ' + l.equipo : '' }}
                    </p>
                  </div>
                </li>
              }
              @if (p.equipos.length === 0 && p.lineas.length === 0) {
                <li class="px-5 py-6 text-center text-sm text-muted-foreground">
                  No tiene equipos ni líneas asignados.
                </li>
              }
            </ul>
            @if (p.historial > p.equipos.length) {
              <p class="border-t px-5 py-2 text-xs text-muted-foreground">
                Tuvo {{ p.historial }} asignaciones de equipos en total.
              </p>
            }
          } @else {
            <div class="m-5 h-16 animate-pulse rounded-lg bg-muted"></div>
          }
        </section>
        @if (transfiriendo(); as t) {
          <nx-transferir-asignacion
            [abierta]="true"
            (abiertaChange)="!$event && transfiriendo.set(null)"
            [asignacionId]="t.asignacionId"
            [etiqueta]="t.etiqueta"
            [personaActual]="ficha()?.nombre ?? null"
            (hecho)="transfiriendo.set(null); cargar(id())"
          />
        }
        @if (corrigiendo(); as c) {
          <nx-corregir-asignacion
            [abierta]="true"
            (abiertaChange)="!$event && corrigiendo.set(null)"
            [asignacionId]="c.asignacionId"
            [etiqueta]="c.etiqueta"
            [personaActual]="ficha()?.nombre ?? null"
            (hecho)="corrigiendo.set(null); cargar(id())"
          />
        }
      </nx-ficha-persona>
    }
  `,
})
export class PersonaDetalle {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  /** De la ruta /inventario/personas/:id */
  readonly id = input.required<string>();

  readonly ficha = signal<FichaPersona | null>(null);
  readonly noEncontrada = signal(false);
  /** Lo que tiene ahora (equipos y líneas) */
  readonly pertenencias = signal<Pertenencias | null>(null);
  readonly transfiriendo = signal<EquipoDePersona | null>(null);
  readonly corrigiendo = signal<EquipoDePersona | null>(null);

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.cargar(id));
    });
  }

  protected async cargar(id: string): Promise<void> {
    void this.cargarPertenencias(id);
    this.ficha.set(null);
    this.noEncontrada.set(false);
    try {
      this.ficha.set(await this.http.get<FichaPersona>(`/api/organizacion/personas/${id}/ficha`));
    } catch (error) {
      if (ErrorApi.desde(error).estado === 404) {
        this.noEncontrada.set(true);
      } else {
        avisos.error(error);
      }
    }
  }

  private async cargarPertenencias(id: string): Promise<void> {
    this.pertenencias.set(null);
    try {
      this.pertenencias.set(
        await this.http.get<Pertenencias>(`/api/organizacion/personas/${id}/pertenencias`),
      );
    } catch {
      // Sin esta parte la ficha se ve igual
      this.pertenencias.set({ equipos: [], lineas: [], historial: 0 });
    }
  }
}
