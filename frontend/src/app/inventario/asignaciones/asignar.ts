import { EscanerQr } from '../../compartido/escaner-qr';
import { KeyValuePipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { FotoElegida, FotosConCategoria, agregarFotos } from '../../compartido/fotos-con-categoria';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONDICIONES_EQUIPO, Checklist, EquipoAsignable, ITEMS_CHECKLIST, TIPOS_ASIGNACION, ahoraLocal, parteJson } from './asignaciones.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { ElegirLineas } from '../lineas/elegir-lineas';
import { LineaElegida } from '../lineas/lineas.modelo';

interface AsignacionActiva {
  id: number;
  equipoEtiqueta: string;
  equipoNombre: string;
  fechaAsignacion: string;
}

interface Resultado {
  asignacionId: number;
  actaId: number;
  codigoActa: string;
  solicitudVinculada: string | null;
}

/**
 * Asignar un equipo a una persona (create y AsignarEquipoDialog de v1): crea la asignación y el acta
 * de entrega. Si la persona ya tiene un equipo del mismo tipo, pide confirmar.
 */
@Component({
  selector: 'nx-asignar',
  imports: [SelectorBuscable, KeyValuePipe, FormsModule, RouterLink, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports, BuscarPersona, FotosConCategoria, EscanerQr, ElegirLineas],
  templateUrl: './asignar.html',
})
export class Asignar implements OnInit {
  /** ?equipo=OSFLAP0001 desde la ficha del equipo */
  readonly equipo = input<string>();
  /** ?solicitud=12 desde una solicitud de equipos: la persona ya puesta y la asignación vinculada a ella */
  readonly solicitud = input<string>();
  /** La solicitud de la que se viene (código y lo que pide) */
  readonly desdeSolicitud = signal<{ id: number; codigo: string; resumen: string; personaNombre: string } | null>(null);

  private readonly http = inject(ApiService);
  private readonly router = inject(Router);

  protected readonly tipos = TIPOS_ASIGNACION;
  protected readonly items = ITEMS_CHECKLIST;

  readonly equipos = signal<EquipoAsignable[]>([]);
  readonly equipoId = signal<number | null>(null);
  readonly persona = signal<PersonaEncontrada | null>(null);
  readonly fotos = signal<FotoElegida[]>([]);
  /** Las líneas que van con un celular, tablet o módem */
  readonly lineas = signal<LineaElegida[]>([]);
  /** Nuevo o usado: se sugiere según si el equipo ya se asignó antes */
  readonly condicion = signal<'NUEVO' | 'USADO'>('USADO');
  protected readonly condiciones = CONDICIONES_EQUIPO;
  protected readonly clavesCondicion = ['NUEVO', 'USADO'] as const;
  readonly checklist = signal<Checklist>({ usuario_admin: true, vpn: false, office: false, siga: false, antivirus: false });
  fechaAsignacion = ahoraLocal();
  fechaDevolucionEstimada = '';
  tipoAsignacion = 'ASIGNACION_DIRECTA';
  nombrePc = '';
  nombreUsuarioPc = '';
  precioReposicion: number | null = null;
  monedaReposicion = 'PEN';
  observaciones = '';
  /** Lo que se entrega con el equipo (cargador, funda, mouse...): sale en el acta */
  accesorios = '';
  filtroEquipo = '';

  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly activa = signal<AsignacionActiva | null>(null);
  readonly escaneando = signal(false);

  /** El QR trae la etiqueta: si el equipo se puede asignar, queda elegido (como v1) */
  elegirEscaneado(etiqueta: string): void {
    const equipo = this.equipos().find((e) => e.etiqueta === etiqueta);
    if (equipo) {
      this.elegirEquipo(equipo.id);
      avisos.exito(`Equipo ${equipo.etiqueta} encontrado.`);
    } else {
      avisos.error(`El equipo ${etiqueta} no existe o no se puede asignar.`);
    }
  }

  readonly elegido = computed(() => this.equipos().find((e) => e.id === this.equipoId()) ?? null);
  /** Nombre y usuario del PC y el checklist de configuración: solo en los equipos de cómputo */
  readonly esComputo = computed(() => (this.elegido()?.categoria ?? 'COMPUTO') === 'COMPUTO');

