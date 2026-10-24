import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBriefcase,
  lucideBuilding,
  lucideChevronRight,
  lucideClipboardList,
  lucideClock,
  lucideHeadset,
  lucideIdCard,
  lucideInbox,
  lucideLaptop,
  lucideMail,
  lucideMapPin,
  lucideMonitor,
  lucideMoon,
  lucideNetwork,
  lucideSun,
  lucideUserRound,
} from '@ng-icons/lucide';
import { iniciales } from '../../compartido/iniciales';
import { Apariencia, aparienciaGuardada, guardarApariencia } from '../../nucleo/apariencia';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';

interface Perfil {
  nombre: string;
  correo: string | null;
  ultimoIngreso: string | null;
  areaAd: string | null;
  jefeAd: string | null;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  cargo: string | null;
  empresa: string | null;
  sede: string | null;
}

/** Lo que el perfil toma de /api/panel: mis equipos y mis conteos */
interface ResumenPropio {
  misEquipos: {
    asignacionId: number;
    etiqueta: string;
    tipo: string | null;
    fabricante: string | null;
    modelo: string | null;
    desde: string;
  }[];
  mios: {
    ticketsActivos: number;
    solicitudesEnCurso: number;
    solicitudesPorAprobar: number;
    ticketsEsperandoRespuesta: number;
  };
}

/**
 * Perfil: en la v2 se entra solo con Microsoft, así que los datos vienen de Entra y RR.HH. y se
 * muestran en solo lectura. Junto a ellos, lo propio del usuario (equipos, tickets, solicitudes) y la
 * apariencia.
 */
