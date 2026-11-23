import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAppWindowMac,
  lucideArrowLeft,
  lucideBan,
  lucideBot,
  lucideCheck,
  lucideCircleCheckBig,
  lucideClipboardCheck,
  lucidePackagePlus,
  lucideSquare,
  lucideSquareCheck,
  lucideDatabase,
  lucideFileText,
  lucideHand,
  lucideLaptop,
  lucideLink2,
  lucideMail,
  lucideUnlink,
  lucideX,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { EstadoSolicitudInsignia } from './estado-solicitud';
import { SesionService } from '../../nucleo/sesion.service';
import { ACCIONES_HISTORIAL, API_SOLICITUDES, BLOQUES, Bloque, DetalleSolicitud, LISTA_BLOQUES, MINUTOS_ESPERA_LARGA, TareaSolicitud, iniciales, textoEspera } from './solicitudes.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { Ver } from '../../compartido/vista-rapida/ver.directive';

type Dialogo = 'aprobar' | 'rechazar' | 'completar';

interface Paso {
  titulo: string;
  quien: string | null;
  fecha: string | null;
  estado: 'hecho' | 'actual' | 'pendiente' | 'rechazado';
}

/**
 * Detalle de una solicitud (Show de v1): recorrido, lo pedido, historial y, según quién mira,
 * aprobar o rechazar, cancelar, tomar o asignar a un técnico, vincular equipos y completar.
 */
@Component({
  selector: 'nx-solicitud-detalle',
  imports: [SelectorBuscable, DatePipe, FormsModule, RouterLink, Ver, NgIcon, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmTextareaImports, EstadoSolicitudInsignia],
  providers: [
    provideIcons({
      lucideAppWindowMac,
      lucideArrowLeft,
      lucideBan,
      lucideBot,
      lucideCheck,
      lucideCircleCheckBig,
      lucideClipboardCheck,
      lucidePackagePlus,
      lucideSquare,
      lucideSquareCheck,
      lucideDatabase,
      lucideFileText,
      lucideHand,
      lucideLaptop,
      lucideLink2,
      lucideMail,
      lucideUnlink,
      lucideX,
    }),
  ],
  templateUrl: './solicitud-detalle.html',
})
export class SolicitudDetalle {
  /** De la ruta /soporte/solicitudes/:id */
  readonly id = input.required<string>();
  /** ?accion=aprobar|rechazar desde el correo o Teams: abre esa ventana si le toca aprobar */
  readonly accion = input<string>();

  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly sesion = inject(SesionService);
  protected readonly textoEspera = textoEspera;
  protected readonly esperaLarga = MINUTOS_ESPERA_LARGA;

  protected readonly bloques = BLOQUES;
  protected readonly acciones = ACCIONES_HISTORIAL;
  protected readonly iniciales = iniciales;

  readonly solicitud = signal<DetalleSolicitud | null>(null);
  readonly error = signal<string | null>(null);
  readonly ocupado = signal(false);

  readonly dialogo = signal<Dialogo | null>(null);
  readonly errores = signal<Record<string, string>>({});
  texto = '';
  tecnicoId: number | null = null;

  /** Los bloques que se pidieron, en el orden de siempre */
  readonly bloquesPedidos = computed<Bloque[]>(() => {
    const s = this.solicitud();
    return s ? LISTA_BLOQUES.filter((b) => s.bloques[b] !== null) : [];
  });

  /** Una solicitud de equipos no se completa sin decir con qué equipos se atendió */
  readonly faltanEquipos = computed(() => {
    const s = this.solicitud();
    return !!s && s.pideEquipos && s.asignaciones.length === 0;
  });

  /** TI asigna el equipo desde aquí: abre la asignación con la persona y la solicitud ya puestas */
  readonly puedeAsignarEquipo = computed(() => {
    const s = this.solicitud();
    return !!s && s.puede.atender && s.pideEquipos && this.sesion.puede('inventario.asignaciones.asignar');
  });

  /** Tareas que aún faltan (al marcar la última, la solicitud se completa sola) */
  readonly tareasPendientes = computed(() => this.solicitud()?.tareas.filter((t) => !t.hecha).length ?? 0);

  readonly verEquipos = computed(() => {
    const s = this.solicitud();
    return !!s && (s.pideEquipos || s.asignaciones.length > 0 || (s.puede.atender && s.asignacionesDisponibles.length > 0));
  });

