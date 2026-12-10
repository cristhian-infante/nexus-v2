import { EscanerQr } from '../../compartido/escaner-qr';
import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBox,
  lucideCopyPlus,
  lucideEllipsis,
  lucideEye,
  lucideFileSpreadsheet,
  lucideHeadphones,
  lucideKeyboard,
  lucideLaptop,
  lucideMonitor,
  lucideMouse,
  lucidePencil,
  lucidePlus,
  lucidePrinter,
  lucideRotateCcw,
  lucideRouter,
  lucideScanLine,
  lucideServer,
  lucideSmartphone,
  lucideTablet,
  lucideTrash2,
  lucideTv,
  lucideUndo2,
  lucideArrowRightLeft,
  lucideMapPin,
  lucideBadgeDollarSign,
  lucideRefreshCw,
  lucideWrench,
  lucideShieldCheck,
  lucideUserPlus,
  lucideInfo,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { AsignarEnModal } from '../asignaciones/asignar-en-modal';
import { DevolverEnModal } from '../asignaciones/devolver-en-modal';
import { CorregirAsignacion, TransferirAsignacion } from '../asignaciones/transferir-y-corregir';
import { FiltroMultiple, OpcionFiltro } from '../../compartido/filtro-multiple';
import { PanelFiltros } from '../../compartido/panel-filtros';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SesionService } from '../../nucleo/sesion.service';
import {
  ESTADOS,
  EstadoEquipo,
  FacetasEquipo,
  FilaEquipo,
  OpcionesEquipo,
  iconoDelTipo,
} from './equipos.modelo';
import { ImprimirEtiquetas } from './imprimir-etiquetas';
import { CambiarUbicacion } from './cambiar-ubicacion';
import { VenderEquipo } from './vender-equipo';
import { CambiarEstado } from './cambiar-estado';
import { DarDeBaja } from '../bajas/dar-de-baja';
import { conservarEnUrl } from '../../compartido/listado-en-url';

interface FilaPapeleraEquipo {
  id: number;
  nombre: string;
  tipo: string | null;
  serie: string | null;
  eliminadoEn: string;
  eliminadoPor: string | null;
}

const API = '/api/inventario/equipos';

