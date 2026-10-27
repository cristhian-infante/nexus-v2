import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBriefcase,
  lucideBuilding,
  lucideCalendarDays,
  lucideClock,
  lucideHouse,
  lucideIdCard,
  lucideMail,
  lucideMapPin,
  lucideNetwork,
  lucideShieldCheck,
  lucideUserRound,
  lucideUserRoundCheck,
} from '@ng-icons/lucide';
import { iniciales } from '../../compartido/iniciales';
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
  /** De RR.HH. */
  gerente: string | null;
  fechaIngreso: string | null;
  direccion: string | null;
}

/** Un dato de la ficha: título, valor y su ícono */
interface Dato {
  titulo: string;
  valor: string;
  icono: string;
}

/**
 * Mi perfil: solo la información personal y la de la empresa. En la v2 se entra con Microsoft, así
 * que todo viene de Entra y RR.HH. y se muestra en solo lectura.
 */
@Component({
  selector: 'nx-perfil',
  imports: [NgIcon],
  providers: [
    provideIcons({
      lucideBriefcase,
      lucideBuilding,
      lucideCalendarDays,
      lucideClock,
      lucideHouse,
      lucideIdCard,
      lucideMail,
      lucideMapPin,
      lucideNetwork,
      lucideShieldCheck,
      lucideUserRound,
      lucideUserRoundCheck,
    }),
  ],
  template: `
    <div class="flex flex-col gap-5">
      <!-- Cabecera de la persona -->
      <section class="overflow-hidden rounded-2xl border bg-card shadow-xs">
        <div class="relative h-24 bg-sidebar">
          <svg class="absolute inset-0 h-full w-full" viewBox="0 0 800 96" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 58 C 160 28 300 86 460 52 S 700 28 800 48 V 96 H 0 Z" fill="var(--sidebar-primary)" opacity="0.18" />
            <path d="M0 74 C 180 52 320 96 500 72 S 720 58 800 70 V 96 H 0 Z" fill="var(--sidebar-primary)" opacity="0.3" />
          </svg>
        </div>
        <div class="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:gap-5 md:px-6">
          <span class="relative -mt-10 grid size-20 shrink-0 place-items-center rounded-2xl border-4 border-card bg-primary text-2xl font-bold text-primary-foreground shadow-sm">
            {{ iniciales(nombre()) }}
          </span>
          <div class="min-w-0 flex-1">
            <h1 class="text-xl leading-tight font-bold tracking-tight text-balance md:text-2xl">{{ nombre() }}</h1>
            <p class="text-sm text-muted-foreground">{{ perfil()?.cargo ?? 'Sin cargo registrado' }}{{ perfil()?.empresa ? ' · ' + perfil()?.empresa : '' }}</p>
          </div>
          <div class="flex flex-col gap-1.5 sm:items-end">
            <div class="flex flex-wrap gap-1.5 sm:justify-end">
              @for (rol of sesion.usuario()?.roles ?? []; track rol) {
                <span class="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  <ng-icon name="lucideShieldCheck" size="12" />{{ rol }}
                </span>
              } @empty {
                <span class="rounded-md bg-muted px-2 py-0.5 text-xs font-medium">Sin rol</span>
              }
            </div>
          </div>
        </div>
      </section>

      <div class="grid gap-5 md:grid-cols-2">
        @for (bloque of bloques(); track bloque.titulo) {
          <section class="rounded-xl border bg-card shadow-xs">
            <h2 class="border-b px-5 py-3 font-semibold">{{ bloque.titulo }}</h2>
            <dl class="divide-y">
              @for (dato of bloque.datos; track dato.titulo) {
                <div class="flex items-center gap-3 px-5 py-3 text-sm">
                  <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><ng-icon [name]="dato.icono" size="16" /></span>
                  <div class="min-w-0 flex-1">
                    <dt class="text-xs text-muted-foreground">{{ dato.titulo }}</dt>
                    <dd class="font-medium">{{ perfil() ? dato.valor : '…' }}</dd>
                  </div>
                </div>
              }
            </dl>
          </section>
        }
      </div>

      <p class="text-xs text-muted-foreground">Estos datos vienen de Microsoft y de RR.HH. Si alguno está mal, avisa a TI para corregirlo en el origen.</p>
    </div>
  `,
})
export class PerfilUsuario implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  protected readonly iniciales = iniciales;
  private readonly fecha = new DatePipe('es-PE');
  readonly perfil = signal<Perfil | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.perfil.set(await this.http.get<Perfil>('/api/yo/perfil'));
    } catch (error) {
      avisos.error(error);
    }
  }

  nombre(): string {
    return this.perfil()?.nombre ?? this.sesion.usuario()?.nombre ?? '';
  }

  bloques(): { titulo: string; datos: Dato[] }[] {
    const p = this.perfil();

    return [
      {
        titulo: 'Información personal',
        datos: [
          { titulo: 'Nombre', valor: this.nombre() || '—', icono: 'lucideUserRound' },
          { titulo: 'Documento', valor: `${p?.tipoDocumento ?? 'DNI'} ${p?.numeroDocumento ?? '—'}`, icono: 'lucideIdCard' },
          { titulo: 'Correo', valor: p?.correo ?? this.sesion.usuario()?.correo ?? '—', icono: 'lucideMail' },
          { titulo: 'Dirección', valor: p?.direccion ?? '—', icono: 'lucideHouse' },
          { titulo: 'Último ingreso', valor: p?.ultimoIngreso ? (this.fecha.transform(p.ultimoIngreso, "d MMM yyyy, HH:mm") ?? '—') : '—', icono: 'lucideClock' },
        ],
      },
      {
        titulo: 'Información de la empresa',
        datos: [
          { titulo: 'Empresa', valor: p?.empresa ?? '—', icono: 'lucideBuilding' },
          { titulo: 'Cargo', valor: p?.cargo ?? '—', icono: 'lucideBriefcase' },
          { titulo: 'Sede', valor: p?.sede ?? '—', icono: 'lucideMapPin' },
          { titulo: 'Área', valor: p?.areaAd ?? '—', icono: 'lucideNetwork' },
          { titulo: 'Jefe inmediato', valor: p?.jefeAd ?? '—', icono: 'lucideUserRound' },
          { titulo: 'Gerente', valor: p?.gerente ?? '—', icono: 'lucideUserRoundCheck' },
          { titulo: 'Fecha de ingreso', valor: p?.fechaIngreso ? (this.fecha.transform(p.fechaIngreso + 'T00:00:00', 'd MMM yyyy') ?? '—') : '—', icono: 'lucideCalendarDays' },
        ],
      },
    ];
  }
}
