import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAppWindowMac,
  lucideArrowLeft,
  lucideArrowRight,
  lucideBot,
  lucideCheck,
  lucideDatabase,
  lucideLaptop,
  lucideLock,
  lucideMail,
  lucidePlus,
  lucideSend,
  lucideTrash2,
  lucideUser,
  lucideUserPlus,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { API_SOLICITUDES, BLOQUES, Bloque, FormularioSolicitud, LISTA_BLOQUES } from './solicitudes.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { BotonRecorrido } from '../../ayuda/recorridos';

interface AccesoSiga {
  moduloSigaId: number | null;
  permiso: string;
}

/**
 * Nueva solicitud (Create de v1): para uno mismo (los datos salen de la ficha y del AD) o para un
 * ingreso nuevo, con los cinco bloques opcionales. Solo viajan los bloques encendidos.
 */
@Component({
  selector: 'nx-nueva-solicitud',
  imports: [BotonRecorrido, SelectorBuscable, FormsModule, RouterLink, NgIcon, HlmButtonImports, HlmInputImports, HlmLabelImports, HlmTextareaImports],
  providers: [
    provideIcons({
      lucideAppWindowMac,
      lucideArrowLeft,
      lucideArrowRight,
      lucideBot,
      lucideCheck,
      lucideDatabase,
      lucideLaptop,
      lucideLock,
      lucideMail,
      lucidePlus,
      lucideSend,
      lucideTrash2,
      lucideUser,
      lucideUserPlus,
    }),
  ],
  templateUrl: './nueva-solicitud.html',
})
export class NuevaSolicitud implements OnInit {
  private readonly http = inject(ApiService);
  private readonly router = inject(Router);

  protected readonly bloques = BLOQUES;
  protected readonly listaBloques = LISTA_BLOQUES;
  protected readonly pasos = [
    'La revisa el primer filtro del área (si tiene).',
    'La aprueba el jefe del área.',
    'Luego la aprueba el gerente.',
    'TI la atiende y te avisa cuando esté lista.',
  ];

  readonly formulario = signal<FormularioSolicitud | null>(null);

  /** Qué se puede pedir en cada bloque: en los configurables, los nombres del catálogo ("Claude, ChatGPT…") */
  readonly descripciones = computed<Record<Bloque, string>>(() => {
    const opciones = this.formulario()?.opciones;
    const nombres = (lista: { etiqueta: string }[] | undefined, fijo: string): string =>
      lista && lista.length > 0 ? lista.map((o) => o.etiqueta.replace(/^Microsoft /, '')).join(', ') : fijo;

    return {
      ...Object.fromEntries(LISTA_BLOQUES.map((b) => [b, BLOQUES[b].descripcion])),
      correo: 'Cuenta de correo laboral' + (opciones?.licencias.length ? ', ' + nombres(opciones.licencias, '') : ''),
      ia: nombres(opciones?.herramientasIa, BLOQUES.ia.descripcion),
      equipo: nombres(opciones?.equipos.filter((o) => o.valor !== 'otros'), 'Equipos') + ', línea o celular',
    } as Record<Bloque, string>;
  });
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly activos = signal<Bloque[]>([]);

  // ── Datos de la persona
  readonly paraQuien = signal<'para_mi' | 'ingreso_nuevo'>('para_mi');
  personaNombre = '';
  fechaIngreso = '';
  documento = '';
  cargo = '';
  empresaId: number | null = null;
  readonly areaId = signal<number | null>(null);
  sedeId: number | null = null;
  supervisor = '';
  contacto = '';
  canalNotificacion = 'teams';

  // ── Bloques
  correo = { tipo: 'personal', licencias: [] as string[], detalle: '' };
  siga = { empresas: [] as number[], accesos: [{ moduloSigaId: null, permiso: 'lectura' }] as AccesoSiga[], detalle: '' };
  sap = { empresas: [] as number[], modo: 'lectura', detalle: '' };
  /** Clave → marcada; las opciones salen del catálogo (Catálogos de soporte → Opciones de solicitudes) */
  ia: Record<string, boolean> = {};
  iaDetalle = '';
  equipo: Record<string, boolean> = {};
  telefonia = 'ninguna';
  equipoDetalle = '';

