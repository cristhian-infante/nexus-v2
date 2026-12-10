import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucideImage, lucideImagePlus, lucidePencil, lucidePower, lucideTrash2 } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ConfirmacionService } from '../compartido/confirmacion';
import { ListadoServidor } from '../compartido/listado';
import { OrdenColumna } from '../compartido/orden-columna';
import { Paginacion } from '../compartido/paginacion';
import { FilaPapelera } from '../inventario/catalogos/pantalla-catalogo';
import { PapeleraCatalogo } from '../inventario/catalogos/papelera-catalogo';
import { ApiService, ErrorApi, Pagina } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { CONFIGURACION } from '../nucleo/configuracion';
import { SesionService } from '../nucleo/sesion.service';
import {
  ARQUITECTURAS,
  CICLOS_VIDA,
  CRITICIDADES,
  FilaSoftware,
  INFRAESTRUCTURAS,
  MECANISMOS_DESPLIEGUE,
  SlugSoftware,
  TIPOS_APLICACION,
  TIPOS_SOFTWARE,
  etiquetaDe,
} from './software.modelo';
import { SelectorBuscable } from '../compartido/selector-buscable';
import { conservarEnUrl } from '../compartido/listado-en-url';

/** Lo que se envía al guardar */
interface DatosSoftware {
  nombre: string;
  version: string;
  fabricante: string;
  arquitectura: string;
  descripcion: string;
  requiereLicencia: boolean;
  esAntivirus: boolean;
  criticidad: string;
  tipoAplicacion: string;
  cicloVida: string;
  stackFront: string;
  stackBack: string;
  stackDb: string;
  infraestructura: string;
  mecanismoDespliegue: string;
  repositorioUrl: string;
}

const VACIO: DatosSoftware = {
  nombre: '',
  version: '',
  fabricante: '',
  arquitectura: '',
  descripcion: '',
  requiereLicencia: false,
  esAntivirus: false,
  criticidad: '',
  tipoAplicacion: '',
  cicloVida: '',
  stackFront: '',
  stackBack: '',
  stackDb: '',
  infraestructura: '',
  mecanismoDespliegue: '',
  repositorioUrl: '',
};

/**
 * Sistemas operativos o aplicaciones (/software/{slug}): listado con búsqueda (también ?busqueda=
 * desde Calidad de datos), diálogo de crear/editar, activar/desactivar y papelera. El tipo sale de
 * la ruta (data.slug o el parámetro :slug) y define los permisos inventario.{slug}.*
 */
@Component({
  selector: 'nx-catalogo-software',
  imports: [
    SelectorBuscable,
    FormsModule,
    DatePipe,
    NgTemplateOutlet,
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    Paginacion,
    PapeleraCatalogo,
    OrdenColumna,
    NgIcon,
    HlmDropdownMenuImports,
  ],
  providers: [provideIcons({ lucideEllipsis, lucideImage, lucideImagePlus, lucidePencil, lucidePower, lucideTrash2 })],
  templateUrl: './catalogo-software.html',
})
export class CatalogoSoftware implements OnInit {
  private readonly ruta = inject(ActivatedRoute);
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  readonly slug: SlugSoftware = (this.ruta.snapshot.data['slug'] ?? this.ruta.snapshot.paramMap.get('slug')) === 'aplicaciones' ? 'aplicaciones' : 'sistemas-operativos';
  readonly tipo = TIPOS_SOFTWARE[this.slug];
  readonly esAplicacion = this.slug === 'aplicaciones';
  private readonly api = `/api/software/${this.slug}`;

  readonly arquitecturas = ARQUITECTURAS;
  readonly criticidades = CRITICIDADES;
  readonly tiposAplicacion = TIPOS_APLICACION;
  readonly ciclosVida = CICLOS_VIDA;
  readonly infraestructuras = INFRAESTRUCTURAS;
  readonly despliegues = MECANISMOS_DESPLIEGUE;
  readonly etiqueta = etiquetaDe;

