import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMonitor, lucideMoon, lucideSun } from '@ng-icons/lucide';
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

/**
 * Perfil (Settings de v1). En la v2 se entra solo con Microsoft: el nombre y el correo vienen de Entra
 * y la ficha de RR.HH., así que se muestran en solo lectura; no hay contraseña ni 2FA propios.
 */
@Component({
  selector: 'nx-perfil',
  imports: [DatePipe, NgIcon],
  providers: [provideIcons({ lucideMonitor, lucideMoon, lucideSun })],
  template: `
    <div class="mx-auto flex max-w-4xl flex-col gap-6">
      <!-- Cabecera con el avatar -->
      <section class="overflow-hidden rounded-2xl border bg-card shadow-xs">
        <div class="h-24 bg-sidebar">
          <svg class="h-full w-full opacity-40" viewBox="0 0 800 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 60 C 160 30 300 90 460 55 S 700 30 800 50 V 100 H 0 Z" fill="var(--sidebar-primary)" opacity="0.35" />
            <path d="M0 80 C 180 55 320 100 500 75 S 720 60 800 72 V 100 H 0 Z" fill="var(--sidebar-primary)" opacity="0.5" />
          </svg>
        </div>
        <div class="px-5 pb-5 md:px-6">
          <span class="-mt-10 grid size-20 place-items-center rounded-full border-4 border-card bg-primary text-2xl font-bold text-primary-foreground shadow-sm">
            {{ iniciales(perfil()?.nombre ?? sesion.usuario()?.nombre) }}
          </span>
          <h1 class="mt-3 text-2xl font-bold tracking-tight">{{ perfil()?.nombre ?? sesion.usuario()?.nombre }}</h1>
          <p class="text-sm text-muted-foreground">{{ perfil()?.correo ?? sesion.usuario()?.correo ?? 'Sin correo' }}</p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            @for (rol of sesion.usuario()?.roles ?? []; track rol) {
              <span class="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">{{ rol }}</span>
            } @empty {
              <span class="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">Sin rol</span>
            }
            @if (perfil()?.ultimoIngreso; as ingreso) {
              <span class="text-xs text-muted-foreground">· Último ingreso con Microsoft: {{ ingreso | date: 'd MMM yyyy, HH:mm' }}</span>
            }
          </div>
        </div>
      </section>

      @if (perfil(); as p) {
        <section class="rounded-xl border bg-card p-5 shadow-xs">
          <h2 class="mb-4 font-semibold">Ficha corporativa</h2>
          <dl class="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div><dt class="text-xs text-muted-foreground">Documento</dt><dd class="mt-0.5 font-medium">{{ p.tipoDocumento ?? 'DNI' }} {{ p.numeroDocumento ?? '—' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Cargo</dt><dd class="mt-0.5 font-medium">{{ p.cargo ?? '—' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Empresa</dt><dd class="mt-0.5 font-medium">{{ p.empresa ?? '—' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Sede</dt><dd class="mt-0.5 font-medium">{{ p.sede ?? '—' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Área (Microsoft)</dt><dd class="mt-0.5 font-medium">{{ p.areaAd ?? '—' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Jefe inmediato (Microsoft)</dt><dd class="mt-0.5 font-medium">{{ p.jefeAd ?? '—' }}</dd></div>
          </dl>
          <p class="mt-4 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">Estos datos se actualizan desde Microsoft y RR.HH.; si hay un error, avisa a TI.</p>
        </section>
      }

      <section class="rounded-xl border bg-card p-5 shadow-xs">
        <h2 class="font-semibold">Apariencia</h2>
        <p class="mb-4 text-sm text-muted-foreground">Se recuerda en este navegador.</p>
        <div class="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Apariencia">
          @for (o of opciones; track o.valor) {
            <button
              type="button"
              role="radio"
              class="flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium transition hover:bg-muted/50"
              [class]="apariencia() === o.valor ? 'border-primary bg-primary/5 ring-2 ring-primary/15' : ''"
              [attr.aria-checked]="apariencia() === o.valor"
              (click)="elegir(o.valor)"
            >
              <ng-icon [name]="o.icono" size="22" [class]="apariencia() === o.valor ? 'text-primary' : 'text-muted-foreground'" />
              {{ o.nombre }}
            </button>
          }
        </div>
      </section>
    </div>
  `,
})
export class PerfilUsuario implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  protected readonly opciones: { valor: Apariencia; nombre: string; icono: string }[] = [
    { valor: 'light', nombre: 'Claro', icono: 'lucideSun' },
    { valor: 'dark', nombre: 'Oscuro', icono: 'lucideMoon' },
    { valor: 'system', nombre: 'Según el sistema', icono: 'lucideMonitor' },
  ];
  protected readonly iniciales = iniciales;
  readonly perfil = signal<Perfil | null>(null);
  readonly apariencia = signal<Apariencia>(aparienciaGuardada());

  async ngOnInit(): Promise<void> {
    try {
      this.perfil.set(await this.http.get<Perfil>('/api/yo/perfil'));
    } catch (error) {
      avisos.error(error);
    }
  }

  elegir(apariencia: Apariencia): void {
    this.apariencia.set(apariencia);
    guardarApariencia(apariencia);
  }
}
