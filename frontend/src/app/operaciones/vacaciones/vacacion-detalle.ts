import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowRight, lucideBadgeCheck, lucideBan, lucideBanknote, lucideCalendarRange, lucideCheck, lucideDownload, lucideFileSpreadsheet, lucideMessageSquareWarning, lucidePalmtree, lucideSignature, lucideUpload } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { iniciales } from '../../compartido/iniciales';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SesionService } from '../../nucleo/sesion.service';
import { API_VACACIONES, CLASES_ESTADO, FilaVacacion, resumenPeriodo } from './vacaciones.modelo';

interface DetalleVacacion {
  vacacion: FilaVacacion;
  descripcionEstado: string;
  cargo: string | null;
  empresa: string | null;
  motivo: string | null;
  formatoNombre: string | null;
  formatoSubidoAt: string | null;
  firmadoPor: string | null;
  firmadoAt: string | null;
  esMia: boolean;
}

type Dialogo = 'observar' | 'anular' | 'fechas' | 'aprobar' | null;

/** Ficha de unas vacaciones con las acciones que tocan según el estado y el permiso (show de v1). */
@Component({
  selector: 'nx-vacacion-detalle',
  imports: [RouterLink, DatePipe, FormsModule, NgIcon, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports],
  providers: [provideIcons({ lucideArrowRight, lucideBadgeCheck, lucideBan, lucideBanknote, lucideCalendarRange, lucideCheck, lucideDownload, lucideFileSpreadsheet, lucideMessageSquareWarning, lucidePalmtree, lucideSignature, lucideUpload })],
  templateUrl: './vacacion-detalle.html',
})
export class VacacionDetalle implements OnInit {
  readonly id = input.required<string>();

  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly sesion = inject(SesionService);
  protected readonly clases = CLASES_ESTADO;

  readonly detalle = signal<DetalleVacacion | null>(null);
  readonly error = signal<string | null>(null);
  readonly dialogo = signal<Dialogo>(null);
  readonly ocupado = signal(false);
  readonly errores = signal<Record<string, string>>({});
  motivo = '';
  fechaInicio = '';
  fechaFin = '';
  observaciones = '';
  firmado: File | null = null;

  readonly esMia = computed(() => this.detalle()?.esMia ?? false);
  readonly puedeEditar = computed(() => this.sesion.puede('operaciones.vacaciones.editar'));
  readonly estado = computed(() => this.detalle()?.vacacion.estado ?? '');
  readonly puedeSubir = computed(() => (this.detalle()?.esMia || this.puedeEditar()) && ['creado', 'por_revisar'].includes(this.estado()));
  /** El recorrido normal; anuladas y negras salen de él y no muestran la barra */
  protected readonly pasos = [
    { estado: 'creado', etiqueta: 'Registrado' },
    { estado: 'por_revisar', etiqueta: 'Por revisar' },
    { estado: 'pendiente', etiqueta: 'Aprobado' },
    { estado: 'gozando', etiqueta: 'Gozando' },
    { estado: 'gozado', etiqueta: 'Gozado' },
    { estado: 'liquidado', etiqueta: 'Liquidado' },
  ];
  readonly pasoActual = computed(() => this.pasos.findIndex((p) => p.estado === this.estado()));
  protected readonly iniciales = iniciales;
  protected readonly resumenPeriodo = resumenPeriodo;

  readonly anulable = computed(() => this.puedeEditar() && ['creado', 'por_revisar', 'pendiente'].includes(this.estado()));

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  url(original = false): string {
    return `${this.apiUrl}${API_VACACIONES}/${this.id()}/formato${original ? '?original=true' : ''}`;
  }

  abrir(dialogo: Dialogo): void {
    const v = this.detalle()?.vacacion;
    this.errores.set({});
    this.motivo = '';
    this.firmado = null;
    if (v) {
      this.fechaInicio = v.fechaInicio;
      this.fechaFin = v.fechaFin;
      this.observaciones = v.observaciones ?? '';
    }
    this.dialogo.set(dialogo);
  }

  async subirFormato(entrada: HTMLInputElement): Promise<void> {
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo) {
      return;
    }
    const datos = new FormData();
    datos.append('archivo', archivo);
    await this.accion(() => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/formato`, datos), 'Formato subido: queda por revisar.');
  }

  async aprobar(): Promise<void> {
    const datos = new FormData();
    if (this.firmado) {
      datos.append('firmado', this.firmado);
    }
    await this.accion(() => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/aprobar`, datos), 'Vacaciones aprobadas.');
  }

  async observar(): Promise<void> {
    await this.accion(() => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/observar`, { motivo: this.motivo }), 'Formato devuelto con la observación.');
  }

  async anular(): Promise<void> {
    await this.accion(() => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/anular`, { motivo: this.motivo }), 'Vacaciones anuladas.');
  }

  async cambiarFechas(): Promise<void> {
    const v = this.detalle()!.vacacion;
    await this.accion(
      () => this.http.put<DetalleVacacion>(`${API_VACACIONES}/${this.id()}`, { userId: v.userId, fechaInicio: this.fechaInicio, fechaFin: this.fechaFin, observaciones: this.observaciones }),
      'Fechas actualizadas.',
    );
  }

  async liquidar(): Promise<void> {
    if (await this.confirmacion.pedir({ titulo: 'Liquidar vacaciones', mensaje: 'Se marcarán como procesadas en planilla.', textoConfirmar: 'Liquidar' })) {
      await this.accion(() => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/liquidar`), 'Vacaciones liquidadas.');
    }
  }

  async negras(): Promise<void> {
    if (await this.confirmacion.pedir({ titulo: 'Vacaciones negras', mensaje: 'Se pagarán sin gozarse.', textoConfirmar: 'Marcar como negras' })) {
      await this.accion(() => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/negras`), 'Vacaciones marcadas como negras.');
    }
  }

  private async accion(pedido: () => Promise<DetalleVacacion>, mensaje: string): Promise<void> {
    this.ocupado.set(true);
    this.errores.set({});
    try {
      this.detalle.set(await pedido());
      this.dialogo.set(null);
      avisos.exito(mensaje);
    } catch (error) {
      const e = ErrorApi.desde(error);
      if (e.estado === 422) {
        this.errores.set(e.errores);
      }
      avisos.error(e);
    } finally {
      this.ocupado.set(false);
    }
  }

  private async cargar(): Promise<void> {
    try {
      this.detalle.set(await this.http.get<DetalleVacacion>(`${API_VACACIONES}/${this.id()}`));
    } catch (error) {
      const e = ErrorApi.desde(error);
      this.error.set(e.estado === 403 ? 'No puedes ver estas vacaciones.' : e.estado === 404 ? 'Las vacaciones no existen.' : e.message);
    }
  }
}
