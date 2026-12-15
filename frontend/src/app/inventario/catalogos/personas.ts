import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideEllipsis,
  lucideFileSpreadsheet,
  lucideMerge,
  lucidePencil,
  lucidePlus,
  lucidePower,
  lucideUserCog,
} from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { nombreApp } from '../../nucleo/marca';
import { conservarEnUrl } from '../../compartido/listado-en-url';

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
  /** Su usuario de Nexus (null: ninguno) */
  usuarioId?: number | null;
}

/** Lo que RR.HH. (Planillas) tiene de un documento: empresa, sede y cargo con su id si ya existen */
interface DeRrhh {
  encontrado: boolean;
  tipoDocumento: string | null;
  nombres: string | null;
  apellidos: string | null;
  correo: string | null;
  empresaId: number | null;
  empresa: string | null;
  sedeId: number | null;
  sede: string | null;
  cargoId: number | null;
  cargo: string | null;
  departamento: string | null;
}

/** Una persona en la ventana de unir: con qué se reconoce, si tiene usuario y cuántos equipos tiene ahora */
export interface PersonaParaUnir {
  id: number;
  nombre: string;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  empresa: string | null;
  tieneUsuario: boolean;
  equipos: number;
}

/** Lo que pasaría a la otra persona al unir, y las que se llaman igual */
interface ResumenUnion {
  persona: PersonaParaUnir;
  asignaciones: number;
  lineas: number;
  mantenimientos: number;
  actasFirmadas: number;
  informesBaja: number;
  sugeridas: PersonaParaUnir[];
}

/** Los tipos de documento, tal como los manda RR.HH. (así coinciden al sincronizar) */
export const TIPOS_DOCUMENTO = ['DNI', 'CARNÉ EXT.', 'PASAPORTE', 'RUC'];

/** Cómo se lee cada tipo en los selectores: igual que se guarda */
export const NOMBRES_TIPO_DOCUMENTO: Record<string, string> = {
  DNI: 'DNI',
  'CARNÉ EXT.': 'CARNÉ EXT.',
  PASAPORTE: 'PASAPORTE',
  RUC: 'RUC',
};

const API = '/api/organizacion/personas';

/**
 * Personas: quiénes reciben equipos y líneas. Solo las activas se pueden elegir al asignar; su estado sigue al de su
 * usuario (las que no tienen usuario se activan o desactivan aquí).
 */