/** Listado de equipos con búsqueda y filtros de selección múltiple (como v1), y su papelera. */
@Component({
  selector: 'nx-equipos',
  imports: [
    RouterLink,
    DatePipe,
    NgIcon,
    AsignarEnModal,
    DevolverEnModal,
    TransferirAsignacion,
    CorregirAsignacion,
    CambiarUbicacion,
    VenderEquipo,
    CambiarEstado,
    DarDeBaja,
    HlmTableImports,
    HlmButtonImports,
    HlmInputImports,
    Paginacion,
    FiltroMultiple,
    PanelFiltros,
    ImprimirEtiquetas,
    EscanerQr,
    OrdenColumna,
    HlmDropdownMenuImports,
  ],
  providers: [
    provideIcons({
      lucideBox,
      lucideCopyPlus,
      lucideEllipsis,
      lucideEye,
      lucideFileSpreadsheet,
      lucideHeadphones,
      lucideKeyboard,
      lucideLaptop,
      lucideMonitor,
      lucideMouse,
      lucidePencil,
      lucidePlus,
      lucidePrinter,
      lucideRotateCcw,
      lucideRouter,
      lucideScanLine,
      lucideServer,
      lucideSmartphone,
      lucideTablet,
      lucideTrash2,
      lucideTv,
      lucideUndo2,
      lucideArrowRightLeft,
      lucideMapPin,
      lucideBadgeDollarSign,
      lucideRefreshCw,
      lucideWrench,
      lucideShieldCheck,
      lucideUserPlus,
      lucideInfo,
    }),
  ],
  templateUrl: './equipos.html',
})
export class Equipos implements OnInit {
  /** "Reservado: Para el ingreso de Ana Ruiz · por Cristhian Infante el 25/11/2026" */
  textoMotivo(
    estado: string,
    m: { motivo: string | null; por: string | null; desde: string | null },
  ): string {
    const nombre = (this.estados as Record<string, { nombre: string }>)[estado]?.nombre ?? estado;
    const cuando = m.desde
      ? new Date(m.desde).toLocaleDateString('es-PE', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : null;
    const quien = [m.por ? 'por ' + m.por : null, cuando ? 'el ' + cuando : null]
      .filter(Boolean)
      .join(' ');
    return `${nombre}: ${m.motivo?.trim() || 'sin motivo registrado'}${quien ? ' · ' + quien : ''}`;
  }

  /** En una pantalla táctil no hay "pasar el mouse": al tocar el ícono se muestra el motivo */
  avisarMotivo(
    estado: string,
    m: { motivo: string | null; por: string | null; desde: string | null },
  ): void {
    avisos.info(this.textoMotivo(estado, m));
  }

  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  protected readonly estados = ESTADOS;
  protected readonly iconoDelTipo = iconoDelTipo;
  readonly opciones = signal<OpcionesEquipo | null>(null);

  // Filtros (ids como texto, igual que los manda la URL)
  readonly tipos = signal<string[]>([]);
  readonly fabricantesElegidos = signal<string[]>([]);
  readonly modelosElegidos = signal<string[]>([]);
  readonly empresas = signal<string[]>([]);
  readonly sedes = signal<string[]>([]);
  readonly estadosElegidos = signal<string[]>([]);
  readonly modalidades = signal<string[]>([]);

  readonly hayFiltros = computed(() =>
    [
      this.tipos(),
      this.fabricantesElegidos(),
      this.modelosElegidos(),
      this.empresas(),
      this.sedes(),
      this.estadosElegidos(),
      this.modalidades(),
    ].some((filtro) => filtro.length > 0),
  );

  /** Búsqueda y filtros actuales, como los recibe la API (listado, Excel y etiquetas) */
  readonly filtros = computed<Record<string, string>>(() => ({
    busqueda: this.listado.busqueda(),
    tipoActivoId: this.tipos().join(','),
    fabricanteId: this.fabricantesElegidos().join(','),
    modeloId: this.modelosElegidos().join(','),
    empresaId: this.empresas().join(','),
    sedeId: this.sedes().join(','),
    estado: this.estadosElegidos().join(','),
    modalidad: this.modalidades().join(','),
  }));

  readonly listado: ListadoServidor<FilaEquipo> = new ListadoServidor<FilaEquipo>(
    (busqueda, pagina, orden) =>
      this.http.get<Pagina<FilaEquipo>>(API, { ...this.filtros(), busqueda, pagina, orden }),
  );

  /** Descarga directa (GET con la sesión): el navegador guarda el archivo */
  readonly urlExcel = computed(() => {
    const parametros = new URLSearchParams(
      Object.entries(this.filtros()).filter(([, valor]) => valor !== ''),
    );
    const consulta = parametros.toString();

    return `${this.apiUrl}${API}/exportar${consulta ? '?' + consulta : ''}`;
  });
  readonly imprimiendoEtiquetas = signal(false);

  // ── Equipos marcados para imprimir solo sus etiquetas (por etiqueta: se conservan al paginar y filtrar)
  readonly marcados = signal<Set<string>>(new Set());
  readonly paginaMarcada = computed(
    () =>
      this.listado.filas().length > 0 &&
      this.listado.filas().every((e) => this.marcados().has(e.etiqueta)),
  );
  readonly algunoDeLaPagina = computed(() =>
    this.listado.filas().some((e) => this.marcados().has(e.etiqueta)),
  );
  /** Las primeras etiquetas marcadas, para la franja */
  readonly resumenMarcados = computed(() => {
    const lista = [...this.marcados()];
    return lista.slice(0, 6).join(', ') + (lista.length > 6 ? ` y ${lista.length - 6} más` : '');
  });
  /** Con equipos marcados se imprimen esos; si no, todos los del listado con sus filtros */
  readonly parametrosEtiquetas = computed<Record<string, string>>(() =>
    this.marcados().size > 0 ? { equipos: [...this.marcados()].join(',') } : this.filtros(),
  );
  readonly textoEtiquetas = computed(() =>
    this.marcados().size > 0
      ? `Imprimir las etiquetas de los ${this.marcados().size} equipos marcados`
      : `Imprimir etiquetas de ${this.listado.total()} equipos`,
  );

  quitarMarcados(): void {
    this.marcados.set(new Set());
  }

  alternarMarcado(etiqueta: string): void {
    this.marcados.update((actuales) => {
      const nuevos = new Set(actuales);
      nuevos.has(etiqueta) ? nuevos.delete(etiqueta) : nuevos.add(etiqueta);
      return nuevos;
    });
  }

  alternarPagina(): void {
    const marcar = !this.paginaMarcada();
    this.marcados.update((actuales) => {
      const nuevos = new Set(actuales);
      this.listado
        .filas()
        .forEach((e) => (marcar ? nuevos.add(e.etiqueta) : nuevos.delete(e.etiqueta)));
      return nuevos;
    });
  }
  readonly escaneando = signal(false);
  /** El equipo que se transfiere a otra persona desde el listado */
  readonly transfiriendo = signal<FilaEquipo | null>(null);
  /** El equipo que se asigna en el modal, sin salir de la lista */
  readonly asignando = signal<FilaEquipo | null>(null);
  /** El equipo cuya devolución se registra en el modal, sin salir de la lista */
  readonly devolviendo = signal<FilaEquipo | null>(null);
  /** El equipo asignado sin persona (vino así de la lista de Microsoft) al que se le pone quién lo tiene */
  readonly poniendoACargo = signal<FilaEquipo | null>(null);
  /** El equipo fijo al que se le cambia la sede o el lugar desde el listado */
  readonly ubicando = signal<FilaEquipo | null>(null);
  /** El equipo disponible que se vende desde el listado */
  readonly vendiendo = signal<FilaEquipo | null>(null);
  /** El equipo al que se le cambia el estado (inoperativo, en reparación…) desde el listado */
  readonly cambiandoEstado = signal<FilaEquipo | null>(null);
  /** El que se da de baja (pasar a inactivo con permiso de baja lleva su informe) */
  readonly dandoDeBaja = signal<FilaEquipo | null>(null);
  private readonly router = inject(Router);

  /** La etiqueta leída del QR abre la ficha del equipo (como v1) */
  abrirEscaneado(etiqueta: string): void {
    this.router.navigate(['/inventario/equipos', etiqueta]);
  }
  readonly papelera = new ListadoServidor<FilaPapeleraEquipo>((busqueda, pagina) =>
    this.http.get<Pagina<FilaPapeleraEquipo>>(`${API}/papelera`, { busqueda, pagina }),
  );

  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);
  /** Equipos con la MAC incompleta o repetida (aviso que lleva a la revisión de MAC) */
  readonly macPorCorregir = signal(0);

