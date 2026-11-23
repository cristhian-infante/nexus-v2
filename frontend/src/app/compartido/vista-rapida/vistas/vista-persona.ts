import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../../nucleo/api.service';
import { CONFIGURACION } from '../../../nucleo/configuracion';
import { FichaPersona, nombrePropio } from '../../ficha-persona';
import { iniciales } from '../../iniciales';
import { EstadoVista, mensajeDeVista } from '../estado-vista';
import { Ver } from '../ver.directive';

/** Lo que la persona tiene ahora (equipos y líneas) */
interface Pertenencias {
  equipos: {
    asignacionId: number;
    etiqueta: string;
    tipo: string | null;
    modelo: string | null;
    desde: string | null;
    acta: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | null;
  }[];
  lineas: {
    lineaId: number;
    numero: string;
    operador: string | null;
    plan: string | null;
    equipo: string | null;
  }[];
}

const ACTA: Record<string, { texto: string; clase: string }> = {
  APROBADO: { texto: 'Acta firmada', clase: 'text-emerald-600 dark:text-emerald-400' },
  PENDIENTE: { texto: 'Acta por firmar', clase: 'text-amber-600 dark:text-amber-400' },
  RECHAZADO: { texto: 'Acta rechazada', clase: 'text-destructive' },
};

/** Vista rápida de una persona: quién es, dónde trabaja y qué equipos y líneas tiene */
@Component({
  selector: 'nx-vista-persona',
  imports: [DatePipe, EstadoVista, Ver],
  template: `
    @if (ficha(); as p) {
      <div class="space-y-5">
        <div class="flex items-center gap-4 pr-6">
          <span
            class="relative grid size-16 shrink-0 place-items-center rounded-full bg-primary text-xl font-bold text-primary-foreground"
          >
            {{ iniciales(p.nombre) }}
            @if (foto(); as url) {
              <img
                [src]="url"
                alt=""
                class="absolute inset-0 size-full rounded-full object-cover"
                (error)="fotoFallida.set(true)"
              />
            }
          </span>
          <div class="min-w-0 flex-1">
            <p class="text-xs font-medium text-muted-foreground">Persona</p>
            <h2 class="text-lg font-semibold">{{ p.nombre ?? '—' }}</h2>
            <p class="text-sm text-muted-foreground">
              {{ unir(nombrePropio(p.cargo), nombrePropio(p.area)) || 'Sin cargo registrado' }}
            </p>
          </div>
        </div>

        <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt class="text-xs text-muted-foreground">Empresa</dt>
            <dd class="font-medium">{{ p.empresa ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Sede</dt>
            <dd class="font-medium">{{ p.sede ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ p.tipoDocumento ?? 'Documento' }}</dt>
            <dd class="font-mono font-medium">{{ p.numeroDocumento ?? '—' }}</dd>
          </div>
          <div class="col-span-2 sm:col-span-3">
            <dt class="text-xs text-muted-foreground">Correo</dt>
            <dd class="font-medium break-all">
              @if (p.correo) {
                <a class="text-primary hover:underline" [href]="'mailto:' + p.correo">{{
                  p.correo
                }}</a>
              } @else {
                —
              }
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Jefe</dt>
            <dd class="font-medium">{{ nombrePropio(p.jefe) ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Ingreso</dt>
            <dd class="font-medium">
              {{ p.fechaIngreso ? (p.fechaIngreso | date: 'dd/MM/yyyy') : '—' }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Usuario</dt>
            <dd class="font-medium">
              {{
                p.usuarioActivo === null ? 'Sin usuario' : p.usuarioActivo ? 'Activo' : 'Inactivo'
              }}
            </dd>
          </div>
        </dl>

        @if (pertenencias(); as t) {
          <div>
            <p class="mb-1.5 text-xs text-muted-foreground">Equipos ({{ t.equipos.length }})</p>
            @if (t.equipos.length > 0) {
              <ul class="divide-y rounded-md border">
                @for (e of t.equipos; track e.asignacionId) {
                  <li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span class="min-w-0 truncate">
                      <a
                        class="font-mono font-medium text-primary hover:underline"
                        nxVer="equipo"
                        [nxVerId]="e.etiqueta"
                        >{{ e.etiqueta }}</a
                      >
                      <span class="text-muted-foreground">
                        · {{ unir(e.tipo, e.modelo) || 'Sin tipo' }}</span
                      >
                    </span>
                    @if (e.acta && acta[e.acta]; as estado) {
                      <a
                        class="shrink-0 text-xs font-medium hover:underline"
                        [class]="estado.clase"
                        nxVer="asignacion"
                        [nxVerId]="e.asignacionId"
                        >{{ estado.texto }}</a
                      >
                    } @else {
                      <a
                        class="shrink-0 text-xs font-medium text-muted-foreground hover:underline"
                        nxVer="asignacion"
                        [nxVerId]="e.asignacionId"
                        >Sin acta</a
                      >
                    }
                  </li>
                }
              </ul>
            } @else {
              <p class="text-sm text-muted-foreground">No tiene equipos asignados.</p>
            }
          </div>

          @if (t.lineas.length > 0) {
            <div>
              <p class="mb-1.5 text-xs text-muted-foreground">Líneas ({{ t.lineas.length }})</p>
              <ul class="divide-y rounded-md border">
                @for (l of t.lineas; track l.lineaId) {
                  <li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <a
                      class="font-mono font-medium text-primary hover:underline"
                      nxVer="linea"
                      [nxVerId]="l.lineaId"
                      >{{ l.numero }}</a
                    >
                    <span class="truncate text-xs text-muted-foreground">{{
                      unir(l.operador, l.plan)
                    }}</span>
                  </li>
                }
              </ul>
            </div>
          }
        }
      </div>
    } @else {
      <nx-estado-vista [error]="error()" />
    }
  `,
})
export class VistaPersona implements OnInit {
  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly iniciales = iniciales;
  protected readonly nombrePropio = nombrePropio;
  protected readonly acta = ACTA;

  /** El id de la persona */
  readonly id = input.required<string>();

  protected readonly ficha = signal<FichaPersona | null>(null);
  /** null si no se pudo ver (sin permiso): la ficha se muestra igual */
  protected readonly pertenencias = signal<Pertenencias | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly fotoFallida = signal(false);
  protected readonly foto = computed(() =>
    this.fotoFallida() ? null : `${this.apiUrl}/api/personas/${this.id()}/foto`,
  );

  /** Une los datos que hay ("Asistente · TI PAITA"), sin dejar separadores sueltos */
  protected unir(...partes: (string | null | undefined)[]): string {
    return partes.filter((parte) => !!parte).join(' · ');
  }

  async ngOnInit(): Promise<void> {
    try {
      this.ficha.set(
        await this.http.get<FichaPersona>(
          `/api/organizacion/personas/${encodeURIComponent(this.id())}/ficha`,
        ),
      );
    } catch (error) {
      this.error.set(mensajeDeVista(error));
      return;
    }
    try {
      this.pertenencias.set(
        await this.http.get<Pertenencias>(
          `/api/organizacion/personas/${encodeURIComponent(this.id())}/pertenencias`,
        ),
      );
    } catch {
      // Sin permiso para ver lo que tiene: queda solo la ficha
    }
  }
}
