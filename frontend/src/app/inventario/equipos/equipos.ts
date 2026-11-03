import { EscanerQr } from '../../compartido/escaner-qr';
import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBox,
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
  lucideUserPlus,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { FiltroMultiple, OpcionFiltro } from '../../compartido/filtro-multiple';
import { PanelFiltros } from '../../compartido/panel-filtros';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SesionService } from '../../nucleo/sesion.service';
import { ESTADOS, EstadoEquipo, FilaEquipo, OpcionesEquipo, iconoDelTipo } from './equipos.modelo';
import { ImprimirEtiquetas } from './imprimir-etiquetas';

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
  imports: [RouterLink, DatePipe, NgIcon, HlmTableImports, HlmButtonImports, HlmInputImports, Paginacion, FiltroMultiple, PanelFiltros, ImprimirEtiquetas, EscanerQr, OrdenColumna, HlmDropdownMenuImports],
  providers: [
    provideIcons({
      lucideBox,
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
      lucideUserPlus,
    }),
  ],
  templateUrl: './equipos.html',
})
export class Equipos implements OnInit {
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
    [this.tipos(), this.fabricantesElegidos(), this.modelosElegidos(), this.empresas(), this.sedes(), this.estadosElegidos(), this.modalidades()].some(
      (filtro) => filtro.length > 0,
    ),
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

  readonly listado: ListadoServidor<FilaEquipo> = new ListadoServidor<FilaEquipo>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaEquipo>>(API, { ...this.filtros(), busqueda, pagina, orden }),
  );

  /** Descarga directa (GET con la sesión): el navegador guarda el archivo */
  readonly urlExcel = computed(() => {
    const parametros = new URLSearchParams(Object.entries(this.filtros()).filter(([, valor]) => valor !== ''));
    const consulta = parametros.toString();

    return `${this.apiUrl}${API}/exportar${consulta ? '?' + consulta : ''}`;
  });
  readonly imprimiendoEtiquetas = signal(false);
  readonly escaneando = signal(false);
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

  // ── Opciones de los filtros: fabricantes según los tipos elegidos; modelos según tipos y fabricantes (como v1)
  readonly opcionesTipos = computed<OpcionFiltro[]>(() => (this.opciones()?.tiposActivo ?? []).map((t) => ({ valor: String(t.id), etiqueta: t.nombre })));
  readonly opcionesFabricantes = computed<OpcionFiltro[]>(() => {
    const tipos = this.tipos().map(Number);

    return (this.opciones()?.fabricantes ?? [])
      .filter((f) => tipos.length === 0 || f.tipoActivoIds.some((id) => tipos.includes(id)))
      .map((f) => ({ valor: String(f.id), etiqueta: f.nombre }));
  });
  readonly opcionesModelos = computed<OpcionFiltro[]>(() => {
    const tipos = this.tipos().map(Number);
    const fabricantes = this.fabricantesElegidos().map(Number);

    return (this.opciones()?.modelos ?? [])
      .filter((m) => (tipos.length === 0 || tipos.includes(m.tipoActivoId)) && (fabricantes.length === 0 || fabricantes.includes(m.fabricanteId)))
      .map((m) => ({ valor: String(m.id), etiqueta: m.nombre }));
  });
  readonly opcionesEmpresas = computed<OpcionFiltro[]>(() => (this.opciones()?.empresas ?? []).map((e) => ({ valor: String(e.id), etiqueta: e.nombre })));
  readonly opcionesSedes = computed<OpcionFiltro[]>(() => (this.opciones()?.sedes ?? []).map((s) => ({ valor: String(s.id), etiqueta: s.nombre })));
  readonly opcionesEstados: OpcionFiltro[] = (Object.keys(ESTADOS) as EstadoEquipo[]).map((estado) => ({ valor: estado, etiqueta: ESTADOS[estado].nombre }));
  readonly opcionesModalidad: OpcionFiltro[] = [
    { valor: 'COMPRA', etiqueta: 'Compra' },
    { valor: 'ALQUILER', etiqueta: 'Alquiler' },
    { valor: 'SIN_REGISTRO', etiqueta: 'Sin registro de compra' },
  ];

  constructor() {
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
  }

  ngOnInit(): void {
    this.http.get<OpcionesEquipo>(`${API}/opciones`, { incluirInactivos: true }).then((opciones) => this.opciones.set(opciones));
    this.contarPapelera();
    if (this.puede('editar')) {
      this.http.get<{ total: number }>(`${API}/revision-mac/total`).then(({ total }) => this.macPorCorregir.set(total));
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
    return !equipo.asignacionId && (equipo.estado === 'DISPONIBLE' || equipo.estado === 'RESERVADO');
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
    await this.ejecutar(() => this.http.patch(`${API}/papelera/${fila.id}/restaurar`), `Equipo ${fila.nombre} restaurado.`);
  }

  async eliminarDefinitivo(fila: FilaPapeleraEquipo): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar para siempre',
      mensaje: `${fila.nombre} se borrará definitivamente con sus evidencias, checklist e historial. Sus asignaciones quedarán sin equipo. No se puede deshacer.`,
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    });

    if (confirmado) {
      await this.ejecutar(() => this.http.delete(`${API}/papelera/${fila.id}`), `Equipo ${fila.nombre} eliminado permanentemente.`);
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