  readonly esNuevo = computed(() => this.paraQuien() === 'ingreso_nuevo');
  /** El área que salió del AD (solo cuenta "para mí") */
  readonly areaDelAd = computed(() => {
    const f = this.formulario();
    return f?.areas.find((area) => area.id === f.areaSugerida) ?? null;
  });
  /** El área que decide quién aprueba, para mostrar el recorrido */
  readonly area = computed(() => {
    const f = this.formulario();
    if (!f) {
      return null;
    }
    const delAd = this.areaDelAd();
    return this.paraQuien() === 'para_mi' && delAd ? delAd : (f.areas.find((area) => area.id === this.areaId()) ?? null);
  });
  readonly empresasSiga = computed(() => this.opcionesEmpresa((e) => e.aplicaSiga));
  readonly empresasSap = computed(() => this.opcionesEmpresa((e) => e.aplicaSap));
  readonly fichaYo = computed<{ etiqueta: string; valor: string | null; ancho?: boolean }[]>(() => {
    const f = this.formulario();
    if (!f) {
      return [];
    }
    const yo = f.yo;
    return [
      { etiqueta: 'Persona', valor: yo.nombre, ancho: true },
      { etiqueta: 'Documento de identidad', valor: yo.documento },
      { etiqueta: 'Cargo', valor: yo.cargo },
      { etiqueta: 'Empresa', valor: f.empresas.find((e) => e.id === yo.empresaId)?.razonSocial ?? null },
      { etiqueta: 'Sede', valor: f.sedes.find((s) => s.id === yo.sedeId)?.nombre ?? null },
      { etiqueta: 'Área', valor: this.areaDelAd()?.nombre ?? null },
      { etiqueta: 'Jefe inmediato', valor: yo.jefe },
    ];
  });

  async ngOnInit(): Promise<void> {
    try {
      const f = await this.http.get<FormularioSolicitud>(`${API_SOLICITUDES}/formulario`);
      this.formulario.set(f);
      this.areaId.set(f.areaSugerida);
      this.documento = f.yo.documento ?? '';
      this.cargo = f.yo.cargo ?? '';
      this.empresaId = f.yo.empresaId;
      this.sedeId = f.yo.sedeId;
    } catch (error) {
      avisos.error(error);
    }
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  cambiarPara(valor: 'para_mi' | 'ingreso_nuevo'): void {
    const yo = this.formulario()?.yo;
    this.paraQuien.set(valor);
    // Para un ingreso nuevo no sirven los datos de quien pide
    this.documento = valor === 'para_mi' ? (yo?.documento ?? '') : '';
    this.cargo = valor === 'para_mi' ? (yo?.cargo ?? '') : '';
  }

  alternarBloque(bloque: Bloque): void {
    this.activos.update((activos) => (activos.includes(bloque) ? activos.filter((b) => b !== bloque) : [...activos, bloque]));
  }

  activo(bloque: Bloque): boolean {
    return this.activos().includes(bloque);
  }

  alternarLista<T>(lista: T[], valor: T): T[] {
    return lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor];
  }

  agregarAcceso(): void {
    this.siga.accesos = [...this.siga.accesos, { moduloSigaId: null, permiso: 'lectura' }];
  }

  quitarAcceso(indice: number): void {
    this.siga.accesos = this.siga.accesos.filter((_, i) => i !== indice);
  }

  async enviar(): Promise<void> {
    const nuevo = this.esNuevo();
    const cuerpo: Record<string, unknown> = {
      paraQuien: this.paraQuien(),
      personaNombre: nuevo ? this.personaNombre : null,
      fechaIngreso: nuevo && this.fechaIngreso ? this.fechaIngreso : null,
      documento: nuevo ? this.documento : null,
      cargo: nuevo ? this.cargo : null,
      empresaId: nuevo ? this.empresaId : null,
      sedeId: nuevo ? this.sedeId : null,
      supervisor: nuevo ? this.supervisor : null,
      areaId: this.areaId(),
      contacto: this.contacto,
      canalNotificacion: this.canalNotificacion,
    };
    const activos = this.activos();
    if (activos.includes('correo')) {
      cuerpo['correo'] = this.correo;
    }
    if (activos.includes('siga')) {
      cuerpo['siga'] = this.siga;
    }
    if (activos.includes('sap')) {
      cuerpo['sap'] = this.sap;
    }
    if (activos.includes('ia')) {
      cuerpo['ia'] = { herramientas: marcadas(this.ia), detalle: this.iaDetalle };
    }
    if (activos.includes('equipo')) {
      cuerpo['equipo'] = { equipos: marcadas(this.equipo), telefonia: this.telefonia, detalle: this.equipoDetalle };
    }

    this.guardando.set(true);
    this.errores.set({});
    try {
      const creada = await this.http.post<{ id: number; mensaje: string }>(API_SOLICITUDES, cuerpo);
      avisos.exito(creada.mensaje);
      this.router.navigate(['/soporte/solicitudes', creada.id]);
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

  private opcionesEmpresa(filtro: (e: FormularioSolicitud['empresas'][number]) => boolean): { id: number; etiqueta: string }[] {
    return (this.formulario()?.empresas ?? []).filter(filtro).map((e) => ({ id: e.id, etiqueta: e.abreviatura || e.razonSocial }));
  }
}

/** Las claves marcadas de un grupo de casillas */
function marcadas(casillas: Record<string, boolean>): string[] {
  return Object.entries(casillas)
    .filter(([, marcada]) => marcada)
    .map(([clave]) => clave);
}
