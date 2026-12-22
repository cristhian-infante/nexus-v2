import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeftRight,
  lucideEllipsis,
  lucideFileSpreadsheet,
  lucideHistory,
  lucidePencil,
  lucidePower,
  lucideTrash2,
  lucideUndo2,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SesionService } from '../../nucleo/sesion.service';
import { ahoraLocal } from '../asignaciones/asignaciones.modelo';
import { OpcionesLineas, diasHasta } from '../catalogos/contratos-linea';
import { simboloMoneda } from '../catalogos/planes-linea';
import {
  ESTADOS_LINEA,
  ESTADOS_MANUALES,
  EstadoLinea,
  HistorialLinea,
  Linea,
  MOTIVOS_DEVOLUCION_LINEA,
  numeroLegible,
} from './lineas.modelo';
import { conservarEnUrl } from '../../compartido/listado-en-url';

/**
 * Líneas móviles: quién tiene cada una, en qué equipo está su chip, su plan y su contrato. Se registran aquí y se
 * asignan con el celular (en "Asignar equipo") o solas ("solo chip").
 */
@Component({
  selector: 'nx-lineas',
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    Ver,
    HlmTableImports,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    HlmDropdownMenuImports,
    NgIcon,
    Paginacion,
    OrdenColumna,
    SelectorBuscable,
    BuscarPersona,
  ],
  providers: [
    provideIcons({
      lucideArrowLeftRight,
      lucideEllipsis,
      lucideFileSpreadsheet,
      lucideHistory,
      lucidePencil,
      lucidePower,
      lucideTrash2,
      lucideUndo2,
    }),
  ],
  templateUrl: './lineas.html',
})
export class Lineas implements OnInit {
  /** /inventario/lineas/:id (desde la auditoría): abre su historial */
  readonly id = input<string>();

  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly estados = ESTADOS_LINEA;
  protected readonly estadosManuales = ESTADOS_MANUALES;
  protected readonly todosLosEstados: EstadoLinea[] = [
    'DISPONIBLE',
    'ASIGNADA',
    'RESERVADA',
    'POR_TRASLADAR',
    'SUSPENDIDA',
    'BAJA',
  ];
  protected readonly estadosIniciales: EstadoLinea[] = [
    'DISPONIBLE',
    'POR_TRASLADAR',
    'SUSPENDIDA',
  ];
  protected readonly motivos = MOTIVOS_DEVOLUCION_LINEA;
  protected readonly motivosDevolucion = [
    'CESE',
    'CAMBIO_DE_LINEA',
    'TRASLADO',
    'PORTABILIDAD',
    'OTRO',
  ];
  protected readonly simbolo = simboloMoneda;
  protected readonly legible = numeroLegible;
  protected readonly diasHasta = diasHasta;

  readonly opciones = signal<OpcionesLineas | null>(null);
  readonly filtroOperador = signal<number | null>(null);
  readonly filtroEmpresa = signal<number | null>(null);
  readonly filtroEstado = signal<string>('');

