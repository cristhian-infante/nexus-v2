import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideEllipsis,
  lucideImage,
  lucideImagePlus,
  lucideLink,
  lucideMapPin,
  lucidePencil,
  lucidePower,
  lucideTrash2,
  lucideUnlink,
} from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { PantallaCatalogo } from './pantalla-catalogo';
import { TomarFoto } from '../../compartido/tomar-foto';
import { ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { nombreApp } from '../../nucleo/marca';

export interface Empresa {
  id: number;
  /** Razón social */
  nombre: string;
  abreviatura: string | null;
  ruc: string | null;
  esMatriz: boolean;
  /** Las externas (leasing, alquiler) solo son dueñas de equipos: se consideran alquilados */
  perteneceHolding: boolean;
  aplicaSiga: boolean;
  aplicaSap: boolean;
  estado: boolean;
  equipos: number;
  actualizadoEn: string | null;
  /** El logo de sus etiquetas: el registrado (logoPropio) o el que viene con Nexus */
  logoUrl: string | null;
  /** Sale en "Empresas del grupo" de la pantalla de ingreso (solo si tiene logo), en el lugar ordenInicio */
  mostrarEnInicio: boolean;
  ordenInicio: number;
  logoPropio: boolean;
}

/** Una sede de la empresa: vinculada (como v1) o con equipos/personas de la empresa sin estar vinculada */
interface SedeDeEmpresa {
  id: number;
  nombre: string;
  localidad: string | null;
  zona: string | null;
  estado: boolean;
  vinculada: boolean;
  equipos: number;
  personas: number;
}

interface DetalleEmpresa {
  empresa: Empresa;
  personas: number;
  sedes: SedeDeEmpresa[];
  sedesDisponibles: { id: number; nombre: string }[];
}

interface DatosEmpresa {
  razonSocial: string;
  abreviatura: string;
  ruc: string | null;
  esMatriz: boolean;
  perteneceHolding: boolean;
  aplicaSiga: boolean;
  aplicaSap: boolean;
  mostrarEnInicio: boolean;
  ordenInicio: number;
}

/** Empresas del holding: razón social, RUC y la abreviatura que forma la etiqueta de los equipos. Se desactivan, no se borran. */
@Component({
  selector: 'nx-empresas',
  imports: [
    FormsModule,
    DatePipe,
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    Paginacion,
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
    TomarFoto,
  ],
  providers: [
    provideIcons({
      lucideEllipsis,
      lucideImage,
      lucideImagePlus,
      lucideLink,
      lucideMapPin,
      lucidePencil,
      lucidePower,
      lucideTrash2,
      lucideUnlink,
    }),
  ],
  templateUrl: './empresas.html',
})
export class Empresas extends PantallaCatalogo<Empresa, DatosEmpresa> {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  protected readonly api = '/api/inventario/empresas';
  protected readonly permisos = 'inventario.empresas';
  protected readonly singular = 'empresa';
  protected override readonly femenino = true;

  readonly razonSocial = signal('');
  readonly abreviatura = signal('');
  readonly ruc = signal('');
  readonly esMatriz = signal(false);
  readonly perteneceHolding = signal(true);
  readonly aplicaSiga = signal(true);
  readonly aplicaSap = signal(false);
  readonly mostrarEnInicio = signal(false);
  readonly ordenInicio = signal(0);
  readonly subiendoLogo = signal(false);

  /** La ficha de la empresa (al hacer clic en la razón social) */
  readonly detalle = signal<DetalleEmpresa | null>(null);
  readonly cargandoDetalle = signal(false);
  readonly sedeParaVincular = signal<number | null>(null);
  readonly vinculando = signal(false);

  private readonly confirmarEliminar = inject(ConfirmacionService);

  /** Para siempre, solo si nada la usa (el backend dice qué la usa: equipos, personas, líneas…) */
  async eliminarEmpresa(fila: Empresa): Promise<void> {
    const confirmado = await this.confirmarEliminar.pedir({
      titulo: 'Eliminar empresa',
      mensaje: `"${fila.nombre}" se eliminará para siempre, con sus vínculos a sedes y su logo. Solo se puede si no tiene equipos, personas, líneas, compras ni solicitudes.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    try {
      await this.http.delete(`${this.api}/${fila.id}`);
      avisos.exito(`Empresa ${fila.nombre} eliminada.`);
      await this.listado.cargar();
    } catch (error) {
      avisos.error(ErrorApi.desde(error));
    }
  }

  async verDetalle(fila: Empresa): Promise<void> {
    this.cargandoDetalle.set(true);
    this.sedeParaVincular.set(null);
    try {
      this.detalle.set(await this.http.get<DetalleEmpresa>(`${this.api}/${fila.id}`));
    } catch (error) {
      avisos.error(ErrorApi.desde(error));
    } finally {
      this.cargandoDetalle.set(false);
    }
  }

  /** Localidad y zona de la sede */
  lugar(sede: SedeDeEmpresa): string {
    return [sede.localidad, sede.zona].filter((parte) => !!parte).join(' · ') || 'Sin localidad';
  }

  cerrarDetalle(): void {
    this.detalle.set(null);
  }

  /** De la ficha al formulario de edición */
  editarDesdeDetalle(): void {
    const empresa = this.detalle()?.empresa;
    this.cerrarDetalle();
    if (empresa) {
      this.abrir(empresa);
    }
  }

  async vincularSede(sedeId: number | null): Promise<void> {
    const empresa = this.detalle()?.empresa;
    if (empresa && sedeId) {
      await this.cambiarSedes(
        () => this.http.post<DetalleEmpresa>(`${this.api}/${empresa.id}/sedes/${sedeId}`),
        'Sede vinculada.',
      );
      this.sedeParaVincular.set(null);
    }
  }

  async desvincularSede(sede: SedeDeEmpresa): Promise<void> {
    const empresa = this.detalle()?.empresa;
    if (empresa) {
      await this.cambiarSedes(
        () => this.http.delete<DetalleEmpresa>(`${this.api}/${empresa.id}/sedes/${sede.id}`),
        'Sede desvinculada.',
      );
    }
  }

  private async cambiarSedes(
    pedido: () => Promise<DetalleEmpresa>,
    mensaje: string,
  ): Promise<void> {
    this.vinculando.set(true);
    try {
      this.detalle.set(await pedido());
      avisos.exito(mensaje);
    } catch (error) {
      avisos.error(ErrorApi.desde(error));
    } finally {
      this.vinculando.set(false);
    }
  }
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  /** La empresa que se edita (el logo se sube a una empresa ya guardada) */
  empresaEditada(): Empresa | null {
    const editando = this.editando();
    return editando && editando !== 'nuevo' ? editando : null;
  }

  /** El registrado viene de la API (lleva su base); el que viene con Nexus es un archivo del frontend */
  urlLogo(empresa: Empresa): string | null {
    return empresa.logoUrl?.startsWith('/api/') ? this.apiUrl + empresa.logoUrl : empresa.logoUrl;
  }

  async elegirLogo(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (archivo) {
      await this.guardarLogo(archivo);
    }
  }

  async guardarLogo(archivo: File): Promise<void> {
    const empresa = this.empresaEditada();
    if (!empresa) {
      return;
    }
    const envio = new FormData();
    envio.append('logo', archivo);
    await this.cambiarLogo(
      () => this.http.post<Empresa>(`${this.api}/${empresa.id}/logo`, envio),
      'Logo guardado.',
    );
  }

  async quitarLogo(): Promise<void> {
    const empresa = this.empresaEditada();
    if (empresa) {
      await this.cambiarLogo(
        () => this.http.delete<Empresa>(`${this.api}/${empresa.id}/logo`),
        'Logo quitado.',
      );
    }
  }

  private async cambiarLogo(pedido: () => Promise<Empresa>, mensaje: string): Promise<void> {
    this.subiendoLogo.set(true);
    try {
      this.editando.set(await pedido());
      avisos.exito(mensaje);
      await this.listado.refrescar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      // El motivo exacto (formato, tamaño) viene en el campo "logo"
      avisos.error(
        errorApi.errores['logo']
          ? new ErrorApi(errorApi.estado, errorApi.errores['logo'])
          : errorApi,
      );
    } finally {
      this.subiendoLogo.set(false);
    }
  }

  protected llenarFormulario(fila: Empresa | null): void {
    this.razonSocial.set(fila?.nombre ?? '');
    this.abreviatura.set(fila?.abreviatura ?? '');
    this.ruc.set(fila?.ruc ?? '');
    this.esMatriz.set(fila?.esMatriz ?? false);
    this.perteneceHolding.set(fila?.perteneceHolding ?? true);
    this.aplicaSiga.set(fila?.aplicaSiga ?? true);
    this.aplicaSap.set(fila?.aplicaSap ?? false);
    this.mostrarEnInicio.set(fila?.mostrarEnInicio ?? false);
    this.ordenInicio.set(fila?.ordenInicio ?? 0);
  }

  protected datosDelFormulario(): DatosEmpresa {
    return {
      razonSocial: this.razonSocial(),
      abreviatura: this.abreviatura(),
      ruc: this.ruc().trim() || null,
      perteneceHolding: this.perteneceHolding(),
      esMatriz: this.perteneceHolding() && this.esMatriz(),
      aplicaSiga: this.perteneceHolding() && this.aplicaSiga(),
      aplicaSap: this.perteneceHolding() && this.aplicaSap(),
      mostrarEnInicio: this.perteneceHolding() && this.mostrarEnInicio(),
      ordenInicio: Number(this.ordenInicio()) || 0,
    };
  }
}
