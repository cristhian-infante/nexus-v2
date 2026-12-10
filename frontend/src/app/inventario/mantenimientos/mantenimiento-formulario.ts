import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideListPlus, lucidePlus, lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ListadoServidor } from '../../compartido/listado';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { FilaEquipo, OpcionesEquipo } from '../equipos/equipos.modelo';
import {
  API_MANTENIMIENTOS,
  DetalleProgramacion,
  ESTADOS_INFORME,
  EstadoInforme,
  GuardarProgramacion,
  OpcionesMantenimiento,
  TIPOS_MANTENIMIENTO,
  ajustarAlRango,
  programacionCerrada,
} from './mantenimientos.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

/** Un equipo elegido para la programación, con su fecha */
interface EquipoElegido {
  equipoId: number;
  etiqueta: string;
  descripcion: string | null;
  persona: string | null;
  sede: string | null;
  fecha: string;
  /** Ya tiene informe enviado: no se puede quitar ni cambiar de fecha */
  bloqueado: boolean;
  estado: EstadoInforme | null;
}

const API_EQUIPOS = '/api/inventario/equipos';

/** "Lenovo ThinkPad T14 · Laptop" a partir de la fila del listado de equipos */
function descripcionDe(equipo: FilaEquipo): string | null {
  const marcaModelo = [equipo.fabricante, equipo.modelo].filter(Boolean).join(' ');

  return [marcaModelo, equipo.tipoActivo].filter(Boolean).join(' · ') || null;
}

/** Alta y edición de una programación de mantenimiento: datos, mensaje a los usuarios y equipos con su fecha. */
@Component({
  selector: 'nx-mantenimiento-formulario',
  imports: [SelectorBuscable, FormsModule, RouterLink, NgIcon, HlmButtonImports, HlmInputImports, HlmLabelImports, HlmTableImports, HlmTextareaImports, Paginacion],
  providers: [provideIcons({ lucideListPlus, lucidePlus, lucideX })],
  templateUrl: './mantenimiento-formulario.html',
})
export class MantenimientoFormulario implements OnInit {
  /** Con id es edición (/inventario/mantenimientos/:id/editar) */
  readonly id = input<string>();

  private readonly http = inject(ApiService);
  private readonly router = inject(Router);

  protected readonly estadosInforme = ESTADOS_INFORME;

  readonly opciones = signal<OpcionesMantenimiento | null>(null);
  readonly opcionesEquipo = signal<OpcionesEquipo | null>(null);
  readonly cargando = signal(false);
  /** La programación no se puede editar (cancelada, completada o sin permiso) */
  readonly bloqueada = signal<string | null>(null);
  readonly codigo = signal<string | null>(null);

  // Datos de la programación
  readonly nombre = signal('');
  readonly tipo = signal('PREVENTIVO');
  readonly fechaInicio = signal('');
  readonly fechaFin = signal('');
  readonly tecnicoId = signal<number | null>(null);
  readonly mensaje = signal('');
  readonly elegidos = signal<EquipoElegido[]>([]);

  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  // Buscador de equipos (el listado de equipos que ya existe)
  readonly sedeId = signal('');
  readonly empresaId = signal('');
  readonly tipoActivoId = signal('');
  readonly buscador = new ListadoServidor<FilaEquipo>((busqueda, pagina) =>
    this.http.get<Pagina<FilaEquipo>>(API_EQUIPOS, { busqueda, pagina, sedeId: this.sedeId(), empresaId: this.empresaId(), tipoActivoId: this.tipoActivoId() }),
  );

  readonly idsElegidos = computed(() => new Set(this.elegidos().map((e) => e.equipoId)));
  /** Los de la página de resultados que aún no están en la lista */
  readonly porAgregar = computed(() => this.buscador.filas().filter((e) => !this.idsElegidos().has(e.id)));
  readonly tiposDisponibles = computed(() => this.opciones()?.tipos ?? Object.entries(TIPOS_MANTENIMIENTO).map(([valor, nombre]) => ({ valor, nombre })));

