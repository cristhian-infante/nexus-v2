import { Directive, OnInit, computed, inject, signal } from '@angular/core';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ListadoServidor } from '../../compartido/listado';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';

/** Fila de la papelera de un catálogo */
export interface FilaPapelera {
  id: number;
  nombre: string;
  eliminadoEn: string;
  eliminadoPor: string | null;
}

/**
 * Lo común a las pantallas de catálogo (tipos de activo, fabricantes, modelos): listado con
 * búsqueda y paginación, diálogo de crear/editar con errores por campo, activar/desactivar,
 * papelera, restaurar y eliminar definitivo. Los permisos son los de v1: inventario.{recurso}.*
 */
@Directive()
export abstract class PantallaCatalogo<Fila extends { id: number; nombre: string; estado: boolean }, Datos> implements OnInit {
  /** Ruta de la API, por ejemplo "/api/inventario/tipo-activos" */
  protected abstract readonly api: string;
  /** Prefijo de permisos, por ejemplo "inventario.tipo-activos" */
  protected abstract readonly permisos: string;
  /** "tipo de activo", "fabricante"… para los mensajes */
  protected abstract readonly singular: string;
  /** Para los mensajes: "Empresa creada" (femenino) o "Fabricante creado" */
  protected readonly femenino: boolean = false;

  protected readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly listado = new ListadoServidor<Fila>((busqueda, pagina, orden) => this.http.get<Pagina<Fila>>(this.api, { busqueda, pagina, orden }));
  readonly papelera = new ListadoServidor<FilaPapelera>((busqueda, pagina) =>
    this.http.get<Pagina<FilaPapelera>>(`${this.api}/papelera`, { busqueda, pagina }),
  );

  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);

  /** Diálogo de crear/editar: null cerrado, 'nuevo' o la fila que se edita */
  readonly editando = signal<Fila | 'nuevo' | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  readonly titulo = computed(() => (this.editando() === 'nuevo' ? `${this.femenino ? 'Nueva' : 'Nuevo'} ${this.singular}` : `Editar ${this.singular}`));

  ngOnInit(): void {
    this.listado.cargar(1);
    this.contarPapelera();
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`${this.permisos}.${accion}`);
  }

  /** Llena el formulario con la fila (o lo deja vacío para crear). */
  protected abstract llenarFormulario(fila: Fila | null): void;

  /** Lo que se envía a la API desde el formulario. */
  protected abstract datosDelFormulario(): Datos;

  /** Lo que se hace con lo recién creado antes de cerrar (por ejemplo, subir la foto elegida al crearlo) */
  protected async despuesDeCrear(_creado: Fila): Promise<void> {
    return;
  }

  abrir(fila: Fila | null): void {
    this.errores.set({});
    this.llenarFormulario(fila);
    this.editando.set(fila ?? 'nuevo');
  }

  cerrar(): void {
    this.editando.set(null);
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }

    this.guardando.set(true);
    this.errores.set({});

    try {
      if (editando === 'nuevo') {
        await this.despuesDeCrear(await this.http.post<Fila>(this.api, this.datosDelFormulario()));
        avisos.exito(`${this.mayuscula(this.singular)} ${this.genero('creado')} exitosamente.`);
      } else {
        await this.http.put(`${this.api}/${editando.id}`, this.datosDelFormulario());
        avisos.exito(`${this.mayuscula(this.singular)} ${this.genero('actualizado')} exitosamente.`);
      }

      this.cerrar();
      await this.listado.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  async cambiarEstado(fila: Fila): Promise<void> {
    try {
      await this.http.patch(`${this.api}/${fila.id}/estado`);
      avisos.exito(`${this.mayuscula(this.singular)} ${this.genero(fila.estado ? 'desactivado' : 'activado')}.`);
      await this.listado.cargar();
    } catch (error) {
      avisos.error(error);
    }
  }

  async eliminar(fila: Fila): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${this.singular}`,
      mensaje: `"${fila.nombre}" se enviará a la papelera. Podrás restaurarlo después.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${this.api}/${fila.id}`), `${this.mayuscula(this.singular)} eliminado exitosamente.`);
    }
  }

  /**
   * Para siempre (sin papelera), solo si nada lo usa: si algo lo usa, el backend dice qué y cuántos.
   *
   * @param queLoImpide "tiene equipos, personas ni solicitudes": se lee tras "Solo se puede si no"
   */
  async eliminarSiNadaLoUsa(fila: Fila, queLoImpide: string): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${this.singular}`,
      mensaje: `"${fila.nombre}" se eliminará para siempre. Solo se puede si no ${queLoImpide}; si no, desactíval${this.femenino ? 'a' : 'o'}.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${this.api}/${fila.id}`), `${this.mayuscula(this.singular)} ${this.genero('eliminado')}.`);
    }
  }

  async restaurar(fila: FilaPapelera): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${this.api}/${fila.id}/restaurar`), `${this.mayuscula(this.singular)} restaurado exitosamente.`);
  }

  async eliminarDefinitivo(fila: FilaPapelera): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar para siempre',
      mensaje: `"${fila.nombre}" se borrará definitivamente, junto con lo que dependa de él. No se puede deshacer.`,
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    });

    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${this.api}/${fila.id}/definitivo`), `${this.mayuscula(this.singular)} eliminado permanentemente.`);
    }
  }

  alternarPapelera(): void {
    this.verPapelera.update((ver) => !ver);
    (this.verPapelera() ? this.papelera : this.listado).cargar(1);
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  private async ejecutar(accion: () => Promise<unknown>, mensaje: string): Promise<void> {
    try {
      await accion();
      avisos.exito(mensaje);
      await Promise.all([this.verPapelera() ? this.papelera.cargar() : this.listado.cargar(), this.contarPapelera()]);
    } catch (error) {
      avisos.error(error);
    }
  }

  private async contarPapelera(): Promise<void> {
    if (this.puede('ver-papelera')) {
      const { total } = await this.http.get<{ total: number }>(`${this.api}/papelera/total`);
      this.enPapelera.set(total);
    }
  }

  /** "creado" → "creada" en los catálogos de nombre femenino */
  private genero(participio: string): string {
    return this.femenino ? participio.replace(/o$/, 'a') : participio;
  }

  private mayuscula(texto: string): string {
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }
}
