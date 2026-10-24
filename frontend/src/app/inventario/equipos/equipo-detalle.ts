import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { AdquisicionEquipo } from './adquisicion-equipo';
import { ConfiguracionesEquipo } from './configuraciones-equipo';
import { EvidenciasEquipo } from './evidencias-equipo';
import { ImprimirEtiquetas } from './imprimir-etiquetas';
import { VenderEquipo } from './vender-equipo';
import { DetalleEquipo, ESTADOS, EstadoEquipo } from './equipos.modelo';

/** Estados que piden motivo (EstadoEquipo.PIDEN_MOTIVO del backend) */
const PIDEN_MOTIVO: EstadoEquipo[] = ['RESERVADO', 'INOPERATIVO', 'INACTIVO', 'EN_MANTENIMIENTO', 'EN_REPARACION'];

/** Ficha del equipo: datos, especificaciones, software, asignación e historiales; cambio de estado. */
@Component({
  selector: 'nx-equipo-detalle',
  imports: [RouterLink, DatePipe, FormsModule, AdquisicionEquipo, ConfiguracionesEquipo, EvidenciasEquipo, ImprimirEtiquetas, VenderEquipo, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmTextareaImports],
  templateUrl: './equipo-detalle.html',
})
export class EquipoDetalle implements OnInit {
  /** De la ruta /inventario/equipos/:etiqueta */
  readonly etiqueta = input.required<string>();

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly estados = ESTADOS;
  readonly equipo = signal<DetalleEquipo | null>(null);
  readonly noEncontrado = signal(false);

  readonly cambiandoEstado = signal(false);
  readonly destino = signal<EstadoEquipo | null>(null);
  readonly motivo = signal('');
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly imprimiendoEtiqueta = signal(false);
  readonly vendiendo = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.equipo.set(await this.http.get<DetalleEquipo>(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}`));
    } catch (error) {
      if (ErrorApi.desde(error).estado === 404) {
        this.noEncontrado.set(true);
      } else {
        avisos.error(error);
      }
    }
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`inventario.equipos.${accion}`);
  }

  pideMotivo(estado: EstadoEquipo | null): boolean {
    return estado !== null && PIDEN_MOTIVO.includes(estado);
  }

  abrirCambioDeEstado(): void {
    this.destino.set(null);
    this.motivo.set('');
    this.errores.set({});
    this.cambiandoEstado.set(true);
  }

  async cambiarEstado(): Promise<void> {
    this.guardando.set(true);
    try {
      const equipo = await this.http.patch<DetalleEquipo>(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/estado`, {
        estado: this.destino(),
        motivo: this.motivo() || null,
      });
      this.equipo.set(equipo);
      this.cambiandoEstado.set(false);
      avisos.exito(`Estado cambiado a ${ESTADOS[equipo.estado].nombre}.`);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  async eliminar(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${this.etiqueta()}`,
      mensaje: 'El equipo se enviará a la papelera. Podrás restaurarlo después.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado) {
      try {
        await this.http.delete(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}`);
        avisos.exito(`Equipo ${this.etiqueta()} eliminado.`);
        this.router.navigate(['/inventario/equipos']);
      } catch (error) {
        avisos.error(error);
      }
    }
  }

  herramienta(valor: string): string {
    return { Anydesk: 'AnyDesk', Rustdesk: 'RustDesk', Teamviewer: 'TeamViewer' }[valor] ?? valor;
  }
}