  async ngOnInit(): Promise<void> {
    this.cargando.set(true);
    try {
      const [opciones, opcionesEquipo] = await Promise.all([
        this.http.get<OpcionesMantenimiento>(`${API_MANTENIMIENTOS}/opciones`),
        this.http.get<OpcionesEquipo>(`${API_EQUIPOS}/opciones`, { incluirInactivos: false }),
      ]);
      this.opciones.set(opciones);
      this.opcionesEquipo.set(opcionesEquipo);
      if (this.id()) {
        await this.cargar();
      }
      this.buscador.cargar(1);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }

  private async cargar(): Promise<void> {
    const p = await this.http.get<DetalleProgramacion>(`${API_MANTENIMIENTOS}/${this.id()}`);
    this.codigo.set(p.codigo);
    if (!p.puedeEditar || programacionCerrada(p.estado)) {
      this.bloqueada.set(p.estado === 'CANCELADA' ? 'La programación está cancelada.' : p.estado === 'COMPLETADA' ? 'La programación ya está completada.' : 'No puedes editar esta programación.');
    }
    this.nombre.set(p.nombre);
    this.tipo.set(p.tipo);
    this.fechaInicio.set(p.fechaInicio);
    this.fechaFin.set(p.fechaFin);
    this.tecnicoId.set(p.tecnicoId);
    this.mensaje.set(p.mensaje ?? '');
    this.elegidos.set(
      p.equipos
        .filter((e) => e.estado !== 'CANCELADO')
        .map((e) => ({
          equipoId: e.equipoId,
          etiqueta: e.etiqueta,
          descripcion: e.descripcion,
          persona: e.persona,
          sede: e.sede,
          fecha: e.fecha,
          bloqueado: e.estado !== 'PENDIENTE',
          estado: e.estado,
        })),
    );
  }

  // ── Periodo

  cambiarInicio(valor: string): void {
    this.fechaInicio.set(valor);
    this.ajustarFechas();
  }

  cambiarFin(valor: string): void {
    this.fechaFin.set(valor);
    this.ajustarFechas();
  }

  /** Las fechas de los equipos (no bloqueados) quedan dentro del nuevo periodo */
  private ajustarFechas(): void {
    this.elegidos.update((lista) => lista.map((e) => (e.bloqueado ? e : { ...e, fecha: ajustarAlRango(e.fecha, this.fechaInicio(), this.fechaFin()) })));
  }

  // ── Buscador de equipos

  filtrar(filtro: 'sedeId' | 'empresaId' | 'tipoActivoId', valor: string): void {
    this[filtro].set(valor);
    this.buscador.cargar(1);
  }

  agregar(equipo: FilaEquipo): void {
    if (this.idsElegidos().has(equipo.id)) {
      return;
    }
    this.elegidos.update((lista) => [...lista, this.nuevoElegido(equipo)]);
  }

  agregarTodos(): void {
    const nuevos = this.porAgregar().map((equipo) => this.nuevoElegido(equipo));
    this.elegidos.update((lista) => [...lista, ...nuevos]);
  }

  private nuevoElegido(equipo: FilaEquipo): EquipoElegido {
    return {
      equipoId: equipo.id,
      etiqueta: equipo.etiqueta,
      descripcion: descripcionDe(equipo),
      persona: equipo.asignadoA,
      sede: equipo.sede,
      fecha: ajustarAlRango('', this.fechaInicio(), this.fechaFin()),
      bloqueado: false,
      estado: null,
    };
  }

  cambiarFecha(indice: number, fecha: string): void {
    this.elegidos.update((lista) => lista.map((e, i) => (i === indice ? { ...e, fecha } : e)));
  }

  quitar(indice: number): void {
    this.elegidos.update((lista) => lista.filter((_, i) => i !== indice));
  }

  quitarTodos(): void {
    this.elegidos.update((lista) => lista.filter((e) => e.bloqueado));
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  // ── Guardar

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    const datos: GuardarProgramacion = {
      nombre: this.nombre().trim(),
      tipo: this.tipo(),
      fechaInicio: this.fechaInicio(),
      fechaFin: this.fechaFin(),
      tecnicoId: this.tecnicoId(),
      mensaje: this.mensaje().trim(),
      equipos: this.elegidos().map((e) => ({ equipoId: e.equipoId, fecha: e.fecha })),
    };
    try {
      const detalle = this.id()
        ? await this.http.put<DetalleProgramacion>(`${API_MANTENIMIENTOS}/${this.id()}`, datos)
        : await this.http.post<DetalleProgramacion>(API_MANTENIMIENTOS, datos);
      avisos.exito(this.id() ? 'Programación actualizada.' : `Mantenimiento ${detalle.codigo} programado. Se avisó a los usuarios de los equipos.`);
      this.router.navigate(['/inventario/mantenimientos', detalle.id]);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
      }
      avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
