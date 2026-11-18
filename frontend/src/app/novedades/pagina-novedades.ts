import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowRight, lucideBookOpen, lucideChevronDown } from '@ng-icons/lucide';
import { SesionService } from '../nucleo/sesion.service';
import { ICONOS_NOVEDADES, PuntoNovedad, VERSIONES } from './novedades.datos';
import { NovedadesService, versionParaElUsuario } from './novedades';
import { MarcaPipe, nombreApp } from '../nucleo/marca';

interface SeccionDeVersion {
  titulo: string;
  icono: string;
  clase: string;
  puntos: PuntoNovedad[];
}

/**
 * Novedades: lo que trajo cada versión (Nuevo, Mejorado, Corregido, Se movió), solo lo que el usuario puede usar. La más
 * reciente sale abierta y las anteriores plegadas, para que la página no crezca con cada versión.
 */
@Component({
  selector: 'nx-pagina-novedades',
  imports: [MarcaPipe, RouterLink, DatePipe, NgIcon, NgTemplateOutlet],
  providers: [
    provideIcons({ ...ICONOS_NOVEDADES, lucideArrowRight, lucideBookOpen, lucideChevronDown }),
  ],
  template: `
    <div class="flex max-w-5xl flex-col gap-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Novedades</h1>
          <p class="text-sm text-muted-foreground">
            Estás usando
            <strong class="font-semibold text-foreground"
              >{{ app }} v{{ novedades.versionCompleta() }}</strong
            >.
          </p>
        </div>
        <a
          routerLink="/ayuda"
          class="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ng-icon name="lucideBookOpen" size="16" /> Cómo funciona {{ app }}
        </a>
      </div>

      <!-- La versión más reciente, abierta -->
      @if (versiones()[0]; as v) {
        <article class="rounded-xl border bg-card p-4 shadow-xs sm:p-6">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-lg font-semibold">v{{ v.version }} · {{ v.titulo | marca }}</h2>
            <span class="text-sm text-muted-foreground">{{
              v.fecha + 'T00:00:00' | date: "d 'de' MMMM 'de' yyyy"
            }}</span>
          </div>
          @if (v.resumen) {
            <p class="mt-1 text-sm text-muted-foreground">{{ v.resumen | marca }}</p>
          }
          <ng-container *ngTemplateOutlet="secciones; context: { $implicit: v.secciones }" />
        </article>
      }

      <!-- Las anteriores, plegadas: se abren al pulsarlas -->
      @if (versiones().length > 1) {
        <section>
          <h2 class="mb-2 text-sm font-semibold text-muted-foreground">Versiones anteriores</h2>
          <div class="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
            @for (v of versiones().slice(1); track v.version) {
              <details class="group">
                <summary
                  class="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-muted/40 [&::-webkit-details-marker]:hidden"
                >
                  <span class="w-10 shrink-0 font-mono text-sm font-semibold"
                    >v{{ v.version }}</span
                  >
                  <span class="min-w-0 flex-1 truncate text-sm font-medium">{{
                    v.titulo | marca
                  }}</span>
                  <span class="hidden shrink-0 text-xs text-muted-foreground sm:inline">{{
                    v.fecha + 'T00:00:00' | date: 'd MMM yyyy'
                  }}</span>
                  <span class="shrink-0 text-xs text-muted-foreground tabular-nums"
                    >{{ v.cambios }} {{ v.cambios === 1 ? 'cambio' : 'cambios' }}</span
                  >
                  <ng-icon
                    name="lucideChevronDown"
                    size="16"
                    class="shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  />
                </summary>
                <div class="border-t bg-muted/20 px-4 pb-4">
                  @if (v.resumen) {
                    <p class="pt-3 text-sm text-muted-foreground">{{ v.resumen | marca }}</p>
                  }
                  <ng-container
                    *ngTemplateOutlet="secciones; context: { $implicit: v.secciones }"
                  />
                </div>
              </details>
            }
          </div>
        </section>
      }
    </div>

    <ng-template #secciones let-secciones>
      <div class="mt-4 grid items-start gap-x-8 gap-y-5 lg:grid-cols-2">
        @for (seccion of secciones; track seccion.titulo) {
          <section>
            <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold">
              <span class="grid size-6 place-items-center rounded-md" [class]="seccion.clase"
                ><ng-icon [name]="seccion.icono" size="14"
              /></span>
              {{ seccion.titulo }}
            </h3>
            <ul class="flex flex-col gap-2">
              @for (punto of seccion.puntos; track punto.texto) {
                <li class="flex gap-2.5 text-sm">
                  <ng-icon
                    [name]="punto.icono ?? seccion.icono"
                    size="16"
                    class="mt-0.5 shrink-0 text-muted-foreground"
                  />
                  <span class="min-w-0 flex-1">
                    {{ punto.texto | marca }}
                    @if (punto.enlace) {
                      <a
                        [routerLink]="punto.enlace"
                        class="ml-1 inline-flex items-center gap-0.5 font-medium whitespace-nowrap text-primary hover:underline"
                      >
                        Ir <ng-icon name="lucideArrowRight" size="13" />
                      </a>
                    }
                  </span>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    </ng-template>
  `,
})
export class PaginaNovedades implements OnInit {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  protected readonly novedades = inject(NovedadesService);
  private readonly sesion = inject(SesionService);

  /** Abrir las novedades las da por vistas: se apaga el punto junto a la versión del menú */
  async ngOnInit(): Promise<void> {
    if (!this.novedades.estado()) {
      await this.novedades.cargar();
    }
    if (this.novedades.hayNovedadSinVer()) {
      await this.novedades.marcarVista();
    }
  }

  /** Cada versión con sus secciones, solo con lo que el usuario puede usar (las secciones vacías no salen) */
  protected readonly versiones = computed(() => {
    this.sesion.usuario();
    const puede = (permiso?: string | null): boolean => this.sesion.puede(permiso);

    return VERSIONES.map((version) => {
      const visible = versionParaElUsuario(version, puede);
      const secciones: SeccionDeVersion[] = [
        {
          titulo: 'Nuevo',
          icono: 'lucideSparkles',
          clase: 'bg-primary/10 text-primary',
          puntos: visible.nuevo ?? [],
        },
        {
          titulo: 'Mejorado',
          icono: 'lucideBadgeCheck',
          clase: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
          puntos: visible.mejorado ?? [],
        },
        {
          titulo: 'Corregido',
          icono: 'lucideBug',
          clase: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
          puntos: visible.corregido ?? [],
        },
        {
          titulo: 'Se movió',
          icono: 'lucideMoveRight',
          clase: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
          puntos: visible.movido ?? [],
        },
      ];

      const conPuntos = secciones.filter((seccion) => seccion.puntos.length > 0);

      return {
        ...version,
        secciones: conPuntos,
        cambios: conPuntos.reduce((total, seccion) => total + seccion.puntos.length, 0),
      };
    });
  });
}
