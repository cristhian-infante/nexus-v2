import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucidePencil, lucidePower } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { nombreApp } from '../../nucleo/marca';

export interface PersonaFila {
  id: number;
  nombre: string;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  correo: string | null;
  empresa: string | null;
  sede: string | null;
  cargo: string | null;
  estado: boolean;
  /** Su usuario de Nexus: la persona sigue su estado */
  usuario: string | null;
  usuarioActivo: boolean | null;
  /** Equipos que tiene asignados ahora */
  equipos: number;
  actualizadoEn: string | null;
}

type FiltroEstado = '' | 'activas' | 'inactivas';

interface Opcion {
  id: number;
  nombre: string;
}

/** Empresas, sedes y cargos para el formulario */
interface OpcionesPersona {
  empresas: Opcion[];
  sedes: Opcion[];
  cargos: Opcion[];
}

/** Lo que se corrige de una persona */
interface DatosPersona {
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  nombres: string;
  apellidos: string | null;
  correo: string | null;
  empresaId: number | null;
  sedeId: number | null;
  cargoId: number | null;
  departamento: string | null;
  /** Tiene usuario: la sincronización con RR.HH. puede volver a escribir sus datos */
  tieneUsuario?: boolean;
}

export const TIPOS_DOCUMENTO = ['DNI', 'CE', 'PASAPORTE', 'RUC'];

const API = '/api/organizacion/personas';

/**
 * Personas: quiénes reciben equipos y líneas. Solo las activas se pueden elegir al asignar; su estado sigue al de su
 * usuario (las que no tienen usuario se activan o desactivan aquí).
 */
@Component({
  selector: 'nx-personas',
  imports: [
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmInputImports,
    HlmLabelImports,
    HlmDialogImports,
    HlmDropdownMenuImports,
    FormsModule,
    RouterLink,
    Paginacion,
    OrdenColumna,
    NgIcon,
  ],
  providers: [provideIcons({ lucideEllipsis, lucidePencil, lucidePower })],
  templateUrl: './personas.html',
})
export class Personas implements OnInit {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);

  readonly filtroEstado = signal<FiltroEstado>('');
  readonly filtros: { valor: FiltroEstado; texto: string }[] = [
    { valor: '', texto: 'Todas' },
    { valor: 'activas', texto: 'Activas' },
    { valor: 'inactivas', texto: 'Inactivas' },
  ];

  readonly listado = new ListadoServidor<PersonaFila>((busqueda, pagina, orden) =>
    this.http.get<Pagina<PersonaFila>>(API, {
      busqueda,
      pagina,
      orden,
      estado: this.filtroEstado() || undefined,
    }),
  );

  protected readonly tiposDocumento = TIPOS_DOCUMENTO;
  /** La persona que se edita (su fila) y sus datos */
  readonly editando = signal<PersonaFila | null>(null);
  readonly datos = signal<DatosPersona | null>(null);
  readonly opciones = signal<OpcionesPersona | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  ngOnInit(): void {
    this.listado.cargar(1);
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`organizacion.personas.${accion}`);
  }

  filtrar(estado: FiltroEstado): void {
    this.filtroEstado.set(estado);
    this.listado.cargar(1);
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  async editar(fila: PersonaFila): Promise<void> {
    this.errores.set({});
    this.datos.set(null);
    this.editando.set(fila);
    try {
      const [datos, opciones] = await Promise.all([
        this.http.get<DatosPersona>(`${API}/${fila.id}`),
        this.opciones() ?? this.http.get<OpcionesPersona>(`${API}/opciones`),
      ]);
      this.opciones.set(opciones);
      this.datos.set(datos);
    } catch (error) {
      avisos.error(error);
      this.editando.set(null);
    }
  }

  /** Cambia un campo del formulario */
  poner<K extends keyof DatosPersona>(campo: K, valor: DatosPersona[K]): void {
    this.datos.update((d) => (d ? { ...d, [campo]: valor } : d));
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.editando.set(null);
    }
  }

  async guardar(): Promise<void> {
    const fila = this.editando();
    const datos = this.datos();
    if (!fila || !datos) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const { mensaje } = await this.http.put<{ mensaje: string }>(`${API}/${fila.id}`, datos);
      avisos.exito(mensaje);
      this.editando.set(null);
      await this.listado.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  async cambiarEstado(fila: PersonaFila): Promise<void> {
    try {
      const { mensaje } = await this.http.patch<{ estado: boolean; mensaje: string }>(
        `${API}/${fila.id}/estado`,
      );
      avisos.exito(mensaje);
      await this.listado.cargar();
    } catch (error) {
      avisos.error(error);
    }
  }
}
