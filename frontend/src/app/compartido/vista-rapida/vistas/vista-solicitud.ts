import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../../nucleo/api.service';
import { EstadoSolicitudInsignia } from '../../../soporte/solicitudes/estado-solicitud';
import {
  API_SOLICITUDES,
  BLOQUES,
  DetalleSolicitud,
  LISTA_BLOQUES,
} from '../../../soporte/solicitudes/solicitudes.modelo';
import { EstadoVista, mensajeDeVista } from '../estado-vista';
import { Ver } from '../ver.directive';

/** Un paso de aprobación o atención, con quién y cómo va */
interface PasoFlujo {
  rol: string;
  nombre: string | null;
  estado: 'hecho' | 'actual' | 'pendiente';
  texto: string;
  fecha: string | null;
}

/** Una de las cosas pedidas, resumida en una línea */
interface Pedido {
  titulo: string;
  texto: string;
}

const CLASES_PASO: Record<PasoFlujo['estado'], string> = {
  hecho: 'text-emerald-600 dark:text-emerald-400',
  actual: 'text-amber-600 dark:text-amber-400',
  pendiente: 'text-muted-foreground',
};

/** Vista rápida de una solicitud: qué se pidió, para quién, y en qué va su aprobación */
@Component({
  selector: 'nx-vista-solicitud',
  imports: [DatePipe, EstadoVista, Ver, EstadoSolicitudInsignia],
  template: `
    @if (solicitud(); as s) {
      <div class="space-y-5">
        <div class="pr-6">
          <p class="text-xs font-medium text-muted-foreground">
            Solicitud <span class="font-mono">{{ s.codigo }}</span>
          </p>
          <h2 class="text-lg font-semibold">{{ s.resumen || 'Solicitud de accesos' }}</h2>
          <div class="mt-1 flex flex-wrap items-center gap-2">
            <nx-estado-solicitud [estado]="s.estado" [etiqueta]="s.estadoEtiqueta" />
            <span class="text-xs text-muted-foreground">{{ s.paraQuienEtiqueta }}</span>
          </div>
        </div>

        <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt class="text-xs text-muted-foreground">Para</dt>
            <dd class="font-medium">
              @if (s.personaId) {
                <a class="text-primary hover:underline" nxVer="persona" [nxVerId]="s.personaId">{{
                  s.personaNombre
                }}</a>
              } @else {
                {{ s.personaNombre }}
              }
            </dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Pidió</dt>
            <dd class="font-medium">{{ s.solicitante ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Área</dt>
            <dd class="font-medium">{{ s.area ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Cargo</dt>
            <dd class="font-medium">{{ s.cargo ?? '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Empresa / sede</dt>
            <dd class="font-medium">{{ unir(s.empresa, s.sede) || '—' }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">Enviada</dt>
            <dd class="font-medium">{{ s.creadaEn | date: 'dd/MM/yyyy HH:mm' }}</dd>
          </div>
          @if (s.fechaIngreso) {
            <div>
              <dt class="text-xs text-muted-foreground">Ingreso</dt>
              <dd class="font-medium">{{ s.fechaIngreso | date: 'dd/MM/yyyy' }}</dd>
            </div>
          }
          @if (s.completadaEn) {
            <div>
              <dt class="text-xs text-muted-foreground">Completada</dt>
              <dd class="font-medium">{{ s.completadaEn | date: 'dd/MM/yyyy HH:mm' }}</dd>
            </div>
          }
        </dl>

        @if (pedidos().length > 0) {
          <div>
            <p class="mb-1.5 text-xs text-muted-foreground">Lo pedido</p>
            <ul class="divide-y rounded-md border">
              @for (p of pedidos(); track p.titulo) {
                <li class="px-3 py-2 text-sm">
                  <p class="font-medium">{{ p.titulo }}</p>
                  @if (p.texto) {
                    <p class="line-clamp-2 text-xs text-muted-foreground">{{ p.texto }}</p>
                  }
                </li>
              }
            </ul>
          </div>
        }

        @if (s.estado === 'rechazada') {
          <div
            class="rounded-md border border-red-200 bg-red-50/60 px-3 py-2 text-sm dark:border-red-900 dark:bg-red-950/30"
          >
            <p class="text-xs font-medium text-red-700 dark:text-red-300">
              Rechazada{{ s.rechazadaPor ? ' por ' + s.rechazadaPor : '' }}
            </p>
            @if (s.motivoRechazo) {
              <p class="line-clamp-3 whitespace-pre-line">{{ s.motivoRechazo }}</p>
            }
          </div>
        } @else if (flujo().length > 0) {
          <div>
            <p class="mb-1.5 text-xs text-muted-foreground">
              Aprobación y atención{{ s.autoaprobada ? ' · aprobada automáticamente' : '' }}
            </p>
            <ul class="divide-y rounded-md border">
              @for (paso of flujo(); track paso.rol) {
                <li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span class="min-w-0 truncate">
                    <span class="font-medium">{{ paso.nombre ?? 'Sin asignar' }}</span>
                    <span class="text-muted-foreground"> · {{ paso.rol }}</span>
                  </span>
                  <span class="shrink-0 text-xs font-medium" [class]="clasesPaso[paso.estado]">
                    {{ paso.texto
                    }}{{ paso.fecha ? ' · ' + (paso.fecha | date: 'dd/MM HH:mm') : '' }}
                  </span>
                </li>
              }
            </ul>
          </div>
        }

        @if (s.notasAtencion) {
          <div>
            <p class="mb-1 text-xs text-muted-foreground">Notas de TI</p>
            <p class="line-clamp-4 text-sm whitespace-pre-line">{{ s.notasAtencion }}</p>
          </div>
        }
      </div>
    } @else {
      <nx-estado-vista [error]="error()" />
    }
  `,
})
export class VistaSolicitud implements OnInit {
  private readonly http = inject(ApiService);
  protected readonly clasesPaso = CLASES_PASO;

