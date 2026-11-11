import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowRight, lucideChevronLeft, lucideChevronRight, lucideSparkles } from '@ng-icons/lucide';
import { SesionService } from '../nucleo/sesion.service';
import { ICONOS_AYUDA } from './ayuda.datos';
import { seccionesParaElUsuario } from './ayuda';
import { BotonRecorrido } from './recorridos';
import { MarcaPipe, nombreApp } from '../nucleo/marca';

/**
 * Guía "Cómo funciona": portada con las secciones que el usuario puede usar y, en /ayuda/{seccion},
 * los pasos de cada tarea. El botón "?" de la barra de arriba abre la sección de la pantalla actual.
 */
@Component({
  selector: 'nx-pagina-ayuda',
  imports: [MarcaPipe, RouterLink, NgIcon, BotonRecorrido],
  providers: [provideIcons({ ...ICONOS_AYUDA, lucideArrowRight, lucideChevronLeft, lucideChevronRight, lucideSparkles })],
  template: `
    <div class="flex flex-col gap-6">
      @if (seleccionada(); as s) {
        <div class="flex flex-col gap-3">
          <a routerLink="/ayuda" class="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ng-icon name="lucideChevronLeft" size="16" /> Cómo funciona
          </a>
          <div class="flex items-center gap-3">
            <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ng-icon [name]="s.icono" size="22" /></span>
            <div>
              <h1 class="text-2xl font-bold tracking-tight">{{ s.titulo | marca }}</h1>
              <p class="text-sm text-muted-foreground">{{ s.descripcion | marca }}</p>
            </div>
          </div>
        </div>

        <div class="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <!-- Índice de temas: a la izquierda en escritorio, arriba en el celular -->
          <nav aria-label="Temas de la guía" class="lg:sticky lg:top-20 lg:self-start">
            <ul class="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
              @for (tema of secciones(); track tema.id) {
                <li class="shrink-0">
                  <a
                    [routerLink]="['/ayuda', tema.id]"
                    class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition hover:bg-accent"
                    [class]="tema.id === s.id ? 'bg-accent font-semibold text-foreground' : 'text-muted-foreground'"
                    [attr.aria-current]="tema.id === s.id ? 'page' : null"
                  >
                    <ng-icon [name]="tema.icono" size="16" /> {{ tema.titulo | marca }}
                  </a>
                </li>
              }
            </ul>
          </nav>

          <div class="grid content-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
            @for (tarea of s.tareas; track tarea.titulo) {
              <section class="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs md:p-5">
                <h2 class="font-semibold">{{ tarea.titulo | marca }}</h2>
                <ol class="flex flex-col gap-2.5">
                  @for (paso of tarea.pasos; track $index) {
                    <li class="flex gap-2.5 text-sm">
                      <span class="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[0.7rem] font-semibold text-muted-foreground">{{ $index + 1 }}</span>
                      <span class="leading-snug">{{ paso | marca }}</span>
                    </li>
                  }
                </ol>
                @if (tarea.recorrido) {
                  <nx-boton-recorrido class="mt-auto pt-1" [recorrido]="tarea.recorrido" />
                }
                @if (tarea.enlace) {
                  <a [routerLink]="tarea.enlace" class="mt-auto inline-flex w-fit items-center gap-1 pt-1 text-sm font-medium text-primary hover:underline">
                    Ir a la pantalla <ng-icon name="lucideArrowRight" size="14" />
                  </a>
                }
              </section>
            }
          </div>
        </div>
      } @else {
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 class="text-2xl font-bold tracking-tight">Cómo funciona</h1>
            <p class="text-sm text-muted-foreground">Pasos cortos para lo que puedes hacer en {{ app }}. Elige un tema.</p>
          </div>
          <a routerLink="/novedades" class="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <ng-icon name="lucideSparkles" size="16" /> Novedades
          </a>
        </div>

        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          @for (s of secciones(); track s.id) {
            <a [routerLink]="['/ayuda', s.id]" class="group flex gap-3 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40 hover:shadow-sm">
              <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><ng-icon [name]="s.icono" size="20" /></span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-1 font-semibold">
                  {{ s.titulo | marca }}
                  <ng-icon name="lucideChevronRight" size="15" class="ml-auto text-muted-foreground transition group-hover:translate-x-0.5" />
                </span>
                <span class="block text-sm text-muted-foreground">{{ s.descripcion | marca }}</span>
                <span class="mt-1 block text-xs text-muted-foreground">{{ s.tareas.length }} {{ s.tareas.length === 1 ? 'tema' : 'temas' }}</span>
              </span>
            </a>
          }
        </div>
      }
    </div>
  `,
})
export class PaginaAyuda {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly sesion = inject(SesionService);

  /** La sección de la dirección (/ayuda/{seccion}); sin ella, o si el usuario no la puede ver, la portada */
  readonly seccion = input<string>();

  protected readonly secciones = computed(() => {
    this.sesion.usuario();

    return seccionesParaElUsuario((permiso) => this.sesion.puede(permiso));
  });

  protected readonly seleccionada = computed(() => this.secciones().find((s) => s.id === this.seccion()) ?? null);

}
