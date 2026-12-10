import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCamera,
  lucideCheck,
  lucideCloudOff,
  lucidePrinter,
  lucideRefreshCw,
  lucideSave,
  lucideSend,
  lucideSignature,
  lucideWrench,
  lucideX,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { FirmaCanvas } from '../../actas/firma-canvas';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { CATEGORIAS_FOTO } from '../../compartido/fotos-con-categoria';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { ColaSinConexion } from '../../nucleo/cola-sin-conexion';
import { PedidoPendiente } from '../../nucleo/cola-sin-conexion.modelo';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SesionService } from '../../nucleo/sesion.service';
import {
  API_MANTENIMIENTOS,
  DetalleInforme,
  ESTADOS_INFORME,
  EvidenciaInforme,
  OpcionesMantenimiento,
  TIPOS_MANTENIMIENTO,
  fueEnviado,
  nombreDeClave,
} from './mantenimientos.modelo';
import { VisorDocumento } from '../../compartido/visor-documento';
import { TomarFoto } from '../../compartido/tomar-foto';
import { SelectorBuscable } from '../../compartido/selector-buscable';

type Dialogo = 'firmar' | 'rechazar' | 'subir';

/** Límite del navegador (como las evidencias del equipo): el servidor revisa el contenido */
const MAXIMO_MB = 8;
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
/** Copia del catálogo de tareas para llenar el informe sin conexión */
const LECTURA_OPCIONES = 'mantenimientos:opciones';

/** Una foto sacada sin conexión, guardada en el dispositivo hasta subirla */
interface FotoPendiente {
  id: string;
  url: string;
  categoria: string;
  notas: string | null;
  error: string | null;
}

/**
 * Informe de mantenimiento de un equipo: el técnico lo llena (tareas, diagnóstico, acciones, fotos)
 * y lo envía a firma; el cliente lo firma o lo rechaza con motivo. Enviado, tiene PDF y firmas.
 *
 * Sin conexión, el técnico puede seguir llenándolo y sacar fotos: se guardan en el dispositivo
 * ({@link ColaSinConexion}) y se envían solas al volver la red (enviar a firma, no: eso lo decide él). Un
 * informe que ya se abrió en el dispositivo se puede ver sin red (la última copia leída).
 */