  readonly listado = new ListadoServidor<Linea>((busqueda, pagina, orden) =>
    this.http.get<Pagina<Linea>>('/api/inventario/lineas', {
      busqueda,
      pagina,
      orden,
      operadorId: this.filtroOperador() ?? undefined,
      empresaId: this.filtroEmpresa() ?? undefined,
      estado: this.filtroEstado() || undefined,
    }),
  );

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, { estado: this.filtroEstado });
  }

  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;

  /** El Excel con todas las líneas de la búsqueda y los filtros de ahora */
  readonly urlExcel = computed(() => {
    const filtros: Record<string, string> = {
      busqueda: this.listado.busqueda(),
      operadorId: this.filtroOperador()?.toString() ?? '',
      empresaId: this.filtroEmpresa()?.toString() ?? '',
      estado: this.filtroEstado(),
    };
    const consulta = new URLSearchParams(
      Object.entries(filtros).filter(([, valor]) => valor !== ''),
    ).toString();

    return `${this.apiUrl}/api/inventario/lineas/exportar${consulta ? '?' + consulta : ''}`;
  });

  // ── Registrar / editar ──
  readonly editando = signal<Linea | 'nueva' | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly numero = signal('');
  readonly operadorId = signal<number | null>(null);
  readonly planId = signal<number | null>(null);
  readonly aplicaDescuento = signal(false);
  readonly contratoId = signal<number | null>(null);
  readonly empresaId = signal<number | null>(null);
  readonly estadoInicial = signal<EstadoLinea>('DISPONIBLE');
  readonly iccid = signal('');
  readonly equipoEtiqueta = signal('');
  readonly fechaActivacion = signal('');
  readonly observaciones = signal('');

  readonly planesDelOperador = computed(() =>
    (this.opciones()?.planes ?? []).filter((p) => p.operadorId === this.operadorId()),
  );
  readonly contratosDelOperador = computed(() =>
    (this.opciones()?.contratos ?? []).filter((c) => c.operadorId === this.operadorId()),
  );
  readonly planElegido = computed(
    () => this.planesDelOperador().find((p) => p.id === this.planId()) ?? null,
  );

  // ── Historial ──
  readonly historialDe = signal<Linea | null>(null);
  readonly historial = signal<HistorialLinea[]>([]);

  // ── Asignar solo chip / devolver ──
  readonly asignando = signal<Linea | null>(null);
  readonly persona = signal<PersonaEncontrada | null>(null);
  readonly fechaAsignacion = signal(ahoraLocal());
  readonly motivoForzar = signal('');
  readonly notasAsignacion = signal('');
  readonly devolviendo = signal<Linea | null>(null);
  readonly fechaDevolucion = signal(ahoraLocal());
  readonly motivoDevolucion = signal('OTRO');
  readonly notasDevolucion = signal('');

  async ngOnInit(): Promise<void> {
    this.listado.cargar(1);
    try {
      this.opciones.set(await this.http.get<OpcionesLineas>('/api/inventario/lineas/opciones'));
      const id = Number(this.id());
      if (id) {
        await this.verHistorial(id);
      }
    } catch (error) {
      avisos.error(error);
    }
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`inventario.lineas.${accion}`);
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  filtrar(filtro: 'operador' | 'empresa' | 'estado', valor: string): void {
    if (filtro === 'operador') {
      this.filtroOperador.set(valor ? Number(valor) : null);
    } else if (filtro === 'empresa') {
      this.filtroEmpresa.set(valor ? Number(valor) : null);
    } else {
      this.filtroEstado.set(valor);
    }
    this.listado.cargar(1);
  }

  // ── Registrar / editar ──

  abrir(linea: Linea | null): void {
    this.errores.set({});
    this.numero.set(linea?.numero ?? '');
    this.operadorId.set(linea?.operadorId ?? null);
    this.planId.set(linea?.planId ?? null);
    this.aplicaDescuento.set(linea?.aplicaDescuento ?? false);
    this.contratoId.set(linea?.contratoId ?? null);
    this.empresaId.set(linea?.empresaId ?? null);
    this.estadoInicial.set('DISPONIBLE');
    this.iccid.set(linea?.iccid ?? '');
    this.equipoEtiqueta.set(linea?.equipo ?? '');
    this.fechaActivacion.set(linea?.fechaActivacion ?? '');
    this.observaciones.set(linea?.observaciones ?? '');
    this.editando.set(linea ?? 'nueva');
  }

  elegirOperador(valor: string): void {
    this.operadorId.set(valor ? Number(valor) : null);
    this.planId.set(null);
    this.contratoId.set(null);
    this.aplicaDescuento.set(false);
  }

  elegirPlan(valor: string): void {
    this.planId.set(valor ? Number(valor) : null);
    if (this.planElegido()?.cargoConDescuento == null) {
      this.aplicaDescuento.set(false);
    }
  }

  async guardar(): Promise<void> {
    const editando = this.editando();
    if (!editando) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    const datos = {
      numero: this.numero(),
      planId: this.planId(),
      contratoId: this.contratoId(),
      empresaId: this.empresaId(),
      aplicaDescuento: this.aplicaDescuento(),
      estado: editando === 'nueva' ? this.estadoInicial() : undefined,
      iccid: this.iccid().trim() || null,
      equipoEtiqueta: this.equipoEtiqueta().trim() || null,
      fechaActivacion: this.fechaActivacion() || null,
      observaciones: this.observaciones().trim() || null,
    };
    try {
      if (editando === 'nueva') {
        await this.http.post('/api/inventario/lineas', datos);
        avisos.exito(`Línea ${numeroLegible(datos.numero.replace(/\D/g, ''))} registrada.`);
      } else {
        await this.http.put(`/api/inventario/lineas/${editando.id}`, datos);
        avisos.exito('Línea actualizada.');
      }
      this.editando.set(null);
      await this.listado.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  async cambiarEstado(linea: Linea, estado: EstadoLinea): Promise<void> {
    if (estado === 'BAJA') {
      const confirmado = await this.confirmacion.pedir({
        titulo: 'Dar de baja la línea',
        mensaje: `La línea ${numeroLegible(linea.numero)} quedará de baja${linea.equipo ? ' y su chip saldrá del equipo ' + linea.equipo : ''}.`,
        textoConfirmar: 'Dar de baja',
        peligroso: true,
      });
      if (!confirmado) {
        return;
      }
    }
    await this.ejecutar(
      () => this.http.patch(`/api/inventario/lineas/${linea.id}/estado`, { estado }),
      `Línea ${ESTADOS_LINEA[estado].nombre.toLowerCase()}.`,
    );
  }

  async eliminar(linea: Linea): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar línea',
      mensaje: `La línea ${numeroLegible(linea.numero)} se eliminará (queda en la auditoría). Si solo dejó de usarse, mejor dala de baja.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (confirmado) {
      await this.ejecutar(
        () => this.http.delete(`/api/inventario/lineas/${linea.id}`),
        'Línea eliminada.',
      );
    }
  }

  // ── Historial ──

  async verHistorial(id: number): Promise<void> {
    try {
      const detalle = await this.http.get<{ linea: Linea; historial: HistorialLinea[] }>(
        `/api/inventario/lineas/${id}`,
      );
      this.historial.set(detalle.historial);
      this.historialDe.set(detalle.linea);
    } catch (error) {
      avisos.error(error);
    }
  }

  // ── Asignar solo chip ──

  abrirAsignar(linea: Linea): void {
    this.errores.set({});
    this.persona.set(null);
    this.fechaAsignacion.set(ahoraLocal());
    this.motivoForzar.set('');
    this.notasAsignacion.set('');
    this.asignando.set(linea);
  }

  /** La tiene otra persona que la elegida: hay que forzar */
  readonly hayQueForzar = computed(() => {
    const linea = this.asignando();
    return !!linea && linea.estado === 'ASIGNADA' && linea.personaId !== this.persona()?.id;
  });

  async asignar(): Promise<void> {
    const linea = this.asignando();
    if (!linea) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      await this.http.post('/api/inventario/lineas/asignar', {
        lineaId: linea.id,
        personaId: this.persona()?.id ?? null,
        fechaAsignacion: this.fechaAsignacion() ? `${this.fechaAsignacion()}:00` : null,
        forzar: this.hayQueForzar(),
        motivoForzar: this.motivoForzar().trim() || null,
        observaciones: this.notasAsignacion().trim() || null,
      });
      avisos.exito(`Línea ${numeroLegible(linea.numero)} asignada a ${this.persona()?.nombre}.`);
      this.asignando.set(null);
      await this.listado.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  // ── Devolver ──

  abrirDevolver(linea: Linea): void {
    this.errores.set({});
    this.fechaDevolucion.set(ahoraLocal());
    this.motivoDevolucion.set('OTRO');
    this.notasDevolucion.set('');
    this.devolviendo.set(linea);
  }

  async devolver(): Promise<void> {
    const linea = this.devolviendo();
    if (!linea) {
      return;
    }
    this.guardando.set(true);
    try {
      await this.http.post(`/api/inventario/lineas/${linea.id}/devolver`, {
        fechaDevolucion: this.fechaDevolucion() ? `${this.fechaDevolucion()}:00` : null,
        motivoDevolucion: this.motivoDevolucion(),
        observaciones: this.notasDevolucion().trim() || null,
      });
      avisos.exito(`Línea ${numeroLegible(linea.numero)} devuelta: queda disponible.`);
      this.devolviendo.set(null);
      await this.listado.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  private async ejecutar(accion: () => Promise<unknown>, mensaje: string): Promise<void> {
    try {
      await accion();
      avisos.exito(mensaje);
      await this.listado.cargar();
    } catch (error) {
      avisos.error(error);
    }
  }
}