@Component({
  selector: 'nx-personas',
  imports: [
    SelectorBuscable,
    HlmTableImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmInputImports,
    HlmLabelImports,
    HlmDialogImports,
    HlmDropdownMenuImports,
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    Paginacion,
    OrdenColumna,
    NgIcon,
  ],
  providers: [
    provideIcons({ lucideEllipsis, lucideFileSpreadsheet, lucideMerge, lucidePencil, lucidePlus, lucidePower, lucideUserCog }),
  ],
  templateUrl: './personas.html',
})
export class Personas implements OnInit {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);

  readonly filtroEstado = signal<FiltroEstado>('');

  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;

  /** El Excel con todo el listado y sus filtros */
  urlExcel(): string {
    const consulta = new URLSearchParams(
      Object.entries({ busqueda: this.listado.busqueda(), estado: this.filtroEstado() }).filter(([, valor]) => valor !== ''),
    ).toString();

    return `${this.apiUrl}/api/organizacion/personas/exportar${consulta ? '?' + consulta : ''}`;
  }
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

  constructor() {
    // Búsqueda, página, orden y filtros en la dirección: al recargar o compartir el enlace se ve lo mismo
    conservarEnUrl(this.listado, { estado: this.filtroEstado });
  }

  protected readonly tiposDocumento = TIPOS_DOCUMENTO;
  protected readonly nombresTipoDocumento = NOMBRES_TIPO_DOCUMENTO;
  /** La persona que se edita (su fila) y sus datos */
  readonly editando = signal<PersonaFila | null>(null);
  readonly datos = signal<DatosPersona | null>(null);
  readonly opciones = signal<OpcionesPersona | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  /** Registrando una persona nueva (la misma ventana que editar) */
  readonly creando = signal(false);
  /** Lo que dijo RR.HH. del documento escrito: null mientras no se consulta */
  readonly avisoRrhh = signal<string | null>(null);
  private documentoConsultado: string | null = null;
  /** Los usuarios que se le pueden vincular (sin persona, o el suyo) y el que tenía al abrir */
  readonly usuariosElegibles = signal<Opcion[]>([]);
  private usuarioOriginal: number | null = null;

  /** Asignar usuario desde el menú de la fila: la persona, el usuario elegido y el aviso si no se pudo */
  readonly asignando = signal<PersonaFila | null>(null);
  readonly usuarioElegido = signal<number | null>(null);
  readonly errorAsignar = signal<string | null>(null);
  readonly asignandoAhora = signal(false);

  async abrirAsignarUsuario(fila: PersonaFila): Promise<void> {
    this.errorAsignar.set(null);
    this.usuariosElegibles.set([]);
    this.asignando.set(fila);
    try {
      const [datos, usuarios] = await Promise.all([
        this.http.get<DatosPersona>(`${API}/${fila.id}`),
        this.http.get<Opcion[]>(`${API}/${fila.id}/usuarios-elegibles`),
      ]);
      this.usuariosElegibles.set(usuarios);
      this.usuarioElegido.set(datos.usuarioId ?? null);
    } catch (error) {
      avisos.error(error);
      this.asignando.set(null);
    }
  }

  cerrarAsignar(): void {
    if (!this.asignandoAhora()) {
      this.asignando.set(null);
    }
  }

  async asignarUsuario(): Promise<void> {
    const fila = this.asignando();
    if (!fila) {
      return;
    }
    this.asignandoAhora.set(true);
    this.errorAsignar.set(null);
    try {
      const { mensaje } = await this.http.put<{ mensaje: string }>(`${API}/${fila.id}/usuario`, {
        usuarioId: this.usuarioElegido(),
      });
      avisos.exito(mensaje);
      this.asignando.set(null);
      await this.listado.cargar();
    } catch (error) {
      const e = ErrorApi.desde(error);
      e.estado === 422
        ? this.errorAsignar.set(Object.values(e.errores)[0] ?? e.message)
        : avisos.error(e);
    } finally {
      this.asignandoAhora.set(false);
    }
  }

  /** La persona duplicada que se une con otra, lo que pasaría y la persona correcta elegida */
  readonly uniendo = signal<PersonaFila | null>(null);
  readonly resumenUnion = signal<ResumenUnion | null>(null);
  readonly destino = signal<PersonaParaUnir | null>(null);
  readonly encontradas = signal<PersonaParaUnir[]>([]);
  readonly errorUnion = signal<string | null>(null);
  readonly uniendoAhora = signal(false);
  private busquedaUnion = 0;

  private readonly ruta = inject(ActivatedRoute);

  ngOnInit(): void {
    // Desde Calidad de datos se llega con el nombre a buscar (?busqueda=)
    const busqueda = this.ruta.snapshot.queryParamMap.get('busqueda');
    busqueda ? this.listado.buscar(busqueda) : this.listado.cargar(1);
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
      const [datos, opciones, usuarios] = await Promise.all([
        this.http.get<DatosPersona>(`${API}/${fila.id}`),
        this.opciones() ?? this.http.get<OpcionesPersona>(`${API}/opciones`),
        this.puede('asignar-usuario')
          ? this.http.get<Opcion[]>(`${API}/${fila.id}/usuarios-elegibles`)
          : Promise.resolve([]),
      ]);
      this.opciones.set(opciones);
      this.usuariosElegibles.set(usuarios);
      this.usuarioOriginal = datos.usuarioId ?? null;
      this.datos.set(datos);
    } catch (error) {
      avisos.error(error);
      this.editando.set(null);
    }
  }

  /** Nueva persona: quien no llega por Microsoft ni por RR.HH. (un practicante, un externo) */
  async nueva(): Promise<void> {
    this.errores.set({});
    this.avisoRrhh.set(null);
    this.documentoConsultado = null;
    this.editando.set(null);
    this.datos.set({
      tipoDocumento: 'DNI',
      numeroDocumento: null,
      nombres: '',
      apellidos: null,
      correo: null,
      empresaId: null,
      sedeId: null,
      cargoId: null,
      departamento: null,
    });
    this.creando.set(true);
    try {
      this.opciones.set(this.opciones() ?? (await this.http.get<OpcionesPersona>(`${API}/opciones`)));
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Al salir del número de documento (al crear): si RR.HH. lo tiene, llena lo que esté vacío */
  async completarDesdeRrhh(): Promise<void> {
    const documento = this.datos()?.numeroDocumento?.trim();
    if (!this.creando() || !documento || documento.length < 8 || documento === this.documentoConsultado) {
      return;
    }
    this.documentoConsultado = documento;
    this.avisoRrhh.set('Buscando en RR.HH....');
    try {
      const r = await this.http.get<DeRrhh>(`${API}/rrhh/${encodeURIComponent(documento)}`);
      if (!r.encontrado) {
        this.avisoRrhh.set('RR.HH. no tiene un trabajador activo con ese documento: llena los datos a mano.');
        return;
      }
      this.datos.update((d) =>
        d
          ? {
              ...d,
              tipoDocumento: r.tipoDocumento ?? d.tipoDocumento,
              nombres: d.nombres?.trim() ? d.nombres : (r.nombres ?? ''),
              apellidos: d.apellidos?.trim() ? d.apellidos : r.apellidos,
              correo: d.correo?.trim() ? d.correo : r.correo,
              empresaId: d.empresaId ?? r.empresaId,
              sedeId: d.sedeId ?? r.sedeId,
              cargoId: d.cargoId ?? r.cargoId,
              departamento: d.departamento?.trim() ? d.departamento : r.departamento,
            }
          : d,
      );
      const nuevos = [r.empresaId ? null : r.empresa, r.sedeId ? null : r.sede, r.cargoId ? null : r.cargo].filter(Boolean);
      this.avisoRrhh.set(
        'Datos traídos de RR.HH.' + (nuevos.length ? ` Al guardar se agrega: ${nuevos.join(', ')}.` : ''),
      );
    } catch {
      this.avisoRrhh.set(null);
    }
  }

  /** Cambia un campo del formulario */
  poner<K extends keyof DatosPersona>(campo: K, valor: DatosPersona[K]): void {
    this.datos.update((d) => (d ? { ...d, [campo]: valor } : d));
  }

  cerrar(): void {
    if (!this.guardando()) {
      this.editando.set(null);
      this.creando.set(false);
    }
  }

  async guardar(): Promise<void> {
    const fila = this.editando();
    const datos = this.datos();
    if (this.creando() && datos) {
      await this.crear(datos);
      return;
    }
    if (!fila || !datos) {
      return;
    }
    this.guardando.set(true);
    this.errores.set({});
    try {
      const { mensaje } = await this.http.put<{ mensaje: string }>(`${API}/${fila.id}`, datos);
      // El usuario se vincula aparte (otro permiso): solo si cambió
      const usuario = datos.usuarioId ?? null;
      if (this.puede('asignar-usuario') && usuario !== this.usuarioOriginal) {
        await this.http.put(`${API}/${fila.id}/usuario`, { usuarioId: usuario });
      }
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

  private async crear(datos: DatosPersona): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    try {
      const { mensaje } = await this.http.post<{ id: number; mensaje: string }>(API, datos);
      avisos.exito(mensaje);
      this.creando.set(false);
      await this.listado.cargar(1);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  async abrirUnir(fila: PersonaFila): Promise<void> {
    this.resumenUnion.set(null);
    this.destino.set(null);
    this.encontradas.set([]);
    this.errorUnion.set(null);
    this.uniendo.set(fila);
    try {
      const resumen = await this.http.get<ResumenUnion>(`${API}/${fila.id}/unir`);
      this.resumenUnion.set(resumen);
      if (resumen.sugeridas.length === 1) {
        this.destino.set(resumen.sugeridas[0]);
      }
    } catch (error) {
      avisos.error(error);
      this.uniendo.set(null);
    }
  }

  /** Busca la persona correcta por nombre, DNI o correo (las que no son la duplicada) */
  async buscarDestino(texto: string): Promise<void> {
    const consulta = ++this.busquedaUnion;
    const duplicada = this.uniendo();
    if (texto.trim().length < 2 || !duplicada) {
      this.encontradas.set([]);
      return;
    }
    try {
      const pagina = await this.http.get<Pagina<PersonaFila>>(API, {
        busqueda: texto.trim(),
        pagina: 1,
      });
      if (consulta === this.busquedaUnion) {
        this.encontradas.set(
          pagina.datos
            .filter((p) => p.id !== duplicada.id)
            .map((p) => ({
              id: p.id,
              nombre: p.nombre,
              tipoDocumento: p.tipoDocumento,
              numeroDocumento: p.numeroDocumento,
              empresa: p.empresa,
              tieneUsuario: !!p.usuario,
              equipos: p.equipos,
            })),
        );
      }
    } catch (error) {
      avisos.error(error);
    }
  }

  cerrarUnir(): void {
    if (!this.uniendoAhora()) {
      this.uniendo.set(null);
    }
  }

  async unir(): Promise<void> {
    const duplicada = this.uniendo();
    const destino = this.destino();
    if (!duplicada || !destino) {
      return;
    }
    this.uniendoAhora.set(true);
    this.errorUnion.set(null);
    try {
      const { mensaje } = await this.http.post<{ mensaje: string }>(`${API}/${duplicada.id}/unir`, {
        destinoId: destino.id,
      });
      avisos.exito(mensaje);
      this.uniendo.set(null);
      await this.listado.cargar();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422
        ? this.errorUnion.set(Object.values(errorApi.errores)[0] ?? errorApi.message)
        : avisos.error(errorApi);
    } finally {
      this.uniendoAhora.set(false);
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