@Component({
  selector: 'nx-perfil',
  imports: [DatePipe, NgIcon, RouterLink],
  providers: [
    provideIcons({
      lucideBriefcase,
      lucideBuilding,
      lucideChevronRight,
      lucideClipboardList,
      lucideClock,
      lucideHeadset,
      lucideIdCard,
      lucideInbox,
      lucideLaptop,
      lucideMail,
      lucideMapPin,
      lucideMonitor,
      lucideMoon,
      lucideNetwork,
      lucideSun,
      lucideUserRound,
    }),
  ],
  template: `
    <div class="grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <!-- Tarjeta de la persona -->
      <aside class="overflow-hidden rounded-2xl border bg-card shadow-xs lg:sticky lg:top-20">
        <div class="relative h-20 bg-sidebar">
          <svg
            class="absolute inset-0 h-full w-full"
            viewBox="0 0 400 80"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 48 C 80 24 150 72 230 44 S 350 24 400 40 V 80 H 0 Z"
              fill="var(--sidebar-primary)"
              opacity="0.18"
            />
            <path
              d="M0 62 C 90 44 160 80 250 60 S 360 48 400 58 V 80 H 0 Z"
              fill="var(--sidebar-primary)"
              opacity="0.3"
            />
          </svg>
        </div>
        <div class="px-5 pb-5">
          <div class="md:grid md:grid-cols-2 md:gap-6 lg:block">
            <div>
              <span
                class="relative -mt-9 grid size-18 place-items-center rounded-2xl border-4 border-card bg-primary text-xl font-bold text-primary-foreground shadow-sm"
              >
                {{ iniciales(nombre()) }}
              </span>
              <h1 class="mt-3 text-lg leading-tight font-bold tracking-tight">{{ nombre() }}</h1>
              <p class="text-sm text-muted-foreground">
                {{ perfil()?.cargo ?? 'Sin cargo registrado' }}
              </p>
              <div class="mt-3 flex flex-wrap gap-1.5">
                @for (rol of sesion.usuario()?.roles ?? []; track rol) {
                  <span
                    class="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
                    >{{ rol }}</span
                  >
                } @empty {
                  <span class="rounded-md bg-muted px-2 py-0.5 text-xs font-medium">Sin rol</span>
                }
              </div>
            </div>

            <dl
              class="mt-4 space-y-2.5 border-t pt-4 text-sm md:mt-4 md:self-end md:border-t-0 md:pt-0 lg:border-t lg:pt-4"
            >
              <div class="flex items-center gap-2.5">
                <dt class="shrink-0 text-muted-foreground" title="Correo">
                  <ng-icon name="lucideMail" size="15" />
                </dt>
                <dd class="min-w-0 truncate">
                  {{ perfil()?.correo ?? sesion.usuario()?.correo ?? '—' }}
                </dd>
              </div>
              <div class="flex items-center gap-2.5">
                <dt class="shrink-0 text-muted-foreground" title="Documento">
                  <ng-icon name="lucideIdCard" size="15" />
                </dt>
                <dd class="min-w-0 truncate">
                  {{ perfil()?.tipoDocumento ?? 'DNI' }} {{ perfil()?.numeroDocumento ?? '—' }}
                </dd>
              </div>
              <div class="flex items-center gap-2.5">
                <dt class="shrink-0 text-muted-foreground" title="Sede">
                  <ng-icon name="lucideMapPin" size="15" />
                </dt>
                <dd class="min-w-0 truncate">{{ perfil()?.sede ?? '—' }}</dd>
              </div>
              <div class="flex items-center gap-2.5">
                <dt class="shrink-0 text-muted-foreground" title="Último ingreso">
                  <ng-icon name="lucideClock" size="15" />
                </dt>
                <dd class="min-w-0 truncate text-muted-foreground">
                  {{
                    perfil()?.ultimoIngreso
                      ? 'Último ingreso ' + (perfil()?.ultimoIngreso | date: 'd MMM, HH:mm')
                      : 'Sin ingresos registrados'
                  }}
                </dd>
              </div>
            </dl>
          </div>

          <!-- Apariencia -->
          <div class="mt-4 border-t pt-4">
            <p class="mb-2 text-xs font-medium text-muted-foreground">Apariencia</p>
            <div
              class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
              role="radiogroup"
              aria-label="Apariencia"
            >
              @for (o of opciones; track o.valor) {
                <button
                  type="button"
                  role="radio"
                  class="flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition"
                  [class]="
                    apariencia() === o.valor
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                  [attr.aria-checked]="apariencia() === o.valor"
                  [title]="o.titulo"
                  (click)="elegir(o.valor)"
                >
                  <ng-icon [name]="o.icono" size="14" />
                  {{ o.nombre }}
                </button>
              }
            </div>
          </div>
        </div>
      </aside>

      <div class="flex min-w-0 flex-col gap-5">
        <!-- Lo mío en números -->
        <div class="grid grid-cols-2 gap-3 xl:grid-cols-4">
          @for (dato of indicadores(); track dato.titulo) {
            <a
              class="group flex items-center gap-3 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/30 hover:shadow-sm"
              [routerLink]="dato.ruta"
              [queryParams]="dato.parametros"
            >
              <span
                class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"
                ><ng-icon [name]="dato.icono" size="19"
              /></span>
              <span class="min-w-0">
                <span class="block text-2xl leading-none font-bold tabular-nums">{{
                  resumen() ? dato.valor : '—'
                }}</span>
                <span class="mt-1 block truncate text-xs text-muted-foreground">{{
                  dato.titulo
                }}</span>
              </span>
            </a>
          }
        </div>

        <!-- Información laboral -->
        <section class="rounded-xl border bg-card shadow-xs">
          <div class="flex items-center justify-between gap-2 border-b px-5 py-3">
            <h2 class="font-semibold">Información laboral</h2>
            <span class="text-xs text-muted-foreground">Desde Microsoft y RR.HH.</span>
          </div>
          <dl class="grid text-sm sm:grid-cols-2 xl:grid-cols-3">
            @for (dato of laborales(); track dato.titulo) {
              <div
                class="flex items-start gap-3 border-b px-5 py-3.5 sm:[&:nth-child(odd)]:border-r xl:border-r xl:[&:nth-child(3n)]:border-r-0"
              >
                <span class="mt-0.5 shrink-0 text-muted-foreground"
                  ><ng-icon [name]="dato.icono" size="16"
                /></span>
                <div class="min-w-0">
                  <dt class="text-xs text-muted-foreground">{{ dato.titulo }}</dt>
                  <dd class="mt-0.5 truncate font-medium" [title]="dato.valor">{{ dato.valor }}</dd>
                </div>
              </div>
            }
          </dl>
          <p class="px-5 py-2.5 text-xs text-muted-foreground">
            Si algún dato está mal, avisa a TI para corregirlo en el origen.
          </p>
        </section>

        <!-- Mis equipos -->
        <section class="rounded-xl border bg-card shadow-xs">
          <div class="flex items-center justify-between gap-2 border-b px-5 py-3">
            <h2 class="font-semibold">Mis equipos</h2>
            <span class="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums">{{
              resumen()?.misEquipos?.length ?? 0
            }}</span>
          </div>
          @if (resumen(); as r) {
            <ul class="divide-y">
              @for (e of r.misEquipos; track e.asignacionId) {
                <li>
                  <a
                    class="group flex items-center gap-3 px-5 py-3 transition hover:bg-muted/40"
                    [routerLink]="['/dashboard/equipos', e.etiqueta]"
                  >
                    <span
                      class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground group-hover:text-primary"
                      ><ng-icon name="lucideLaptop" size="17"
                    /></span>
                    <span class="min-w-0 flex-1">
                      <span class="block font-mono text-sm font-semibold">{{ e.etiqueta }}</span>
                      <span class="block truncate text-xs text-muted-foreground"
                        >{{ e.fabricante }} {{ e.modelo }}{{ e.tipo ? ' · ' + e.tipo : '' }}</span
                      >
                    </span>
                    <span class="hidden shrink-0 text-xs text-muted-foreground sm:block"
                      >Desde {{ e.desde | date: 'dd/MM/yyyy' }}</span
                    >
                    <ng-icon
                      name="lucideChevronRight"
                      size="16"
                      class="shrink-0 text-muted-foreground/50 group-hover:text-foreground"
                    />
                  </a>
                </li>
              } @empty {
                <li class="flex items-center gap-3 px-5 py-4 text-sm text-muted-foreground">
                  <ng-icon name="lucideInbox" size="18" />
                  No tienes equipos asignados.
                </li>
              }
            </ul>
          } @else {
            <div class="space-y-2 p-5">
              <div class="h-10 animate-pulse rounded-lg bg-muted"></div>
              <div class="h-10 animate-pulse rounded-lg bg-muted"></div>
            </div>
          }
        </section>
      </div>
    </div>
  `,
})
export class PerfilUsuario implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  protected readonly opciones: {
    valor: Apariencia;
    nombre: string;
    titulo: string;
    icono: string;
  }[] = [
    { valor: 'light', nombre: 'Claro', titulo: 'Tema claro', icono: 'lucideSun' },
    { valor: 'dark', nombre: 'Oscuro', titulo: 'Tema oscuro', icono: 'lucideMoon' },
    { valor: 'system', nombre: 'Auto', titulo: 'Según el sistema', icono: 'lucideMonitor' },
  ];
  protected readonly iniciales = iniciales;
  readonly perfil = signal<Perfil | null>(null);
  readonly resumen = signal<ResumenPropio | null>(null);
  readonly apariencia = signal<Apariencia>(aparienciaGuardada());

  async ngOnInit(): Promise<void> {
    const [perfil, resumen] = await Promise.allSettled([
      this.http.get<Perfil>('/api/yo/perfil'),
      this.http.get<ResumenPropio>('/api/panel'),
    ]);
    if (perfil.status === 'fulfilled') {
      this.perfil.set(perfil.value);
    } else {
      avisos.error(perfil.reason);
    }
    // Sin el resumen el perfil se muestra igual: solo quedan los conteos en "—"
    this.resumen.set(
      resumen.status === 'fulfilled'
        ? resumen.value
        : {
            misEquipos: [],
            mios: {
              ticketsActivos: 0,
              solicitudesEnCurso: 0,
              solicitudesPorAprobar: 0,
              ticketsEsperandoRespuesta: 0,
            },
          },
    );
  }

  nombre(): string {
    return this.perfil()?.nombre ?? this.sesion.usuario()?.nombre ?? '';
  }

  indicadores(): {
    titulo: string;
    valor: number;
    icono: string;
    ruta: string;
    parametros?: Record<string, string>;
  }[] {
    const r = this.resumen();

    return [
      {
        titulo: 'Equipos asignados',
        valor: r?.misEquipos.length ?? 0,
        icono: 'lucideLaptop',
        ruta: '/',
      },
      {
        titulo: 'Tickets activos',
        valor: r?.mios.ticketsActivos ?? 0,
        icono: 'lucideHeadset',
        ruta: '/soporte/tickets',
      },
      {
        titulo: 'Solicitudes en curso',
        valor: r?.mios.solicitudesEnCurso ?? 0,
        icono: 'lucideClipboardList',
        ruta: '/soporte/solicitudes',
      },
      {
        titulo: 'Por aprobar',
        valor: r?.mios.solicitudesPorAprobar ?? 0,
        icono: 'lucideInbox',
        ruta: '/soporte/solicitudes',
        parametros: { vista: 'por_aprobar' },
      },
    ];
  }

  laborales(): { titulo: string; valor: string; icono: string }[] {
    const p = this.perfil();

    return [
      { titulo: 'Empresa', valor: p?.empresa ?? '—', icono: 'lucideBuilding' },
      { titulo: 'Cargo', valor: p?.cargo ?? '—', icono: 'lucideBriefcase' },
      { titulo: 'Sede', valor: p?.sede ?? '—', icono: 'lucideMapPin' },
      { titulo: 'Área', valor: p?.areaAd ?? '—', icono: 'lucideNetwork' },
      { titulo: 'Jefe inmediato', valor: p?.jefeAd ?? '—', icono: 'lucideUserRound' },
      {
        titulo: 'Documento',
        valor: `${p?.tipoDocumento ?? 'DNI'} ${p?.numeroDocumento ?? '—'}`,
        icono: 'lucideIdCard',
      },
    ];
  }

  elegir(apariencia: Apariencia): void {
    this.apariencia.set(apariencia);
    guardarApariencia(apariencia);
  }
}
