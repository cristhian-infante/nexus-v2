import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowRight,
  lucideBadgeCheck,
  lucideBan,
  lucideCalendarRange,
  lucideCheck,
  lucideDownload,
  lucideEye,
  lucideFileSpreadsheet,
  lucideMessageSquareWarning,
  lucidePalmtree,
  lucidePenLine,
  lucideUsers,
  lucideSignature,
  lucideUpload,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { firstValueFrom } from 'rxjs';
import { FirmaCanvas } from '../../actas/firma-canvas';
import { crucesCon, pedirCalendario } from './calendario-vacaciones';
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
  /** Si quien mira tiene una firma registrada en Firmas de usuarios */
  tengoFirma: boolean;
  /** Si le toca a quien mira aprobarlas (la aprobadora elegida, o su suplente) */
  puedoAprobar: boolean;
  /** Quién las aprueba ("Gerenta de TI"); null si las aprueba cualquiera con permiso */
  aprueba: string | null;
}

type Dialogo = 'observar' | 'anular' | 'fechas' | 'aprobar' | null;

/** Ficha de unas vacaciones con las acciones que tocan según el estado y el permiso (show de v1). */
@Component({
  selector: 'nx-vacacion-detalle',
  imports: [
    RouterLink,
    DatePipe,
    FormsModule,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    FirmaCanvas,
  ],
  providers: [
    provideIcons({
      lucideArrowRight,
      lucideBadgeCheck,
      lucideBan,
      lucideCalendarRange,
      lucideCheck,
      lucideDownload,
      lucideEye,
      lucideFileSpreadsheet,
      lucideMessageSquareWarning,
      lucidePalmtree,
      lucidePenLine,
      lucideUsers,
      lucideSignature,
      lucideUpload,
    }),
  ],
  templateUrl: './vacacion-detalle.html',
})
export class VacacionDetalle implements OnInit {
  readonly id = input.required<string>();
  /** Abierta desde "Mis vacaciones" (Lo mío): se vuelve allí, no al listado de gestión */
  readonly mias = input(false);
  /** A dónde vuelve: a Mis vacaciones si se abrió desde allí o si no puede ver el listado */
  readonly volverA = computed(() =>
    this.mias() || !this.sesion.puede('operaciones.vacaciones.ver')
      ? { ruta: '/operaciones/vacaciones/mias', titulo: 'Mis vacaciones' }
      : { ruta: '/operaciones/vacaciones', titulo: 'Vacaciones' },
  );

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
  /** Vista previa del formato (el Excel convertido a página por el servidor, en un marco sin scripts) */
  private readonly httpCliente = inject(HttpClient);
  private readonly sanitizador = inject(DomSanitizer);
  readonly vista = signal<{ html: SafeHtml; original: boolean } | null>(null);
  readonly cargandoVista = signal(false);
  /** Al aprobar: con la firma registrada, dibujándola en el momento o subiendo el Excel ya firmado */
  readonly modoFirma = signal<'registrada' | 'dibujar' | 'archivo'>('registrada');
  readonly archivoFirmado = signal<File | null>(null);
  readonly firmaDibujada = signal<string | null>(null);
  /** Al aprobar: quién más del equipo sale esos días */
  readonly cruces = signal<{ nombre: string; rango: string; porAprobar: boolean }[]>([]);
  readonly tengoFirma = computed(() => this.detalle()?.tengoFirma ?? false);
  /** Sin la firma lista no se puede aprobar */
  readonly faltaFirma = computed(
    () =>
      (this.modoFirma() === 'archivo' && !this.archivoFirmado()) ||
      (this.modoFirma() === 'dibujar' && !this.firmaDibujada()),
  );

  readonly esMia = computed(() => this.detalle()?.esMia ?? false);
  readonly puedeEditar = computed(() => this.sesion.puede('operaciones.vacaciones.editar'));
  /** Aprobar u observar: solo quien le toca, mientras está por aprobar */
  readonly puedoAprobar = computed(
    () => !!this.detalle()?.puedoAprobar && this.estado() === 'por_revisar',
  );
  readonly estado = computed(() => this.detalle()?.vacacion.estado ?? '');
  readonly puedeSubir = computed(
    () =>
      (this.detalle()?.esMia || this.puedeEditar()) &&
      ['creado', 'por_revisar'].includes(this.estado()),
  );
  /** El recorrido normal; anuladas y negras salen de él y no muestran la barra */
  protected readonly pasos = [
    { estado: 'creado', etiqueta: 'Solicitado' },
    { estado: 'por_revisar', etiqueta: 'Por aprobar' },
    { estado: 'pendiente', etiqueta: 'Aprobado' },
    { estado: 'gozando', etiqueta: 'Gozando' },
    { estado: 'gozado', etiqueta: 'Gozado' },
  ];
  /** Gozado es el final del recorrido: todos los pasos quedan hechos (las liquidadas de antes, igual) */
  readonly pasoActual = computed(() =>
    ['gozado', 'liquidado'].includes(this.estado())
      ? this.pasos.length
      : this.pasos.findIndex((p) => p.estado === this.estado()),
  );
  protected readonly iniciales = iniciales;
  protected readonly resumenPeriodo = resumenPeriodo;

