import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBell,
  lucideBriefcase,
  lucideBuilding,
  lucideCalendarDays,
  lucideClock,
  lucideHouse,
  lucideIdCard,
  lucideMail,
  lucideMapPin,
  lucideMessageSquare,
  lucideNetwork,
  lucideShieldCheck,
  lucideUserRound,
  lucideUserRoundCheck,
} from '@ng-icons/lucide';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { iniciales } from '../../compartido/iniciales';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { NotificacionesPush } from '../../nucleo/notificaciones-push';
import { SesionService } from '../../nucleo/sesion.service';
import { MarcaPipe, conMarca, nombreApp } from '../../nucleo/marca';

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
  /** Sus avisos le llegan también por correo y/o por el chat de Teams (la campana, siempre) */
  avisarCorreo: boolean;
  avisarTeams: boolean;
  /** Nexus tiene configurado el envío por Teams */
  teamsDisponible: boolean;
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
  imports: [MarcaPipe, NgIcon, HlmSwitchImports],
  providers: [
    provideIcons({
      lucideBell,
      lucideBriefcase,
      lucideBuilding,
      lucideCalendarDays,
      lucideClock,
      lucideHouse,
      lucideIdCard,
      lucideMail,
      lucideMapPin,
      lucideMessageSquare,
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
          <svg
            class="absolute inset-0 h-full w-full"
            viewBox="0 0 800 96"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 58 C 160 28 300 86 460 52 S 700 28 800 48 V 96 H 0 Z"
              fill="var(--sidebar-primary)"
              opacity="0.18"
            />
            <path
              d="M0 74 C 180 52 320 96 500 72 S 720 58 800 70 V 96 H 0 Z"
              fill="var(--sidebar-primary)"
              opacity="0.3"
            />
          </svg>
        </div>
        <div class="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:gap-5 md:px-6">
          <span
            class="relative -mt-10 grid size-20 shrink-0 place-items-center rounded-2xl border-4 border-card bg-primary text-2xl font-bold text-primary-foreground shadow-sm"
          >
            {{ iniciales(nombre()) }}
          </span>
          <div class="min-w-0 flex-1">
            <h1 class="text-xl leading-tight font-bold tracking-tight text-balance md:text-2xl">
              {{ nombre() }}
            </h1>
            <p class="text-sm text-muted-foreground">
              {{ perfil()?.cargo ?? 'Sin cargo registrado'
              }}{{ perfil()?.empresa ? ' · ' + perfil()?.empresa : '' }}
            </p>
          </div>
          <div class="flex flex-col gap-1.5 sm:items-end">
            <div class="flex flex-wrap gap-1.5 sm:justify-end">
              @for (rol of sesion.usuario()?.roles ?? []; track rol) {
                <span
                  class="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
                >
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
                  <span
                    class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
                    ><ng-icon [name]="dato.icono" size="16"
                  /></span>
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

      <!-- Notificaciones: correo y Teams se guardan en el usuario; la página (push) es de este navegador -->
      <section class="rounded-xl border bg-card shadow-xs">
        <div class="border-b px-5 py-3">
          <h2 class="font-semibold">Notificaciones</h2>
          <p class="text-xs text-muted-foreground">
            Por dónde te llegan los avisos de solicitudes, tickets, actas y mantenimientos. La
            campana de {{ app }} siempre los muestra.
          </p>
        </div>
        <div class="divide-y">
          <div class="flex items-center gap-3 px-5 py-4 text-sm">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
              ><ng-icon name="lucideMail" size="16"
            /></span>
            <div class="min-w-0 flex-1">
              <label for="avisar-correo" class="font-medium">Correo</label>
              <p class="text-xs text-muted-foreground">A {{ perfil()?.correo ?? 'tu correo' }}.</p>
            </div>
            @if (perfil(); as p) {
              <hlm-switch
                inputId="avisar-correo"
                [checked]="p.avisarCorreo"
                [disabled]="guardandoAvisos()"
                (checkedChange)="cambiarAvisos('correo', $event)"
              />
            }
          </div>
          <div class="flex items-center gap-3 px-5 py-4 text-sm">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
              ><ng-icon name="lucideMessageSquare" size="16"
            /></span>
            <div class="min-w-0 flex-1">
              <label for="avisar-teams" class="font-medium">Teams</label>
              <p class="text-xs text-muted-foreground">
                {{
                  (perfil()?.teamsDisponible === false
                    ? 'El envío por Teams todavía no está configurado en el servidor.'
                    : 'Un mensaje en tu chat de Teams con el botón para abrirlo en Nexus; te llega al celular aunque no tengas Nexus abierto.') | marca
                }}
              </p>
            </div>
            @if (perfil(); as p) {
              <hlm-switch
                inputId="avisar-teams"
                [checked]="p.teamsDisponible && p.avisarTeams"
                [disabled]="guardandoAvisos() || !p.teamsDisponible"
                (checkedChange)="cambiarAvisos('teams', $event)"
              />
            }
          </div>
          <div class="flex items-center gap-3 px-5 py-4 text-sm">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
              ><ng-icon name="lucideBell" size="16"
            /></span>
            <div class="min-w-0 flex-1">
              <label for="notificaciones-push" class="font-medium">Página</label>
              <p class="text-xs text-muted-foreground">{{ textoPush() }}</p>
            </div>
            <!-- Se vuelve a crear después de cada cambio: así refleja el estado real aunque el permiso se niegue -->
            @if (procesandoPush()) {
              <span class="text-xs text-muted-foreground">Un momento…</span>
            } @else if (push.estado() === 'activas' || push.estado() === 'apagadas') {
              <hlm-switch
                inputId="notificaciones-push"
                [checked]="push.estado() === 'activas'"
                (checkedChange)="cambiarPush($event)"
              />
            } @else {
              <hlm-switch inputId="notificaciones-push" [checked]="false" [disabled]="true" />
            }
          </div>
        </div>
      </section>

      <p class="text-xs text-muted-foreground">
        Estos datos vienen de Microsoft y de RR.HH. Si alguno está mal, avisa a TI para corregirlo
        en el origen.
      </p>
    </div>
  `,
})
export class PerfilUsuario implements OnInit {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  protected readonly push = inject(NotificacionesPush);
  readonly procesandoPush = signal(false);

  readonly textoPush = computed(() => {
    switch (this.push.estado()) {
      case 'activas':
        return conMarca('Un aviso emergente en este navegador o celular, aunque no tengas Nexus abierto. Se activa en cada dispositivo.');
      case 'apagadas':
        return conMarca('Actívalo para recibir un aviso emergente en este navegador o celular, aunque no tengas Nexus abierto.');
      case 'bloqueadas':
        return conMarca('El navegador tiene bloqueadas las notificaciones de Nexus: permítelas en la configuración del sitio y vuelve a abrir esta página.');
      case 'sin-configurar':
        return 'Las notificaciones push todavía no están configuradas en el servidor.';
      case 'no-disponible':
        return this.push.esIphoneEnNavegador
          ? conMarca('En iPhone, primero agrega Nexus a la pantalla de inicio (Compartir → Agregar a inicio) y ábrelo desde ahí.')
          : 'Este navegador no permite notificaciones push.';
      default:
        return 'Revisando...';
    }
  });

  protected readonly iniciales = iniciales;
  private readonly fecha = new DatePipe('es-PE');
  readonly perfil = signal<Perfil | null>(null);
  readonly guardandoAvisos = signal(false);

  /** Guarda al instante; si falla, vuelve a lo que estaba */
  async cambiarAvisos(canal: 'correo' | 'teams', activo: boolean): Promise<void> {
    const actual = this.perfil();
    if (!actual) {
      return;
    }
    const nuevo = { ...actual, [canal === 'correo' ? 'avisarCorreo' : 'avisarTeams']: activo };
    this.perfil.set(nuevo);
    this.guardandoAvisos.set(true);
    try {
      await this.http.put('/api/yo/avisos', {
        correo: nuevo.avisarCorreo,
        teams: nuevo.avisarTeams,
      });
      avisos.exito(
        activo
          ? `Te avisaremos también ${canal === 'correo' ? 'por correo' : 'por Teams'}.`
          : `Ya no te avisaremos ${canal === 'correo' ? 'por correo' : 'por Teams'}.`,
      );
    } catch (error) {
      this.perfil.set(actual);
      avisos.error(error);
    } finally {
      this.guardandoAvisos.set(false);
    }
  }

  async ngOnInit(): Promise<void> {
    const usuario = this.sesion.usuario();
    if (usuario) {
      void this.push.revisar(usuario.id).catch(() => this.push.estado.set('no-disponible'));
    }
    try {
      this.perfil.set(await this.http.get<Perfil>('/api/yo/perfil'));
    } catch (error) {
      avisos.error(error);
    }
  }

  async cambiarPush(activar: boolean): Promise<void> {
    const usuario = this.sesion.usuario();
    if (!usuario) {
      return;
    }
    this.procesandoPush.set(true);
    try {
      if (activar) {
        await this.push.activar(usuario.id);
        if (this.push.estado() === 'activas') {
          avisos.exito(conMarca('Listo: recibirás los avisos de Nexus en este dispositivo.'));
        }
      } else {
        await this.push.desactivar();
        avisos.info(conMarca('Ya no recibirás avisos de Nexus en este dispositivo.'));
      }
    } catch (error) {
      avisos.error(error);
      await this.push.revisar(usuario.id).catch(() => undefined);
    } finally {
      this.procesandoPush.set(false);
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
          {
            titulo: 'Documento',
            valor: `${p?.tipoDocumento ?? 'DNI'} ${p?.numeroDocumento ?? '—'}`,
            icono: 'lucideIdCard',
          },
          {
            titulo: 'Correo',
            valor: p?.correo ?? this.sesion.usuario()?.correo ?? '—',
            icono: 'lucideMail',
          },
          { titulo: 'Dirección', valor: p?.direccion ?? '—', icono: 'lucideHouse' },
          {
            titulo: 'Último ingreso',
            valor: p?.ultimoIngreso
              ? (this.fecha.transform(p.ultimoIngreso, 'd MMM yyyy, HH:mm') ?? '—')
              : '—',
            icono: 'lucideClock',
          },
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
          {
            titulo: 'Fecha de ingreso',
            valor: p?.fechaIngreso
              ? (this.fecha.transform(p.fechaIngreso + 'T00:00:00', 'd MMM yyyy') ?? '—')
              : '—',
            icono: 'lucideCalendarDays',
          },
        ],
      },
    ];
  }
}