  async ngOnInit(): Promise<void> {
    if (this.solicitud()) {
      await this.cargarSolicitud(this.solicitud()!);
    }
    try {
      this.equipos.set(await this.http.get<EquipoAsignable[]>('/api/inventario/asignaciones/equipos-asignables'));
      const desdeFicha = this.equipos().find((e) => e.etiqueta === this.equipo());
      if (desdeFicha) {
        this.elegirEquipo(desdeFicha.id);
      }
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Trae la solicitud y deja elegida a su persona (si tiene ficha); si no, se busca a mano */
  private async cargarSolicitud(id: string): Promise<void> {
    try {
      const s = await this.http.get<{ id: number; codigo: string; resumen: string; personaNombre: string; personaId: number | null; documento: string | null }>(
        `/api/soporte/solicitudes/${encodeURIComponent(id)}`,
      );
      this.desdeSolicitud.set({ id: s.id, codigo: s.codigo, resumen: s.resumen, personaNombre: s.personaNombre });
      if (s.personaId !== null) {
        const encontradas = await this.http.get<PersonaEncontrada[]>('/api/organizacion/personas/buscar', { texto: s.documento || s.personaNombre });
        this.persona.set(encontradas.find((p) => p.id === s.personaId) ?? null);
      }
    } catch (error) {
      avisos.error(error);
    }
  }

  equiposFiltrados(): EquipoAsignable[] {
    const texto = this.filtroEquipo.trim().toLowerCase();

    return this.equipos().filter((e) => !texto || `${e.etiqueta} ${e.descripcion ?? ''}`.toLowerCase().includes(texto)).slice(0, 50);
  }

  elegirEquipo(id: number): void {
    const equipo = this.equipos().find((e) => e.id === id);
    this.equipoId.set(id);
    if (equipo) {
      this.checklist.set({ ...equipo.checklistSugerido });
      this.nombrePc = equipo.nombrePc ?? '';
      this.nombreUsuarioPc = equipo.nombreUsuarioPc ?? '';
      this.condicion.set(equipo.nuevo ? 'NUEVO' : 'USADO');
    }
  }

  marcar(clave: keyof Checklist, valor: boolean): void {
    this.checklist.update((c) => ({ ...c, [clave]: valor }));
  }

  /** Con fecha estimada de devolución es un préstamo (como v1) */
  cambiarFechaEstimada(valor: string): void {
    this.fechaDevolucionEstimada = valor;
    if (valor && this.tipoAsignacion === 'ASIGNACION_DIRECTA') {
      this.tipoAsignacion = 'PRESTAMO_TEMPORAL';
    }
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  async guardar(confirmarDoble = false): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    const envio = new FormData();
    envio.append(
      'datos',
      parteJson({
        equipoId: this.equipoId(),
        personaId: this.persona()?.id ?? null,
        fechaAsignacion: this.fechaAsignacion ? `${this.fechaAsignacion}:00` : null,
        fechaDevolucionEstimada: this.fechaDevolucionEstimada || null,
        tipoAsignacion: this.tipoAsignacion,
        nombrePc: this.esComputo() ? this.nombrePc : null,
        nombreUsuarioPc: this.esComputo() ? this.nombreUsuarioPc : null,
        condicionEquipo: this.condicion(),
        accesorios: this.accesorios,
        precioReposicion: this.precioReposicion,
        monedaReposicion: this.monedaReposicion,
        observaciones: this.observaciones,
        checklist: this.esComputo() ? this.checklist() : null,
        confirmarDobleAsignacion: confirmarDoble,
        solicitudId: this.desdeSolicitud()?.id ?? null,
        // Solo los equipos que llevan chip: una lista vacía es "sin línea" (la que tenía sale del equipo)
        lineas: this.elegido()?.admiteLinea
          ? this.lineas().map((l) => ({ lineaId: l.opcion.id, forzar: l.forzar, motivoForzar: l.motivoForzar || null }))
          : null,
      }),
    );
    agregarFotos(envio, this.fotos());

    try {
      const resultado = await this.http.post<Resultado>('/api/inventario/asignaciones', envio);
      this.activa.set(null);
      avisos.exito(
        `Equipo ${this.elegido()?.etiqueta} asignado. Acta ${resultado.codigoActa} pendiente de firma.` +
          (resultado.solicitudVinculada ? ` Vinculada a la solicitud N° ${resultado.solicitudVinculada}.` : ''),
      );
      // Desde una solicitud se vuelve a ella para seguir atendiéndola
      const solicitud = this.desdeSolicitud();
      this.router.navigate(solicitud ? ['/soporte/solicitudes', solicitud.id] : ['/inventario/asignaciones', resultado.asignacionId]);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.errores['tieneAsignacionActiva']) {
        // Aviso que se puede saltar: se muestra la asignación vigente y se pide confirmar
        this.activa.set(errorApi.cuerpo['asignacionActiva'] as AsignacionActiva);
      } else if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
        avisos.error(errorApi);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}