@Component({
  selector: 'nx-informe-mantenimiento',
  imports: [SelectorBuscable, TomarFoto, VisorDocumento, RouterLink, Ver, DatePipe, FormsModule, NgIcon, FirmaCanvas, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports],
  providers: [
    provideIcons({ lucideCamera, lucideCheck, lucideCloudOff, lucidePrinter, lucideRefreshCw, lucideSave, lucideSend, lucideSignature, lucideWrench, lucideX }),
  ],
  templateUrl: './informe-mantenimiento.html',
})
export class InformeMantenimiento {
  /** El documento abierto en el visor (sin abrir otra pestaña) */
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);

  /** De la ruta /inventario/mantenimientos/informes/:id */
  readonly id = input.required<string>();

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly cola = inject(ColaSinConexion);

  protected readonly estados = ESTADOS_INFORME;
  protected readonly tipos = TIPOS_MANTENIMIENTO;
  protected readonly categorias = CATEGORIAS_FOTO;
  protected readonly listaCategorias = Object.entries(CATEGORIAS_FOTO);
  protected readonly maximoMb = MAXIMO_MB;

  readonly informe = signal<DetalleInforme | null>(null);
  readonly error = signal<string | null>(null);
  /** Catálogo de tareas y tipos */
  readonly opciones = signal<OpcionesMantenimiento | null>(null);

  // Formulario del técnico (aparte del informe: subir una foto no pisa lo que aún no se guardó)
  readonly tipo = signal('PREVENTIVO');
  readonly tareas = signal<Record<string, boolean>>({});
  readonly descripcion = signal('');
  readonly accionesRealizadas = signal('');
  readonly repuestosUtilizados = signal('');
  readonly proximoMantenimiento = signal('');

  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  // Diálogos
  readonly dialogo = signal<Dialogo | null>(null);
  readonly firma = signal<string | null>(null);
  observaciones = '';
  motivo = '';
  readonly ampliada = signal<EvidenciaInforme | null>(null);
  readonly elegidas = signal<File[]>([]);
  categoria = 'FRONTAL';
  notas = '';

  readonly enviado = computed(() => {
    const informe = this.informe();
    return informe ? fueEnviado(informe.estado) : false;
  });

  /** Las tareas a mostrar: las del catálogo y las que trae el informe, con su nombre */
  readonly listaTareas = computed(() => {
    const catalogo = this.opciones()?.tareas ?? [];
    const conocidas = new Set(catalogo.map((t) => t.clave));
    const delInforme = Object.keys(this.informe()?.tareas ?? {})
      .filter((clave) => !conocidas.has(clave))
      .map((clave) => ({ clave, nombre: nombreDeClave(clave) }));

    return [...catalogo, ...delInforme];
  });

  readonly tareasHechas = computed(() => this.listaTareas().filter((t) => this.informe()?.tareas[t.clave]));

  // ── Sin conexión

  /** Los pedidos de este informe guardados en el dispositivo */
  private readonly grupo = computed(() => `informe-mantenimiento:${this.id()}`);
  readonly pendientes = computed(() => this.cola.pendientesDe(this.grupo()));
  readonly porEnviar = computed(() => this.pendientes().filter((p) => p.error === null));
  /** El formulario guardado en el dispositivo, si el servidor lo rechazó (las fotos rechazadas se ven en la galería) */
  readonly formularioRechazado = computed(() => this.pendientes().find((p) => p.error !== null && p.cuerpo.tipo === 'json') ?? null);
  readonly fotosPendientes = computed<FotoPendiente[]>(() =>
    this.pendientes()
      .filter((p) => p.cuerpo.tipo === 'formulario')
      .map((p) => {
        const campos = p.cuerpo.tipo === 'formulario' ? p.cuerpo.campos : [];
        const texto = (nombre: string): string | null => {
          const campo = campos.find((c) => c.nombre === nombre);
          return campo && 'valor' in campo ? campo.valor : null;
        };
        const archivo = campos.find((c) => 'archivo' in c);
        return {
          id: p.id,
          url: archivo && 'archivo' in archivo ? this.urlLocal(p.id, archivo.archivo) : '',
          categoria: texto('categoria') ?? '',
          notas: texto('notas'),
          error: p.error,
        };
      }),
  );
  /** Cuándo se guardó la copia que se está viendo (sin conexión), o null si viene del servidor */
  readonly copiaDel = signal<number | null>(null);
  private readonly urlsLocales = new Map<string, string>();

  readonly tiposDisponibles = computed(() => this.opciones()?.tipos ?? Object.entries(TIPOS_MANTENIMIENTO).map(([valor, nombre]) => ({ valor, nombre })));

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.cargar(id));
    });

    // Al volver la conexión, lo guardado se envía solo: el informe abierto muestra lo que respondió el servidor
    this.cola.enviados.pipe(takeUntilDestroyed()).subscribe(({ pedido, respuesta }) => {
      if (pedido.grupo === this.grupo() && respuesta && typeof respuesta === 'object') {
        this.recibir(respuesta as DetalleInforme);
      }
    });
    inject(DestroyRef).onDestroy(() => this.urlsLocales.forEach((url) => URL.revokeObjectURL(url)));
  }

  // ── Direcciones que no pasan por ApiService (llevan la base de la API a mano)

  urlPdf(): string {
    return `${this.apiUrl}${this.ruta()}/pdf`;
  }

  urlEvidencia(evidenciaId: number): string {
    return `${this.apiUrl}${this.ruta()}/evidencias/${evidenciaId}/imagen`;
  }

  urlFirma(quien: 'tecnico' | 'cliente'): string {
    return `${this.apiUrl}${this.ruta()}/firmas/${quien}/imagen`;
  }

  /** Une los textos que tienen valor: "Lima · OSF" */
  unir(partes: (string | null | undefined)[]): string {
    return partes.filter(Boolean).join(' · ');
  }

  error422(campo: string): string | undefined {
    return this.errores()[campo];
  }

  alternarTarea(clave: string): void {
    this.tareas.update((tareas) => ({ ...tareas, [clave]: !tareas[clave] }));
  }

  // ── Técnico

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      if (!this.cola.enLinea()) {
        await this.guardarEnDispositivo();
        return;
      }
      await this.guardarFormulario();
      avisos.exito('Informe guardado.');
    } catch (error) {
      if (ColaSinConexion.sinConexion(error)) {
        await this.guardarEnDispositivo().catch((e) => avisos.error(e));
      } else {
        this.mostrarError(error);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  /** Sin conexión: el formulario queda en el dispositivo (reemplaza lo guardado antes) y se envía al volver la red */
  private async guardarEnDispositivo(): Promise<void> {
    await this.cola.encolar({
      grupo: this.grupo(),
      clave: `${this.grupo()}:guardar`,
      descripcion: `Informe ${this.nombreInforme()}`,
      metodo: 'PUT',
      ruta: this.ruta(),
      cuerpo: { tipo: 'json', datos: this.cuerpoFormulario() },
    });
    avisos.info('Guardado en este dispositivo · se enviará al volver la conexión.');
  }

  async enviarAFirma(): Promise<void> {
    const informe = this.informe()!;
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Enviar a firma',
      mensaje: informe.cliente
        ? `Se guardará el informe y se enviará a ${informe.cliente.nombre} para que lo revise y lo firme. Mientras tanto no podrás cambiarlo.`
        : 'El equipo no tiene un usuario asignado: el informe quedará cerrado solo con tu firma. Ya no podrás cambiarlo.',
      textoConfirmar: 'Enviar',
    });
    if (!confirmado || !(await this.listoParaEnviar())) {
      return;
    }

    this.guardando.set(true);
    this.errores.set({});
    try {
      await this.guardarFormulario();
      const enviado = await this.http.post<DetalleInforme>(`${this.ruta()}/enviar`, {});
      this.recibir(enviado);
      avisos.exito(enviado.estado === 'SIN_FIRMA' ? `Informe ${enviado.codigo ?? ''} cerrado.` : `Informe ${enviado.codigo ?? ''} enviado a firma.`);
    } catch (error) {
      this.mostrarError(error);
    } finally {
      this.guardando.set(false);
    }
  }

  /** Enviar a firma pide conexión y que ya se haya subido lo guardado en el dispositivo (las fotos) */
  private async listoParaEnviar(): Promise<boolean> {
    if (!this.cola.enLinea()) {
      avisos.error(new ErrorApi(0, 'Para enviar a firma necesitas conexión. Guarda el informe: se enviará al volver la red.'));
      return false;
    }
    if (this.porEnviar().some((p) => p.cuerpo.tipo === 'formulario')) {
      await this.cola.sincronizar();
      if (this.porEnviar().some((p) => p.cuerpo.tipo === 'formulario')) {
        avisos.error(new ErrorApi(0, 'Aún falta subir las fotos guardadas en este dispositivo. Inténtalo de nuevo en un momento.'));
        return false;
      }
    }

    return true;
  }

  private cuerpoFormulario(): Record<string, unknown> {
    return {
      tipo: this.tipo(),
      tareas: this.tareas(),
      descripcion: this.descripcion().trim(),
      accionesRealizadas: this.accionesRealizadas().trim(),
      repuestosUtilizados: this.repuestosUtilizados().trim(),
      proximoMantenimiento: this.proximoMantenimiento() || null,
    };
  }

  private async guardarFormulario(): Promise<void> {
    this.recibir(await this.http.put<DetalleInforme>(this.ruta(), this.cuerpoFormulario()));
    // Lo que había quedado guardado en el dispositivo ya no hace falta: se guardó algo más nuevo
    const anterior = this.pendientes().find((p) => p.clave === `${this.grupo()}:guardar`);
    if (anterior) {
      await this.cola.descartar(anterior.id);
    }
  }

  // ── Evidencias

  abrirSubida(): void {
    this.elegidas.set([]);
    this.errores.set({});
    this.categoria = 'FRONTAL';
    this.notas = '';
    this.dialogo.set('subir');
  }

  elegir(entrada: HTMLInputElement): void {
    this.validarYElegir(Array.from(entrada.files ?? []));
  }

  /** La foto tomada con la cámara se suma a las elegidas */
  agregarFoto(foto: File): void {
    this.validarYElegir([...this.elegidas(), foto]);
  }

  protected nombresElegidas(): string {
    return this.elegidas().map((archivo) => archivo.name).join(', ');
  }

  private validarYElegir(archivos: File[]): void {
    const invalida = archivos.find((a) => (a.type && !TIPOS_FOTO.includes(a.type)) || a.size > MAXIMO_MB * 1024 * 1024);
    if (invalida) {
      this.errores.set({ archivo: `${invalida.name}: debe ser JPG, PNG, WEBP o HEIC de hasta ${MAXIMO_MB} MB.` });
      this.elegidas.set([]);
    } else {
      this.errores.set({});
      this.elegidas.set(archivos);
    }
  }

  async subir(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    let subidas = 0;
    const archivos = this.elegidas();
    try {
      for (const archivo of archivos) {
        if (!this.cola.enLinea()) {
          break;
        }
        const datos = new FormData();
        datos.append('archivo', archivo);
        datos.append('categoria', this.categoria);
        if (this.notas.trim()) {
          datos.append('notas', this.notas.trim());
        }
        // Solo se actualiza el informe (las fotos); el formulario queda como está
        this.recibir(await this.http.post<DetalleInforme>(`${this.ruta()}/evidencias`, datos));
        subidas++;
      }
      if (subidas < archivos.length) {
        await this.guardarFotosEnDispositivo(archivos.slice(subidas));
      } else {
        avisos.exito(subidas === 1 ? 'Foto subida.' : `${subidas} fotos subidas.`);
      }
      this.guardando.set(false);
      this.dialogo.set(null);
    } catch (error) {
      if (ColaSinConexion.sinConexion(error)) {
        // Se cortó la conexión a medio subir: lo que falta queda en el dispositivo
        await this.guardarFotosEnDispositivo(archivos.slice(subidas)).catch((e) => avisos.error(e));
        this.guardando.set(false);
        this.dialogo.set(null);
        return;
      }
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  private async guardarFotosEnDispositivo(archivos: File[]): Promise<void> {
    for (const archivo of archivos) {
      await this.cola.encolar({
        grupo: this.grupo(),
        clave: null,
        descripcion: `Informe ${this.nombreInforme()} (foto)`,
        metodo: 'POST',
        ruta: `${this.ruta()}/evidencias`,
        cuerpo: {
          tipo: 'formulario',
          campos: [
            { nombre: 'archivo', archivo, nombreArchivo: archivo.name || 'foto.jpg' },
            { nombre: 'categoria', valor: this.categoria },
            ...(this.notas.trim() ? [{ nombre: 'notas', valor: this.notas.trim() }] : []),
          ],
        },
      });
    }
    avisos.info(
      archivos.length === 1
        ? 'Foto guardada en este dispositivo · se enviará al volver la conexión.'
        : `${archivos.length} fotos guardadas en este dispositivo · se enviarán al volver la conexión.`,
    );
  }

  /** Quita una foto o un cambio guardado en el dispositivo que aún no se envió */
  async descartarPendiente(id: string, que: string): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Descartar',
      mensaje: `Se borrará ${que} guardado en este dispositivo; no se enviará.`,
      textoConfirmar: 'Descartar',
      peligroso: true,
    });
    if (confirmado) {
      await this.cola.descartar(id);
      const url = this.urlsLocales.get(id);
      if (url) {
        URL.revokeObjectURL(url);
        this.urlsLocales.delete(id);
      }
    }
  }

  async reintentarPendiente(pedido: PedidoPendiente): Promise<void> {
    await this.cola.reintentar(pedido.id);
  }

  async quitarEvidencia(evidencia: EvidenciaInforme): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Quitar foto',
      mensaje: `Se borrará la foto "${CATEGORIAS_FOTO[evidencia.categoria] ?? evidencia.categoria}" del informe.`,
      textoConfirmar: 'Quitar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    try {
      this.recibir(await this.http.delete<DetalleInforme>(`${this.ruta()}/evidencias/${evidencia.id}`));
      avisos.exito('Foto quitada.');
    } catch (error) {
      avisos.error(error);
    }
  }

  // ── Cliente

  abrir(dialogo: 'firmar' | 'rechazar'): void {
    this.errores.set({});
    this.firma.set(null);
    this.observaciones = '';
    this.motivo = '';
    this.dialogo.set(dialogo);
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.dialogo.set(null);
    }
  }

  async firmar(): Promise<void> {
    if (!this.firma()) {
      return;
    }
    await this.enviarDialogo(async () => {
      this.recibir(await this.http.post<DetalleInforme>(`${this.ruta()}/firmar`, { firma: this.firma(), observaciones: this.observaciones.trim() || null }));
      avisos.exito('Informe firmado.');
    });
  }

  async rechazar(): Promise<void> {
    await this.enviarDialogo(async () => {
      this.recibir(await this.http.post<DetalleInforme>(`${this.ruta()}/rechazar`, { motivo: this.motivo.trim() }));
      avisos.exito('Informe rechazado. El técnico verá tu motivo.');
    });
  }

  /** Envía un diálogo: los errores 422 quedan en el formulario; el resto, en un aviso */
  private async enviarDialogo(accion: () => Promise<void>): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      await accion();
      this.guardando.set(false);
      this.dialogo.set(null);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  private mostrarError(error: unknown): void {
    const errorApi = ErrorApi.desde(error);
    if (errorApi.estado === 422) {
      this.errores.set(errorApi.errores);
    }
    avisos.error(errorApi);
  }

  private ruta(): string {
    return `${API_MANTENIMIENTOS}/informes/${encodeURIComponent(this.id())}`;
  }

  private async cargar(id: string): Promise<void> {
    this.informe.set(null);
    this.error.set(null);
    this.dialogo.set(null);
    this.errores.set({});
    this.copiaDel.set(null);
    await this.cola.preparada();
    try {
      const informe = await this.http.get<DetalleInforme>(`${API_MANTENIMIENTOS}/informes/${encodeURIComponent(id)}`);
      this.recibir(informe);
      this.llenarFormulario(informe);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      // Sin conexión: la última copia que se leyó en este dispositivo
      const copia = ColaSinConexion.sinConexion(error) ? await this.cola.leerLectura<DetalleInforme>(this.claveLectura(id)) : null;
      if (copia) {
        this.informe.set(copia.valor);
        this.copiaDel.set(copia.guardadoEn);
        this.llenarFormulario(copia.valor);
      } else {
        this.error.set(
          errorApi.estado === 404
            ? 'El informe no existe.'
            : errorApi.estado === 403
              ? 'No tienes permiso para ver este informe.'
              : errorApi.estado === 0
                ? 'Sin conexión. Este informe no se abrió antes en este dispositivo: ábrelo cuando tengas red para poder verlo sin conexión.'
                : errorApi.message,
        );
        return;
      }
    }

    // El catálogo de tareas (con sus nombres) lo puede leer cualquiera con sesión, también el cliente
    if (!this.opciones()) {
      this.http.get<OpcionesMantenimiento>(`${API_MANTENIMIENTOS}/opciones`).then(
        (opciones) => {
          this.opciones.set(opciones);
          void this.cola.guardarLectura(LECTURA_OPCIONES, opciones);
        },
        async () => this.opciones.set((await this.cola.leerLectura<OpcionesMantenimiento>(LECTURA_OPCIONES))?.valor ?? null),
      );
    }
  }

  /** Lo que respondió el servidor: se muestra y se guarda la copia para verlo sin conexión */
  private recibir(informe: DetalleInforme): void {
    this.informe.set(informe);
    this.copiaDel.set(null);
    void this.cola.guardarLectura(this.claveLectura(String(informe.id)), informe);
  }

  private claveLectura(id: string): string {
    return `informe-mantenimiento:${id}`;
  }

  private nombreInforme(): string {
    const informe = this.informe();
    return informe?.codigo ?? informe?.equipo.etiqueta ?? `#${this.id()}`;
  }

  /** Dirección local (blob:) de una foto guardada en el dispositivo; se libera al salir de la pantalla */
  private urlLocal(id: string, archivo: Blob): string {
    let url = this.urlsLocales.get(id);
    if (!url) {
      url = URL.createObjectURL(archivo);
      this.urlsLocales.set(id, url);
    }
    return url;
  }

  private llenarFormulario(informe: DetalleInforme): void {
    this.tipo.set(informe.tipo);
    this.tareas.set({ ...informe.tareas });
    this.descripcion.set(informe.descripcion ?? '');
    this.accionesRealizadas.set(informe.accionesRealizadas ?? '');
    this.repuestosUtilizados.set(informe.repuestosUtilizados ?? '');
    this.proximoMantenimiento.set(informe.proximoMantenimiento ?? '');

    // Lo que el técnico guardó sin conexión y aún no se envió manda sobre lo del servidor
    const guardado = this.pendientes().find((p) => p.clave === `${this.grupo()}:guardar`);
    if (guardado && guardado.cuerpo.tipo === 'json') {
      const datos = guardado.cuerpo.datos as Record<string, unknown>;
      this.tipo.set(String(datos['tipo'] ?? informe.tipo));
      this.tareas.set({ ...((datos['tareas'] as Record<string, boolean> | undefined) ?? informe.tareas) });
      this.descripcion.set(String(datos['descripcion'] ?? ''));
      this.accionesRealizadas.set(String(datos['accionesRealizadas'] ?? ''));
      this.repuestosUtilizados.set(String(datos['repuestosUtilizados'] ?? ''));
      this.proximoMantenimiento.set(String(datos['proximoMantenimiento'] ?? ''));
    }
  }
}