  readonly datosPersona = computed(() => {
    const s = this.solicitud();
    if (!s) {
      return [];
    }
    return [
      { etiqueta: 'Documento', valor: s.documento },
      { etiqueta: 'Cargo', valor: s.cargo },
      { etiqueta: 'Empresa', valor: s.empresa },
      { etiqueta: 'Área', valor: s.area },
      { etiqueta: 'Sede', valor: s.sede },
      { etiqueta: 'Fecha de ingreso', valor: s.fechaIngreso },
      { etiqueta: 'Supervisor', valor: s.supervisor },
      { etiqueta: 'Contacto', valor: s.contacto },
    ].filter((dato) => !!dato.valor);
  });

  /** El recorrido: enviada → primer filtro → jefe → gerencia → TI → completada */
  readonly pasos = computed<Paso[]>(() => {
    const s = this.solicitud();
    if (!s) {
      return [];
    }
    const rechazada = s.estado === 'rechazada';
    const cancelada = s.estado === 'cancelada';
    const pasos: Paso[] = [{ titulo: 'Enviada', quien: s.solicitante, fecha: s.creadaEn, estado: 'hecho' }];

    if (s.filtro) {
      pasos.push({
        titulo: 'Primer filtro',
        quien: s.filtro,
        fecha: s.aprobadaFiltroEn,
        estado: s.aprobadaFiltroEn ? 'hecho' : s.estado === 'pend_filtro' ? 'actual' : rechazada || cancelada ? 'rechazado' : 'pendiente',
      });
    }
    if (s.jefe) {
      pasos.push({
        titulo: 'Jefe',
        quien: s.jefe,
        fecha: s.aprobadaJefeEn,
        estado: s.aprobadaJefeEn
          ? 'hecho'
          : s.estado === 'pend_jefe'
            ? 'actual'
            : (rechazada || cancelada) && (!s.filtro || s.aprobadaFiltroEn)
              ? 'rechazado'
              : 'pendiente',
      });
    }
    pasos.push({
      titulo: s.autoaprobada ? 'Gerencia (su propia área)' : 'Gerencia',
      quien: s.gerente,
      fecha: s.aprobadaGerenteEn,
      estado: s.aprobadaGerenteEn
        ? 'hecho'
        : s.estado === 'pend_gerencia'
          ? 'actual'
          : (rechazada || cancelada) && (!s.filtro || s.aprobadaFiltroEn) && (!s.jefe || s.aprobadaJefeEn)
            ? 'rechazado'
            : 'pendiente',
    });
    pasos.push({
      titulo: 'Atención de TI',
      quien: s.tecnico,
      fecha: s.enAtencionEn,
      estado: s.estado === 'completada' ? 'hecho' : s.estado === 'aprobada' || s.estado === 'en_atencion' ? 'actual' : 'pendiente',
    });
    pasos.push({ titulo: 'Completada', quien: null, fecha: s.completadaEn, estado: s.estado === 'completada' ? 'hecho' : 'pendiente' });

    return pasos;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.cargar(id));
    });
  }

  // ── Acciones

  abrir(dialogo: Dialogo): void {
    this.texto = '';
    this.errores.set({});
    this.dialogo.set(dialogo);
  }

  cerrar(): void {
    if (!this.ocupado()) {
      this.dialogo.set(null);
    }
  }

  async confirmarDialogo(): Promise<void> {
    const dialogo = this.dialogo();
    const s = this.solicitud()!;
    if (dialogo === 'aprobar') {
      await this.ejecutar('aprobar', { comentario: this.texto.trim() || null }, `Aprobaste la solicitud ${s.codigo}.`, true);
    } else if (dialogo === 'rechazar') {
      await this.ejecutar('rechazar', { motivo: this.texto.trim() }, `Rechazaste la solicitud ${s.codigo}.`, true);
    } else if (dialogo === 'completar') {
      await this.ejecutar('completar', { notas: this.texto.trim() || null }, `Solicitud ${s.codigo} completada.`, true);
    }
  }

  async cancelar(): Promise<void> {
    const s = this.solicitud()!;
    const confirmado = await this.confirmacion.pedir({
      titulo: `Cancelar ${s.codigo}`,
      mensaje: 'La solicitud se retira y ya no se podrá aprobar.',
      textoConfirmar: 'Cancelar solicitud',
      peligroso: true,
    });
    if (confirmado) {
      await this.ejecutar('cancelar', {}, `Cancelaste la solicitud ${s.codigo}.`);
    }
  }

  /** Área a la que TI envía una solicitud que requiere atención */
  areaParaRedirigir: number | null = null;

  async redirigir(): Promise<void> {
    const s = this.solicitud()!;
    const area = s.areasParaRedirigir.find((a) => a.id === this.areaParaRedirigir);
    if (!area) {
      return;
    }
    await this.ejecutar('redirigir', { areaId: area.id }, `${s.codigo} enviada a los aprobadores de ${area.nombre}.`);
  }

  async tomar(): Promise<void> {
    await this.ejecutar('tomar', {}, `Tomaste la solicitud ${this.solicitud()!.codigo}.`);
  }

  async asignar(): Promise<void> {
    const s = this.solicitud()!;
    const tecnico = s.tecnicos.find((t) => t.id === this.tecnicoId);
    if (!tecnico) {
      return;
    }
    await this.ejecutar('tomar', { tecnicoId: tecnico.id }, `${s.codigo} asignada a ${tecnico.nombre}.`);
  }

  /** Marca o desmarca una tarea; con la última hecha, el servidor completa la solicitud */
  async marcarTarea(tarea: TareaSolicitud): Promise<void> {
    const s = this.solicitud()!;
    const completa = !tarea.hecha && this.tareasPendientes() === 1;
    await this.pedir(
      () => this.http.post<DetalleSolicitud>(`${API_SOLICITUDES}/${s.id}/tareas/${tarea.id}`, { hecha: !tarea.hecha }),
      completa ? `Todo listo: ${s.codigo} completada y avisada a quien la pidió.` : tarea.hecha ? 'Tarea pendiente otra vez.' : 'Tarea hecha.',
    );
  }

  async vincular(asignacionId: number): Promise<void> {
    await this.pedir(() => this.http.post<DetalleSolicitud>(`${API_SOLICITUDES}/${this.solicitud()!.id}/asignaciones/${asignacionId}`), 'Asignación vinculada.');
  }

  async desvincular(asignacionId: number): Promise<void> {
    await this.pedir(() => this.http.delete<DetalleSolicitud>(`${API_SOLICITUDES}/${this.solicitud()!.id}/asignaciones/${asignacionId}`), 'Asignación desvinculada.');
  }

  private ejecutar(accion: string, cuerpo: object, mensaje: string, enDialogo = false): Promise<void> {
    return this.pedir(() => this.http.post<DetalleSolicitud>(`${API_SOLICITUDES}/${this.solicitud()!.id}/${accion}`, cuerpo), mensaje, enDialogo);
  }

  /** Cada acción responde el detalle actualizado; los 422 de un diálogo quedan en el formulario */
  private async pedir(accion: () => Promise<DetalleSolicitud>, mensaje: string, enDialogo = false): Promise<void> {
    this.ocupado.set(true);
    this.errores.set({});
    try {
      this.actualizar(await accion());
      avisos.exito(mensaje);
      this.ocupado.set(false);
      this.dialogo.set(null);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (enDialogo && errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.ocupado.set(false);
    }
  }

  private actualizar(solicitud: DetalleSolicitud): void {
    this.solicitud.set(solicitud);
    this.tecnicoId = solicitud.tecnicos.find((t) => t.nombre === solicitud.tecnico)?.id ?? null;
  }

  private async cargar(id: string): Promise<void> {
    this.solicitud.set(null);
    this.error.set(null);
    this.dialogo.set(null);
    try {
      const solicitud = await this.http.get<DetalleSolicitud>(`${API_SOLICITUDES}/${encodeURIComponent(id)}`);
      this.actualizar(solicitud);
      // Desde el aviso: la ventana de aprobar (o rechazar) ya abierta, si aún le toca
      const accion = untracked(() => this.accion());
      if (solicitud.puede.aprobar && (accion === 'aprobar' || accion === 'rechazar')) {
        this.abrir(accion);
      }
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      this.error.set(
        errorApi.estado === 404 ? 'La solicitud no existe.' : errorApi.estado === 403 ? 'No tienes permiso para ver esta solicitud.' : errorApi.message,
      );
    }
  }
}