  /** El colaborador corrige o retira su propia solicitud mientras no se apruebe */
  readonly corregible = computed(
    () => this.esMia() && ['creado', 'por_revisar'].includes(this.estado()),
  );

  readonly anulable = computed(
    () => this.puedeEditar() && ['creado', 'por_revisar', 'pendiente'].includes(this.estado()),
  );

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
    this.modoFirma.set(this.tengoFirma() ? 'registrada' : 'dibujar');
    this.archivoFirmado.set(null);
    this.firmaDibujada.set(null);
    if (v) {
      this.fechaInicio = v.fechaInicio;
      this.fechaFin = v.fechaFin;
      this.observaciones = v.observaciones ?? '';
    }
    this.cruces.set([]);
    if (dialogo === 'aprobar' && v) {
      // Quién más sale esos días: para decidir con eso a la vista
      pedirCalendario(this.http, v.fechaInicio, v.fechaFin)
        .then((datos) => this.cruces.set(crucesCon(datos, v.fechaInicio, v.fechaFin, v.userId)))
        .catch(() => this.cruces.set([]));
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
    await this.accion(
      () => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/formato`, datos),
      'Formato subido: queda por revisar.',
    );
  }

  /** Muestra el formato sin descargarlo: el firmado (si lo hay) o el original */
  async verFormato(original = false): Promise<void> {
    this.dialogo.set(null);
    this.cargandoVista.set(true);
    try {
      const html = await firstValueFrom(
        this.httpCliente.get(`${this.apiUrl}${API_VACACIONES}/${this.id()}/vista`, {
          params: { original },
          responseType: 'text',
        }),
      );
      // El HTML lo arma el servidor con los valores escapados y se muestra en un iframe con sandbox (sin scripts)
      this.vista.set({ html: this.sanitizador.bypassSecurityTrustHtml(html), original });
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargandoVista.set(false);
    }
  }

  /** Desde la vista previa, pasa directo a aprobar */
  aprobarDesdeVista(): void {
    this.vista.set(null);
    this.abrir('aprobar');
  }

  elegirModo(modo: 'registrada' | 'dibujar' | 'archivo'): void {
    this.modoFirma.set(modo);
    this.errores.set({});
  }

  elegirFirmado(entrada: HTMLInputElement): void {
    this.archivoFirmado.set(entrada.files?.[0] ?? null);
    entrada.value = '';
    this.errores.set({});
  }

  async aprobar(): Promise<void> {
    const datos = new FormData();
    const archivo = this.modoFirma() === 'archivo' ? this.archivoFirmado() : null;
    if (archivo) {
      datos.append('firmado', archivo);
    }
    const dibujada = this.modoFirma() === 'dibujar' ? this.firmaDibujada() : null;
    if (dibujada) {
      datos.append('firma', dibujada);
    }
    await this.accion(
      () => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/aprobar`, datos),
      'Vacaciones aprobadas.',
    );
  }

  async observar(): Promise<void> {
    await this.accion(
      () =>
        this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/observar`, {
          motivo: this.motivo,
        }),
      'Formato devuelto con la observación.',
    );
  }

  async anular(): Promise<void> {
    await this.accion(
      () =>
        this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/anular`, {
          motivo: this.motivo,
        }),
      'Vacaciones anuladas.',
    );
  }

  async cambiarFechas(): Promise<void> {
    const v = this.detalle()!.vacacion;
    if (this.corregible()) {
      // Su propia solicitud: se vuelve a generar el formato y queda por aprobar
      await this.accion(
        () =>
          this.http.put<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/mia`, {
            fechaInicio: this.fechaInicio,
            fechaFin: this.fechaFin,
            observaciones: this.observaciones,
            // Sin firma registrada: la que dibuje ahora reemplaza a la anterior (vacía, se conserva)
            firma: this.tengoFirma() ? null : this.firmaDibujada(),
          }),
        'Solicitud corregida: tu formato se generó de nuevo y queda por aprobar.',
      );
      return;
    }
    await this.accion(
      () =>
        this.http.put<DetalleVacacion>(`${API_VACACIONES}/${this.id()}`, {
          userId: v.userId,
          fechaInicio: this.fechaInicio,
          fechaFin: this.fechaFin,
          observaciones: this.observaciones,
        }),
      'Fechas actualizadas.',
    );
  }

  async retirar(): Promise<void> {
    if (
      await this.confirmacion.pedir({
        titulo: 'Retirar solicitud',
        mensaje:
          'Tu solicitud de vacaciones quedará anulada. Si cambias de idea, solicita unas nuevas.',
        textoConfirmar: 'Retirar',
        peligroso: true,
      })
    ) {
      await this.accion(
        () => this.http.post<DetalleVacacion>(`${API_VACACIONES}/${this.id()}/retirar`),
        'Solicitud retirada.',
      );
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
      this.error.set(
        e.estado === 403
          ? 'No puedes ver estas vacaciones.'
          : e.estado === 404
            ? 'Las vacaciones no existen.'
            : e.message,
      );
    }
  }
}
