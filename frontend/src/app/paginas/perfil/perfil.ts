import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBell,
  lucideClock,
  lucideMail,
  lucideMessageSquare,
  lucideShieldCheck,
} from '@ng-icons/lucide';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { FichaPersona, FichaPersonaComponente } from '../../compartido/ficha-persona';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { NotificacionesPush } from '../../nucleo/notificaciones-push';
import { SesionService } from '../../nucleo/sesion.service';
import { MarcaPipe, conMarca, nombreApp } from '../../nucleo/marca';

export { antiguedad, nombrePropio } from '../../compartido/ficha-persona';

interface Perfil {
  /** Su ficha: la misma que se ve en Usuarios y en Personas */
  ficha: FichaPersona;
  ultimoIngreso: string | null;
  /** Sus avisos le llegan también por correo y/o por el chat de Teams (la campana, siempre) */
  avisarCorreo: boolean;
  avisarTeams: boolean;
  /** Nexus tiene configurado el envío por Teams */
  teamsDisponible: boolean;
}

/**
 * Mi perfil: solo los datos de la persona (la ficha con la portada de su empresa, su trabajo y a quién reporta, de
 * RR.HH.) y por dónde le llegan los avisos. Solo lectura y sin datos sensibles (ni bancos, ni seguros, ni dirección).
 */
@Component({
  selector: 'nx-perfil',
  imports: [DatePipe, MarcaPipe, NgIcon, HlmSwitchImports, FichaPersonaComponente],
  providers: [
    provideIcons({ lucideBell, lucideClock, lucideMail, lucideMessageSquare, lucideShieldCheck }),
  ],
  template: `
    <nx-ficha-persona [ficha]="perfil()?.ficha ?? null" [mostrarOrigen]="true">
      <div
        acciones
        class="flex flex-col items-center gap-1 text-xs text-muted-foreground md:items-end"
      >
        @if (sesion.usuario()?.roles?.length) {
          <span class="inline-flex items-center gap-1" [title]="'Lo que puedes hacer en ' + app">
            <ng-icon name="lucideShieldCheck" size="13" />Acceso:
            {{ sesion.usuario()!.roles.join(', ') }}
          </span>
        }
        @if (perfil()?.ultimoIngreso; as ingreso) {
          <span class="inline-flex items-center gap-1"
            ><ng-icon name="lucideClock" size="13" />Último ingreso:
            {{ ingreso | date: 'd MMM yyyy, HH:mm' }}</span
          >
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
              <p class="text-xs text-muted-foreground">
                A {{ perfil()?.ficha?.correo ?? 'tu correo' }}.
              </p>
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
                    : 'Un mensaje en tu chat de Teams con el botón para abrirlo en Nexus; te llega al celular aunque no tengas Nexus abierto.'
                  ) | marca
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
    </nx-ficha-persona>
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
        return conMarca(
          'Un aviso emergente en este navegador o celular, aunque no tengas Nexus abierto. Se activa en cada dispositivo.',
        );
      case 'apagadas':
        return conMarca(
          'Actívalo para recibir un aviso emergente en este navegador o celular, aunque no tengas Nexus abierto.',
        );
      case 'bloqueadas':
        return conMarca(
          'El navegador tiene bloqueadas las notificaciones de Nexus: permítelas en la configuración del sitio y vuelve a abrir esta página.',
        );
      case 'sin-configurar':
        return 'Las notificaciones push todavía no están configuradas en el servidor.';
      case 'no-disponible':
        return this.push.esIphoneEnNavegador
          ? conMarca(
              'En iPhone, primero agrega Nexus a la pantalla de inicio (Compartir → Agregar a inicio) y ábrelo desde ahí.',
            )
          : 'Este navegador no permite notificaciones push.';
      default:
        return 'Revisando...';
    }
  });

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
}