  readonly listado = new ListadoServidor<FilaSoftware>((busqueda, pagina, orden) => this.http.get<Pagina<FilaSoftware>>(this.api, { busqueda, pagina, orden }));

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado);
  }
  readonly papelera = new ListadoServidor<FilaPapelera>((busqueda, pagina) =>
    this.http.get<Pagina<FilaPapelera>>(`${this.api}/papelera`, { busqueda, pagina }),
  );
  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);

  /** Diálogo: null cerrado, 'nuevo' o la fila que se edita */
  readonly editando = signal<FilaSoftware | 'nuevo' | null>(null);
  readonly datos = signal<DatosSoftware>({ ...VACIO });
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly titulo = computed(() => (this.editando() === 'nuevo' ? `${this.tipo.nuevo} ${this.tipo.singular}` : `Editar ${this.tipo.singular}`));
  /** La aplicación que se edita, con su imagen al día (la imagen se sube o se quita al momento, no al guardar) */
  readonly filaEditada = signal<FilaSoftware | null>(null);
  readonly subiendoImagen = signal(false);
  /** La imagen elegida al registrar la aplicación: se sube apenas se guarda */
  readonly imagenPendiente = signal<File | null>(null);
  readonly vistaPrevia = signal<string | null>(null);
  readonly nombreMostrar = computed(() => `${this.datos().nombre} ${this.datos().version}`.replace(/\s+/g, ' ').trim());

  ngOnInit(): void {
    const busqueda = this.ruta.snapshot.queryParamMap.get('busqueda');
    if (busqueda) {
      this.listado.busqueda.set(busqueda);
    }
    this.listado.cargar(1);
    this.contarPapelera();
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`inventario.${this.slug}.${accion}`);
  }

  actual(): ListadoServidor<FilaSoftware> | ListadoServidor<FilaPapelera> {
    return this.verPapelera() ? this.papelera : this.listado;
  }

  alternarPapelera(): void {
    this.verPapelera.update((ver) => !ver);
    this.actual().cargar(1);
  }

  abrir(fila: FilaSoftware | null): void {
    this.errores.set({});
    this.filaEditada.set(fila);
    this.elegirImagenPendiente(null);
    this.datos.set(
      fila
        ? {
            nombre: fila.nombre,
            version: fila.version ?? '',
            fabricante: fila.fabricante ?? '',
            arquitectura: fila.arquitectura ?? '',
            descripcion: fila.descripcion ?? '',
            requiereLicencia: fila.requiereLicencia,
            esAntivirus: fila.esAntivirus,
            criticidad: fila.criticidad ?? '',
            tipoAplicacion: fila.tipoAplicacion ?? '',
            cicloVida: fila.cicloVida ?? '',
            stackFront: fila.stackFront ?? '',
            stackBack: fila.stackBack ?? '',
            stackDb: fila.stackDb ?? '',
            infraestructura: fila.infraestructura ?? '',
            mecanismoDespliegue: fila.mecanismoDespliegue ?? '',
            repositorioUrl: fila.repositorioUrl ?? '',
          }
        : { ...VACIO },
    );
    this.editando.set(fila ?? 'nuevo');
  }

  cerrar(): void {
    this.editando.set(null);
  }

  cambiar<K extends keyof DatosSoftware>(campo: K, valor: DatosSoftware[K]): void {
    this.datos.update((datos) => ({ ...datos, [campo]: valor }));
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }

    this.guardando.set(true);
    this.errores.set({});
    try {
      const fila =
        editando === 'nuevo'
          ? await this.http.post<FilaSoftware>(this.api, this.datos())
          : await this.http.put<FilaSoftware>(`${this.api}/${editando.id}`, this.datos());
      const imagen = this.imagenPendiente();
      if (editando === 'nuevo' && imagen) {
        await this.subirImagenCreada(fila, imagen);
      }
      avisos.exito(editando === 'nuevo' ? `"${fila.nombre}" se registró correctamente.` : `"${fila.nombre}" se actualizó correctamente.`);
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

  async cambiarEstado(fila: FilaSoftware): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${this.api}/${fila.id}/estado`), fila.estado ? `"${fila.nombre}" se desactivó.` : `"${fila.nombre}" se activó.`);
  }

  async eliminar(fila: FilaSoftware): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${this.tipo.singular}`,
      mensaje: `"${fila.nombreMostrar}" se enviará a la papelera. Podrás restaurarlo después.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${this.api}/${fila.id}`), `"${fila.nombre}" se envió a la papelera.`);
    }
  }

  async restaurar(fila: FilaPapelera): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${this.api}/${fila.id}/restaurar`), `"${fila.nombre}" se restauró correctamente.`);
  }

  async eliminarDefinitivo(fila: FilaPapelera): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar para siempre',
      mensaje: `"${fila.nombre}" se borrará definitivamente. No se puede deshacer.`,
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    });
    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${this.api}/${fila.id}/definitivo`), `"${fila.nombre}" se eliminó permanentemente.`);
    }
  }

  /** La imagen de la aplicación (lleva la fecha del último cambio para que el navegador no muestre una vieja) */
  urlImagen(fila: FilaSoftware): string {
    return `${this.apiUrl}${this.api}/${fila.id}/imagen?v=${encodeURIComponent(fila.actualizadoEn ?? '')}`;
  }

  /** Al registrar: la imagen se guarda con la aplicación */
  elegirImagenPendiente(archivo: File | null): void {
    const anterior = this.vistaPrevia();
    if (anterior) {
      URL.revokeObjectURL(anterior);
    }
    this.imagenPendiente.set(archivo);
    this.vistaPrevia.set(archivo ? URL.createObjectURL(archivo) : null);
  }

  async subirImagen(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    const fila = this.filaEditada();
    if (archivo && !fila) {
      this.elegirImagenPendiente(archivo);
    } else if (archivo && fila) {
      await this.cambiarImagen(() => this.http.post<FilaSoftware>(`${this.api}/${fila.id}/imagen`, this.envioImagen(archivo)));
    }
  }

  async quitarImagen(): Promise<void> {
    const fila = this.filaEditada();
    if (fila) {
      await this.cambiarImagen(() => this.http.delete<FilaSoftware>(`${this.api}/${fila.id}/imagen`));
    }
  }

  private envioImagen(archivo: File): FormData {
    const envio = new FormData();
    envio.append('imagen', archivo);

    return envio;
  }

  /** La aplicación ya quedó registrada: si la imagen falla (formato, tamaño) se avisa, pero se puede subir otra al editarla */
  private async subirImagenCreada(fila: FilaSoftware, archivo: File): Promise<void> {
    try {
      await this.http.post<FilaSoftware>(`${this.api}/${fila.id}/imagen`, this.envioImagen(archivo));
    } catch (error) {
      this.avisarErrorImagen(error);
    }
    this.elegirImagenPendiente(null);
  }

  /** Sin aviso de éxito: la imagen se ve cambiar en la misma ventana (el aviso es al guardar); los errores sí */
  private async cambiarImagen(pedido: () => Promise<FilaSoftware>): Promise<void> {
    this.subiendoImagen.set(true);
    try {
      this.filaEditada.set(await pedido());
      await this.listado.cargar();
    } catch (error) {
      this.avisarErrorImagen(error);
    } finally {
      this.subiendoImagen.set(false);
    }
  }

  /** El motivo exacto (formato, tamaño) viene en el campo "imagen" */
  private avisarErrorImagen(error: unknown): void {
    const errorApi = ErrorApi.desde(error);
    avisos.error(errorApi.errores['imagen'] ? new ErrorApi(errorApi.estado, errorApi.errores['imagen']) : errorApi);
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  private async ejecutar(accion: () => Promise<unknown>, mensaje: string): Promise<void> {
    try {
      await accion();
      avisos.exito(mensaje);
      await Promise.all([this.actual().cargar(), this.contarPapelera()]);
    } catch (error) {
      avisos.error(error);
    }
  }

  private async contarPapelera(): Promise<void> {
    if (this.puede('ver-papelera')) {
      this.enPapelera.set((await this.http.get<{ total: number }>(`${this.api}/papelera/total`)).total);
    }
  }
}