  /** Cuántos equipos hay por opción de cada filtro con la búsqueda y los demás filtros; null hasta que llegan */
  readonly facetas = signal<FacetasEquipo | null>(null);
  private pedidoDeFacetas = 0;

  // ── Opciones de los filtros, en cascada: cada filtro solo ofrece lo que tiene equipos con los demás filtros
  //    (al elegir "Impresora", Fabricante solo muestra los fabricantes de impresoras), con la cantidad al lado
  readonly opcionesTipos = computed(() =>
    this.conFacetas(
      (this.opciones()?.tiposActivo ?? []).map((t) => ({
        valor: String(t.id),
        etiqueta: t.nombre,
      })),
      'tipos',
      this.tipos(),
    ),
  );
  readonly opcionesFabricantes = computed(() =>
    this.conFacetas(
      (this.opciones()?.fabricantes ?? []).map((f) => ({
        valor: String(f.id),
        etiqueta: f.nombre,
      })),
      'fabricantes',
      this.fabricantesElegidos(),
    ),
  );
  readonly opcionesModelos = computed(() =>
    this.conFacetas(
      (this.opciones()?.modelos ?? []).map((m) => ({ valor: String(m.id), etiqueta: m.nombre })),
      'modelos',
      this.modelosElegidos(),
    ),
  );
  readonly opcionesEmpresas = computed(() =>
    this.conFacetas(
      (this.opciones()?.empresas ?? []).map((e) => ({ valor: String(e.id), etiqueta: e.nombre })),
      'empresas',
      this.empresas(),
    ),
  );
  readonly opcionesSedes = computed(() =>
    this.conFacetas(
      (this.opciones()?.sedes ?? []).map((s) => ({ valor: String(s.id), etiqueta: s.nombre })),
      'sedes',
      this.sedes(),
    ),
  );
  readonly opcionesEstados = computed(() =>
    this.conFacetas(
      (Object.keys(ESTADOS) as EstadoEquipo[]).map((estado) => ({
        valor: estado,
        etiqueta: ESTADOS[estado].nombre,
      })),
      'estados',
      this.estadosElegidos(),
    ),
  );
  readonly opcionesModalidad = computed(() =>
    this.conFacetas(
      [
        { valor: 'COMPRA', etiqueta: 'Compra' },
        { valor: 'ALQUILER', etiqueta: 'Alquiler' },
        { valor: 'SIN_REGISTRO', etiqueta: 'Sin registro de compra' },
      ],
      'modalidades',
      this.modalidades(),
    ),
  );

