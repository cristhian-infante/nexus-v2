import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideEllipsis, lucideMapPin, lucidePencil, lucidePower, lucideTrash2, lucideX } from '@ng-icons/lucide';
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
import { avisos } from '../../nucleo/avisos';
import { ErrorApi } from '../../nucleo/api.service';

/** Un lugar dentro de la sede (oficina, almacén, sala) donde están los equipos fijos */
export interface Ubicacion {
  id: number;
  sedeId: number;
  sede: string;
  nombre: string;
  equipos: number;
}

export interface SedeFila {
  id: number;
  nombre: string;
  localidad: string | null;
  pais: string | null;
  /** La que sale en la firma de correo de quienes trabajan aquí (puede tener dos líneas) */
  direccion: string | null;
  estado: boolean;
  equipos: number;
  personas: number;
  actualizadoEn: string | null;
}

interface DatosSede {
  nombre: string;
  localidad: string | null;
  pais: string | null;
  direccion: string | null;
}

/** Sedes: oficinas y plantas donde están los equipos y las personas. Se desactivan, no se borran. */
@Component({
  selector: 'nx-sedes',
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
  providers: [provideIcons({ lucideCheck, lucideEllipsis, lucideMapPin, lucidePencil, lucidePower, lucideTrash2, lucideX })],
  templateUrl: './sedes.html',
})
export class Sedes extends PantallaCatalogo<SedeFila, DatosSede> {
  protected readonly api = '/api/inventario/sedes';
  protected readonly permisos = 'inventario.sedes';
  protected readonly singular = 'sede';
  protected override readonly femenino = true;

  readonly nombre = signal('');
  readonly localidad = signal('');
  readonly pais = signal('Perú');
  readonly direccion = signal('');

  protected llenarFormulario(fila: SedeFila | null): void {
    this.nombre.set(fila?.nombre ?? '');
    this.localidad.set(fila?.localidad ?? '');
    this.pais.set(fila?.pais ?? 'Perú');
    this.direccion.set(fila?.direccion ?? '');
  }

  protected datosDelFormulario(): DatosSede {
    return {
      nombre: this.nombre(),
      localidad: this.localidad().trim() || null,
      pais: this.pais().trim() || null,
      direccion: this.direccion().trim() || null,
    };
  }

  /** La sede cuyas ubicaciones se están viendo */
  readonly sedeDeUbicaciones = signal<SedeFila | null>(null);
  readonly ubicaciones = signal<Ubicacion[]>([]);
  readonly cargandoUbicaciones = signal(false);
  readonly nuevaUbicacion = signal('');
  readonly errorUbicacion = signal<string | null>(null);
  /** La ubicación que se está renombrando, con su nombre nuevo */
  readonly renombrando = signal<{ id: number; nombre: string } | null>(null);

  async abrirUbicaciones(sede: SedeFila): Promise<void> {
    this.sedeDeUbicaciones.set(sede);
    this.nuevaUbicacion.set('');
    this.errorUbicacion.set(null);
    this.renombrando.set(null);
    await this.cargarUbicaciones();
  }

  cerrarUbicaciones(): void {
    this.sedeDeUbicaciones.set(null);
  }

  private async cargarUbicaciones(): Promise<void> {
    const sede = this.sedeDeUbicaciones();
    if (!sede) {
      return;
    }
    this.cargandoUbicaciones.set(true);
    try {
      this.ubicaciones.set(await this.http.get<Ubicacion[]>('/api/inventario/ubicaciones', { sedeId: sede.id }));
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargandoUbicaciones.set(false);
    }
  }

  async agregarUbicacion(): Promise<void> {
    const sede = this.sedeDeUbicaciones();
    if (!sede) {
      return;
    }
    this.errorUbicacion.set(null);
    try {
      await this.http.post('/api/inventario/ubicaciones', { sedeId: sede.id, nombre: this.nuevaUbicacion() });
      this.nuevaUbicacion.set('');
      await this.cargarUbicaciones();
    } catch (error) {
      this.errorUbicacion.set(this.mensajeDe(error));
    }
  }

  async guardarNombre(): Promise<void> {
    const cambio = this.renombrando();
    if (!cambio) {
      return;
    }
    this.errorUbicacion.set(null);
    try {
      await this.http.put(`/api/inventario/ubicaciones/${cambio.id}`, { nombre: cambio.nombre });
      this.renombrando.set(null);
      await this.cargarUbicaciones();
    } catch (error) {
      this.errorUbicacion.set(this.mensajeDe(error));
    }
  }

  async eliminarUbicacion(ubicacion: Ubicacion): Promise<void> {
    this.errorUbicacion.set(null);
    try {
      await this.http.delete(`/api/inventario/ubicaciones/${ubicacion.id}`);
      avisos.exito('Ubicación eliminada.');
      await this.cargarUbicaciones();
    } catch (error) {
      this.errorUbicacion.set(this.mensajeDe(error));
    }
  }

  private mensajeDe(error: unknown): string {
    const errorApi = ErrorApi.desde(error);
    const campos = Object.values(errorApi.errores);

    return campos.length ? campos[0] : errorApi.message;
  }
}
