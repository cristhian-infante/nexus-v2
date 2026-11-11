import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowRight, lucideBookOpen } from '@ng-icons/lucide';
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

/** Novedades: lo que trajo cada versión de Nexus (Nuevo, Mejorado, Corregido, Se movió), solo lo que el usuario puede usar. */
@Component({
  selector: 'nx-pagina-novedades',
  imports: [MarcaPipe, RouterLink, DatePipe, NgIcon],
  providers: [provideIcons({ ...ICONOS_NOVEDADES, lucideArrowRight, lucideBookOpen })],
  template: `
    <div class="flex flex-col gap-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Novedades</h1>
          <p class="text-sm text-muted-foreground">
            Estás usando <strong class="font-semibold text-foreground">{{ app }} v{{ novedades.versionCorta() }}</strong>. Esto es lo que trajo cada versión.
          </p>
        </div>
        <a routerLink="/ayuda" class="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <ng-icon name="lucideBookOpen" size="16" /> Cómo funciona {{ app }}
        </a>
      </div>

      <ol class="relative flex flex-col gap-8 border-l border-border pl-6 md:pl-8">
        @for (v of versiones(); track v.version) {
          <li class="relative">
            <span
              class="absolute top-1 -left-[1.95rem] grid size-4 place-items-center rounded-full ring-4 ring-background md:-left-[2.45rem]"
              [class]="v.version === novedades.versionCorta() ? 'bg-primary' : 'bg-muted-foreground/40'"
              aria-hidden="true"
            ></span>
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-lg font-semibold">{{ app }} v{{ v.version }}</h2>
              @if (v.version === novedades.versionCorta()) {
                <span class="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Tu versión · {{ novedades.versionCompleta() }}</span>
              }
              <span class="text-sm text-muted-foreground">{{ v.fecha + 'T00:00:00' | date: "d 'de' MMMM 'de' yyyy" }}</span>
            </div>
            <p class="font-medium">{{ v.titulo | marca }}</p>
            @if (v.resumen) {
              <p class="text-sm text-muted-foreground">{{ v.resumen | marca }}</p>
            }

            <!-- Con pantalla ancha, las secciones (Nuevo, Mejorado…) van en dos columnas -->
            <div class="mt-4 grid items-start gap-4 xl:grid-cols-2">
              @for (seccion of v.secciones; track seccion.titulo) {
                <section class="rounded-xl border bg-card p-4 shadow-xs">
                  <h3 class="mb-3 flex items-center gap-2 text-sm font-semibold">
                    <span class="grid size-6 place-items-center rounded-md" [class]="seccion.clase"><ng-icon [name]="seccion.icono" size="14" /></span>
                    {{ seccion.titulo }}
                  </h3>
                  <ul class="flex flex-col gap-2.5">
                    @for (punto of seccion.puntos; track punto.texto) {
                      <li class="flex gap-2.5 text-sm">
                        <ng-icon [name]="punto.icono ?? seccion.icono" size="16" class="mt-0.5 shrink-0 text-muted-foreground" />
                        <span class="min-w-0 flex-1">
                          @if (punto.desde) {
                            <span
                              class="mr-1 inline-block rounded bg-muted px-1.5 py-px align-[1px] font-mono text-[10px] font-medium text-muted-foreground"
                              [title]="'Llegó en la versión ' + punto.desde"
                              >{{ punto.desde }}</span
                            >
                          }
                          {{ punto.texto | marca }}
                          @if (punto.enlace) {
                            <a [routerLink]="punto.enlace" class="ml-1 inline-flex items-center gap-0.5 font-medium whitespace-nowrap text-primary hover:underline">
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
          </li>
        }
      </ol>
    </div>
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
        { titulo: 'Nuevo', icono: 'lucideSparkles', clase: 'bg-primary/10 text-primary', puntos: visible.nuevo ?? [] },
        { titulo: 'Mejorado', icono: 'lucideBadgeCheck', clase: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', puntos: visible.mejorado ?? [] },
        { titulo: 'Corregido', icono: 'lucideBug', clase: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', puntos: visible.corregido ?? [] },
        { titulo: 'Se movió', icono: 'lucideMoveRight', clase: 'bg-sky-500/10 text-sky-600 dark:text-sky-400', puntos: visible.movido ?? [] },
      ];

      return { ...version, secciones: secciones.filter((seccion) => seccion.puntos.length > 0) };
    });
  });
}