  /** El id de la solicitud */
  readonly id = input.required<string>();

  protected readonly solicitud = signal<DetalleSolicitud | null>(null);
  protected readonly error = signal<string | null>(null);

  /** Filtro, jefe y gerente (solo los que tiene el área) y TI, con quién aprobó y quién falta */
  protected readonly flujo = computed<PasoFlujo[]>(() => {
    const s = this.solicitud();
    if (!s || s.estado === 'cancelada' || s.estado === 'requiere_atencion') {
      return [];
    }
    const pasos: PasoFlujo[] = [];
    const aprobacion = (
      rol: string,
      nombre: string | null,
      aprobadaEn: string | null,
      estadoPendiente: string,
    ): void => {
      if (!nombre && s.estado !== estadoPendiente) {
        return;
      }
      if (aprobadaEn) {
        pasos.push({ rol, nombre, estado: 'hecho', texto: 'Aprobó', fecha: aprobadaEn });
      } else if (s.estado === estadoPendiente) {
        pasos.push({
          rol,
          nombre: nombre ?? s.aprobadorActual,
          estado: 'actual',
          texto: 'Por aprobar',
          fecha: null,
        });
      } else {
        pasos.push({ rol, nombre, estado: 'pendiente', texto: 'Pendiente', fecha: null });
      }
    };
    aprobacion('Primer filtro', s.filtro, s.aprobadaFiltroEn, 'pend_filtro');
    aprobacion('Jefe', s.jefe, s.aprobadaJefeEn, 'pend_jefe');
    aprobacion('Gerente', s.gerente, s.aprobadaGerenteEn, 'pend_gerencia');

    if (s.completadaEn) {
      pasos.push({
        rol: 'TI',
        nombre: s.tecnico,
        estado: 'hecho',
        texto: 'Atendió',
        fecha: s.completadaEn,
      });
    } else if (s.estado === 'en_atencion' || s.estado === 'pend_completar') {
      pasos.push({
        rol: 'TI',
        nombre: s.tecnico,
        estado: 'actual',
        texto: 'En atención',
        fecha: s.enAtencionEn,
      });
    } else {
      pasos.push({
        rol: 'TI',
        nombre: s.tecnico,
        estado: s.estado === 'aprobada' ? 'actual' : 'pendiente',
        texto: s.estado === 'aprobada' ? 'Por tomar' : 'Pendiente',
        fecha: null,
      });
    }

    return pasos;
  });

  /** Cada bloque pedido en una línea: título y lo principal */
  protected readonly pedidos = computed<Pedido[]>(() => {
    const s = this.solicitud();
    if (!s) {
      return [];
    }
    const b = s.bloques;
    const pedidos: Pedido[] = [];
    for (const clave of LISTA_BLOQUES) {
      let texto: string | null = null;
      if (clave === 'correo' && b.correo) {
        texto = this.unir(b.correo.tipo, b.correo.licencias.join(', '), b.correo.detalle);
      } else if (clave === 'siga' && b.siga) {
        const accesos = b.siga.accesos
          .map((acceso) =>
            acceso.modulo ? `${acceso.modulo} (${acceso.permiso})` : acceso.permiso,
          )
          .join(', ');
        texto = this.unir(b.siga.empresas.join(', '), accesos, b.siga.detalle);
      } else if (clave === 'sap' && b.sap) {
        texto = this.unir(b.sap.empresas.join(', '), b.sap.modo, b.sap.detalle);
      } else if (clave === 'ia' && b.ia) {
        texto = this.unir(b.ia.items.join(', '), b.ia.detalle);
      } else if (clave === 'equipo' && b.equipo) {
        texto = this.unir(b.equipo.items.join(', '), b.equipo.detalle);
      }
      if (texto !== null) {
        pedidos.push({ titulo: BLOQUES[clave].titulo, texto });
      }
    }

    return pedidos;
  });

  async ngOnInit(): Promise<void> {
    try {
      this.solicitud.set(
        await this.http.get<DetalleSolicitud>(
          `${API_SOLICITUDES}/${encodeURIComponent(this.id())}`,
        ),
      );
    } catch (error) {
      this.error.set(mensajeDeVista(error));
    }
  }

  /** Une los datos que hay ("Agroaurora · Paita"), sin dejar separadores sueltos */
  protected unir(...partes: (string | null | undefined)[]): string {
    return partes.filter((parte) => !!parte).join(' · ');
  }
}
