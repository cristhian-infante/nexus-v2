import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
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
  imports: [DatePipe, HlmButtonImports],
  template: `
    <div class="flex max-w-3xl flex-col gap-4">
      <h1 class="text-2xl font-bold tracking-tight">Mi perfil</h1>
      @if (perfil(); as p) {
        <section class="rounded-xl border bg-card p-5 shadow-xs">
          <p class="text-lg font-semibold">{{ p.nombre }}</p>
          <p class="text-sm text-muted-foreground">{{ p.correo ?? 'Sin correo' }} · Cuenta activa</p>
          @if (p.ultimoIngreso) {
            <p class="text-xs text-muted-foreground">Último ingreso con Microsoft: {{ p.ultimoIngreso | date: 'dd/MM/yyyy HH:mm' }}</p>
          }
          <p class="mt-2 text-sm">Roles: {{ sesion.usuario()?.roles?.join(', ') || 'sin rol' }}</p>
        </section>
        <section class="rounded-xl border bg-card p-5 shadow-xs">
          <h2 class="mb-3 font-semibold">Ficha corporativa</h2>
          <dl class="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt class="text-muted-foreground">Documento</dt><dd>{{ p.tipoDocumento ?? 'DNI' }} {{ p.numeroDocumento ?? '—' }}</dd></div>
            <div><dt class="text-muted-foreground">Cargo</dt><dd>{{ p.cargo ?? '—' }}</dd></div>
            <div><dt class="text-muted-foreground">Empresa</dt><dd>{{ p.empresa ?? '—' }}</dd></div>
            <div><dt class="text-muted-foreground">Sede</dt><dd>{{ p.sede ?? '—' }}</dd></div>
            <div><dt class="text-muted-foreground">Área (Microsoft)</dt><dd>{{ p.areaAd ?? '—' }}</dd></div>
            <div><dt class="text-muted-foreground">Jefe inmediato (Microsoft)</dt><dd>{{ p.jefeAd ?? '—' }}</dd></div>
          </dl>
          <p class="mt-3 text-xs text-muted-foreground">Estos datos se actualizan desde Microsoft y RR.HH.; si hay un error, avisa a TI.</p>
        </section>
      }
      <section class="rounded-xl border bg-card p-5 shadow-xs">
        <h2 class="mb-3 font-semibold">Apariencia</h2>
        <div class="flex flex-wrap gap-2">
          @for (o of opciones; track o.valor) {
            <button hlmBtn size="sm" [variant]="apariencia() === o.valor ? 'default' : 'outline'" (click)="elegir(o.valor)">{{ o.nombre }}</button>
          }
        </div>
      </section>
    </div>
  `,
})
export class PerfilUsuario implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  protected readonly opciones: { valor: Apariencia; nombre: string }[] = [
    { valor: 'light', nombre: 'Claro' },
    { valor: 'dark', nombre: 'Oscuro' },
    { valor: 'system', nombre: 'Según el sistema' },
  ];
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
