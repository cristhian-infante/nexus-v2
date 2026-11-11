import { Component, OnInit, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis, lucidePower } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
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
    HlmDropdownMenuImports,
    Paginacion,
    OrdenColumna,
    NgIcon,
  ],
  providers: [provideIcons({ lucideEllipsis, lucidePower })],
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
