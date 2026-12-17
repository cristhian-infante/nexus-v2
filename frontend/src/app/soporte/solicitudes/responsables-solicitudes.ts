import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideUserRound } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { ElegirUsuario } from './elegir-usuario';
import { API_SOLICITUDES, ResponsableBloque } from './solicitudes.modelo';

interface Configuracion {
  responsables: ResponsableBloque[];
  tecnicos: { id: number; nombre: string }[];
}

/**
 * Áreas y aprobadores › Responsables: quién atiende cada tipo de pedido (y su suplente). Al aprobarse una solicitud,
 * el aviso les llega a ellos y pueden pasarla a otro de TI; cualquiera de TI la puede tomar igual.
 */
@Component({
  selector: 'nx-responsables-solicitudes',
  imports: [NgIcon, HlmButtonImports, ElegirUsuario],
  providers: [provideIcons({ lucideUserRound })],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="max-w-3xl">
          <h2 class="flex items-center gap-2 font-semibold">
            <ng-icon name="lucideUserRound" class="text-muted-foreground" />Responsables por tipo de
            pedido
          </h2>
          <p class="mt-1 text-sm text-pretty text-muted-foreground">
            Al aprobarse una solicitud, el aviso le llega al responsable y al suplente de lo que
            pide (si nadie está elegido, a todo TI). Ellos pueden pasarla a otro de TI, y cualquiera
            de TI la puede tomar si están ocupados.
          </p>
        </div>
        <button hlmBtn size="sm" class="w-full sm:w-auto" [disabled]="!cambiado() || guardando()" (click)="guardar()">
          {{ guardando() ? 'Guardando...' : 'Guardar responsables' }}
        </button>
      </div>

      @if (filas(); as lista) {
        <div class="mt-4 divide-y rounded-lg border">
          <div
            class="hidden grid-cols-3 gap-3 bg-muted/40 px-3 py-2 text-[11px] font-medium tracking-wider text-muted-foreground uppercase sm:grid"
          >
            <span>Tipo de pedido</span><span>Responsable</span><span>Suplente</span>
          </div>
          @for (r of lista; track r.bloque) {
            <div class="grid gap-2 px-3 py-3 sm:grid-cols-3 sm:items-center sm:gap-3">
              <span class="text-sm font-medium">{{ r.titulo }}</span>
              <div class="min-w-0">
                <span class="mb-1 block text-xs text-muted-foreground sm:hidden">Responsable</span>
                <nx-elegir-usuario
                  [usuarios]="usuarios()"
                  [valor]="r.responsableId"
                  (valorChange)="cambiar(r.bloque, 'responsableId', $event)"
                  placeholder="Responsable"
                />
              </div>
              <div class="min-w-0">
                <span class="mb-1 block text-xs text-muted-foreground sm:hidden">Suplente</span>
                <nx-elegir-usuario
                  [usuarios]="usuarios()"
                  [valor]="r.suplenteId"
                  (valorChange)="cambiar(r.bloque, 'suplenteId', $event)"
                  placeholder="Suplente (opcional)"
                />
                @if (errores()[r.bloque]) {
                  <p class="mt-1 text-xs text-destructive">{{ errores()[r.bloque] }}</p>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="mt-4 h-40 animate-pulse rounded-lg bg-muted"></div>
      }
    </section>
  `,
})
export class ResponsablesSolicitudes implements OnInit {
  private readonly http = inject(ApiService);

  readonly filas = signal<ResponsableBloque[] | null>(null);
  readonly tecnicos = signal<{ id: number; nombre: string }[]>([]);
  readonly usuarios = computed(() => this.tecnicos().map((t) => ({ ...t, correo: null })));
  readonly cambiado = signal(false);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});

  async ngOnInit(): Promise<void> {
    try {
      this.aplicar(await this.http.get<Configuracion>(`${API_SOLICITUDES}/responsables`));
    } catch (error) {
      this.filas.set([]);
      avisos.error(error);
    }
  }

  /** Sin responsable no queda suplente: el suplente lo reemplaza */
  cambiar(bloque: string, campo: 'responsableId' | 'suplenteId', id: number | null): void {
    this.filas.update((lista) =>
      (lista ?? []).map((r) =>
        r.bloque !== bloque
          ? r
          : campo === 'responsableId' && id === null
            ? { ...r, responsableId: null, suplenteId: null }
            : { ...r, [campo]: id },
      ),
    );
    this.cambiado.set(true);
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      const cuerpo = (this.filas() ?? []).map(({ bloque, responsableId, suplenteId }) => ({
        bloque,
        responsableId,
        suplenteId,
      }));
      this.aplicar(await this.http.put<Configuracion>(`${API_SOLICITUDES}/responsables`, cuerpo));
      avisos.exito('Responsables guardados.');
    } catch (error) {
      const e = ErrorApi.desde(error);
      if (Object.keys(e.errores).length > 0) {
        this.errores.set(e.errores);
      } else {
        avisos.error(error);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  private aplicar(configuracion: Configuracion): void {
    this.filas.set(configuracion.responsables);
    this.tecnicos.set(configuracion.tecnicos);
    this.cambiado.set(false);
  }
}