  /** Deja las opciones con equipos (y las ya elegidas, para poder quitarlas) y les pone su cantidad */
  private conFacetas(
    opciones: OpcionFiltro[],
    faceta: keyof FacetasEquipo,
    elegidas: string[],
  ): OpcionFiltro[] {
    const cantidades = this.facetas()?.[faceta];
    if (!cantidades) {
      return opciones;
    }

    return opciones
      .map((opcion) => ({ ...opcion, cantidad: cantidades[opcion.valor] ?? 0 }))
      .filter((opcion) => opcion.cantidad > 0 || elegidas.includes(opcion.valor));
  }

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, {
      tipoActivoId: this.tipos,
      fabricanteId: this.fabricantesElegidos,
      modeloId: this.modelosElegidos,
      empresaId: this.empresas,
      sedeId: this.sedes,
      estado: this.estadosElegidos,
      modalidad: this.modalidades,
    });

    // Cualquier cambio de filtro vuelve a la página 1
    effect(() => {
      this.tipos();
      this.fabricantesElegidos();
      this.modelosElegidos();
      this.empresas();
      this.sedes();
      this.estadosElegidos();
      this.modalidades();
      untracked(() => this.listado.cargar(1));
    });

    // Las opciones de los filtros se recalculan con cada búsqueda o filtro, cuando se deja de escribir
    // (una respuesta vieja se descarta)
    effect((alLimpiar) => {
      const filtros = this.filtros();
      const espera = setTimeout(() => {
        const pedido = ++this.pedidoDeFacetas;
        void this.http
          .get<FacetasEquipo>(`${API}/facetas`, filtros)
          .then((facetas) => pedido === this.pedidoDeFacetas && this.facetas.set(facetas))
          .catch(() => undefined);
      }, 250);
      alLimpiar(() => clearTimeout(espera));
    });
  }

  ngOnInit(): void {
    this.http
      .get<OpcionesEquipo>(`${API}/opciones`, { incluirInactivos: true })
      .then((opciones) => this.opciones.set(opciones));
    this.contarPapelera();
    if (this.puede('editar')) {
      this.http
        .get<{ total: number }>(`${API}/revision-mac/total`)
        .then(({ total }) => this.macPorCorregir.set(total));
    }
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`inventario.equipos.${accion}`);
  }

  /** Permiso de otro módulo (asignar o devolver desde el menú de la fila) */
  puedeEn(permiso: string): boolean {
    return this.sesion.puede(permiso);
  }

  /** Asignar: solo si está libre (disponible o reservado), como en la ficha */
  sePuedeAsignar(equipo: FilaEquipo): boolean {
    return !equipo.asignacionId && ['DISPONIBLE', 'RESERVADO', 'ASIGNADO'].includes(equipo.estado);
  }

  async eliminar(equipo: FilaEquipo): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${equipo.etiqueta}`,
      mensaje: 'El equipo se enviará a la papelera. Podrás restaurarlo después.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    try {
      await this.http.delete(`${API}/${encodeURIComponent(equipo.etiqueta)}`);
      avisos.exito(`Equipo ${equipo.etiqueta} eliminado.`);
      await Promise.all([this.listado.refrescar(), this.contarPapelera()]);
    } catch (error) {
      avisos.error(error);
    }
  }

  limpiarFiltros(): void {
    this.tipos.set([]);
    this.fabricantesElegidos.set([]);
    this.modelosElegidos.set([]);
    this.empresas.set([]);
    this.sedes.set([]);
    this.estadosElegidos.set([]);
    this.modalidades.set([]);
  }

  alternarPapelera(): void {
    this.verPapelera.update((ver) => !ver);
    (this.verPapelera() ? this.papelera : this.listado).cargar(1);
  }

  async restaurar(fila: FilaPapeleraEquipo): Promise<void> {
    await this.ejecutar(
      () => this.http.patch(`${API}/papelera/${fila.id}/restaurar`),
      `Equipo ${fila.nombre} restaurado.`,
    );
  }

  async eliminarDefinitivo(fila: FilaPapeleraEquipo): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar para siempre',
      mensaje: `${fila.nombre} se borrará definitivamente con sus evidencias, checklist e historial. Sus asignaciones quedarán sin equipo. No se puede deshacer.`,
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    });

    if (confirmado) {
      await this.ejecutar(
        () => this.http.delete(`${API}/papelera/${fila.id}`),
        `Equipo ${fila.nombre} eliminado permanentemente.`,
      );
    }
  }

  private async ejecutar(accion: () => Promise<unknown>, mensaje: string): Promise<void> {
    try {
      await accion();
      avisos.exito(mensaje);
      await Promise.all([this.papelera.cargar(), this.contarPapelera()]);
    } catch (error) {
      avisos.error(error);
    }
  }

  private async contarPapelera(): Promise<void> {
    if (this.puede('ver-papelera')) {
      this.enPapelera.set((await this.http.get<{ total: number }>(`${API}/papelera/total`)).total);
    }
  }
}
