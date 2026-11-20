import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideEllipsis,
  lucideImagePlus,
  lucidePencil,
  lucidePower,
  lucideTrash2,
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
import { CONFIGURACION } from '../../nucleo/configuracion';
import { ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

export interface OperadorFila {
  id: number;
  nombre: string;
  ruc: string | null;
  estado: boolean;
  planes: number;
  lineas: number;
  actualizadoEn: string | null;
  /** Su logo (Claro, Movistar…); null si no tiene */
  logoUrl: string | null;
}

/** Opción de un operador activo para los formularios */
export interface Operador {
  id: number;
  nombre: string;
}

interface DatosOperador {
  nombre: string;
  ruc: string | null;
}

/** Operadores de telefonía (ENTEL, CLARO…): dueños de los planes y contratos de las líneas. Se desactivan, no se borran. */
@Component({
  selector: 'nx-operadores',
  imports: [
    FormsModule,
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
  ],
  providers: [
    provideIcons({ lucideEllipsis, lucideImagePlus, lucidePencil, lucidePower, lucideTrash2 }),
  ],
  templateUrl: './operadores.html',
})
export class Operadores extends PantallaCatalogo<OperadorFila, DatosOperador> {
  protected readonly api = '/api/inventario/operadores';
  protected readonly permisos = 'inventario.operadores';
  protected readonly singular = 'operador';

  readonly nombre = signal('');
  readonly ruc = signal('');
  /** El operador que se edita, con su logo al día (el logo se sube o se quita al momento) */
  readonly operadorEditado = signal<OperadorFila | null>(null);
  /** El logo elegido al crear: se sube apenas se guarda */
  readonly logoPendiente = signal<File | null>(null);
  readonly vistaPrevia = signal<string | null>(null);
  readonly subiendoLogo = signal(false);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  protected llenarFormulario(fila: OperadorFila | null): void {
    this.nombre.set(fila?.nombre ?? '');
    this.ruc.set(fila?.ruc ?? '');
    this.operadorEditado.set(fila);
    this.elegirLogoPendiente(null);
  }

  urlLogo(fila: OperadorFila | null): string | null {
    return fila?.logoUrl ? this.apiUrl + fila.logoUrl : null;
  }

  elegirLogoPendiente(archivo: File | null): void {
    const anterior = this.vistaPrevia();
    if (anterior) {
      URL.revokeObjectURL(anterior);
    }
    this.logoPendiente.set(archivo);
    this.vistaPrevia.set(archivo ? URL.createObjectURL(archivo) : null);
  }

  /** Al crear se guarda para después; al editar se sube al momento */
  async elegirLogo(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    const operador = this.operadorEditado();
    if (!archivo) {
      return;
    }
    if (!operador) {
      this.elegirLogoPendiente(archivo);
      return;
    }
    await this.subirLogo(operador.id, archivo);
  }

  async quitarLogo(): Promise<void> {
    const operador = this.operadorEditado();
    if (!operador) {
      return;
    }
    try {
      const { logoUrl } = await this.http.delete<{ logoUrl: string | null }>(
        `${this.api}/${operador.id}/logo`,
      );
      this.operadorEditado.set({ ...operador, logoUrl });
      await this.listado.refrescar();
    } catch (error) {
      avisos.error(error);
    }
  }

  protected override async despuesDeCrear(creado: OperadorFila): Promise<void> {
    const logo = this.logoPendiente();
    if (logo && creado?.id) {
      await this.subirLogo(creado.id, logo);
    }
    this.elegirLogoPendiente(null);
  }

  private async subirLogo(id: number, archivo: File): Promise<void> {
    const envio = new FormData();
    envio.append('logo', archivo);
    this.subiendoLogo.set(true);
    try {
      const { logoUrl } = await this.http.post<{ logoUrl: string | null }>(
        `${this.api}/${id}/logo`,
        envio,
      );
      const operador = this.operadorEditado();
      if (operador?.id === id) {
        this.operadorEditado.set({ ...operador, logoUrl });
      }
      await this.listado.refrescar();
    } catch (error) {
      const api = ErrorApi.desde(error);
      avisos.error(api.errores['logo'] ? new ErrorApi(api.estado, api.errores['logo']) : api);
    } finally {
      this.subiendoLogo.set(false);
    }
  }

  protected datosDelFormulario(): DatosOperador {
    return { nombre: this.nombre(), ruc: this.ruc().trim() || null };
  }
}
