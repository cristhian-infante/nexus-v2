import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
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
import {
  Borrador,
  borrarBorrador,
  claveDeBorrador,
  guardarBorrador,
  leerBorrador,
} from '../../compartido/borrador';
import { PasosFormulario } from '../../compartido/pasos-formulario';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import {
  API_SOLICITUDES,
  BLOQUES,
  Bloque,
  FormularioSolicitud,
  LISTA_BLOQUES,
} from './solicitudes.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { BotonRecorrido } from '../../ayuda/recorridos';
import { nombreApp } from '../../nucleo/marca';

interface AccesoSiga {
  moduloSigaId: number | null;
  permiso: string;
}

/** Lo que se guarda en el borrador: todo lo escrito y el paso en que iba */
interface DatosBorrador {
  paso: number;
  paraQuien: 'para_mi' | 'ingreso_nuevo';
  personaNombre: string;
  fechaIngreso: string;
  documento: string;
  cargo: string;
  empresaId: number | null;
  areaId: number | null;
  sedeId: number | null;
  supervisor: string;
  contacto: string;
  activos: Bloque[];
  correo: NuevaSolicitud['correo'];
  siga: NuevaSolicitud['siga'];
  sap: NuevaSolicitud['sap'];
  ia: Record<string, boolean>;
  iaDetalle: string;
  equipo: Record<string, boolean>;
  telefonia: string;
  equipoDetalle: string;
}

/** Los campos del paso 1: un error del servidor en uno de ellos lleva de vuelta a ese paso */
const CAMPOS_DEL_PASO_1 = [
  'paraQuien',
  'personaNombre',
  'fechaIngreso',
  'documento',
  'cargo',
  'empresaId',
  'areaId',
  'sedeId',
  'supervisor',
  'contacto',
];

/**
 * Nueva solicitud (Create de v1), en tres pasos: para quién es (uno mismo, con los datos de su ficha y del AD, o un
 * ingreso nuevo), qué necesita (los cinco bloques opcionales; solo viajan los encendidos) y revisar y enviar. Lo
 * escrito queda como borrador en el dispositivo hasta enviarla.
 */
@Component({
  selector: 'nx-nueva-solicitud',
  imports: [
    BotonRecorrido,
    DatePipe,
    PasosFormulario,
    SelectorBuscable,
    FormsModule,
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
  ],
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
export class NuevaSolicitud implements OnInit, OnDestroy {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly http = inject(ApiService);
  private readonly router = inject(Router);
  private readonly sesion = inject(SesionService);

  // ── Pasos y borrador
  protected readonly nombresPasos = ['¿Para quién es?', '¿Qué necesita?', 'Revisar y enviar'];
  readonly paso = signal(1);
  /** El borrador de una vez anterior, mientras no se elija continuarlo o descartarlo */
  readonly borradorPendiente = signal<Borrador<DatosBorrador> | null>(null);
  /** Cuándo se guardó el borrador por última vez en esta visita */
  readonly guardadoEn = signal<Date | null>(null);
  private enviada = false;
  private espera?: ReturnType<typeof setTimeout>;
  private readonly clave = claveDeBorrador('solicitud', this.sesion.usuario()?.id);

  protected readonly bloques = BLOQUES;
  protected readonly listaBloques = LISTA_BLOQUES;
  protected readonly pasos = [
    'La revisa el primer filtro del área (si tiene).',
    'La aprueba tu gerente según RR.HH.',
    'TI la atiende y te avisa cuando esté lista.',
  ];

  readonly formulario = signal<FormularioSolicitud | null>(null);

  /** Qué se puede pedir en cada bloque: en los configurables, los nombres del catálogo ("Claude, ChatGPT…") */
  readonly descripciones = computed<Record<Bloque, string>>(() => {
    const opciones = this.formulario()?.opciones;
    const nombres = (lista: { etiqueta: string }[] | undefined, fijo: string): string =>
      lista && lista.length > 0
        ? lista.map((o) => o.etiqueta.replace(/^Microsoft /, '')).join(', ')
        : fijo;

    return {
      ...Object.fromEntries(LISTA_BLOQUES.map((b) => [b, BLOQUES[b].descripcion])),
      correo:
        'Cuenta de correo laboral' +
        (opciones?.licencias.length ? ', ' + nombres(opciones.licencias, '') : ''),
      ia: nombres(opciones?.herramientasIa, BLOQUES.ia.descripcion),
      equipo:
        nombres(
          opciones?.equipos.filter((o) => o.valor !== 'otros'),
          'Equipos',
        ) + ', línea o celular',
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

  // ── Bloques
  correo = { tipo: 'personal', licencias: [] as string[], detalle: '' };
  siga = {
    empresas: [] as number[],
    accesos: [{ moduloSigaId: null, permiso: 'lectura' }] as AccesoSiga[],
    detalle: '',
  };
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
    if (this.paraQuien() === 'para_mi' && f.yo.areaAd) {
      // El área sale de RR.HH.; si aún no existe en Nexus se crea al enviar
      return delAd ?? { id: 0, nombre: f.yo.areaAd, filtro: null, jefe: null, gerente: null };
    }
    return f.areas.find((area) => area.id === this.areaId()) ?? null;
  });
  /**
   * Quien aprueba (la misma regla que el servidor): para uno mismo, su gerente de RR.HH. (si no lo tiene, el del
   * área); para un ingreso, el gerente del área a la que entra (si no tiene, el de RR.HH. de quien lo pide).
   */
  readonly usaGerenteDelArea = computed(() => this.esNuevo() && !!this.area()?.gerente);
  readonly gerenteAprobador = computed(() =>
    this.usaGerenteDelArea()
      ? this.area()!.gerente
      : (this.formulario()?.yo.gerente ?? this.area()?.gerente ?? null),
  );
  /** El gerente de RR.HH. que aprobaría no tiene usuario en Nexus: no podría aprobar */
  readonly gerenteSinUsuario = computed(() => {
    const yo = this.formulario()?.yo;
    return !this.usaGerenteDelArea() && !!yo?.gerente && !yo.gerenteEnNexus;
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
      {
        etiqueta: 'Empresa',
        valor: f.empresas.find((e) => e.id === yo.empresaId)?.razonSocial ?? null,
      },
      { etiqueta: 'Sede', valor: f.sedes.find((s) => s.id === yo.sedeId)?.nombre ?? null },
      { etiqueta: 'Área', valor: yo.areaAd },
      { etiqueta: 'Jefe inmediato', valor: yo.jefe },
      { etiqueta: 'Gerente que aprueba', valor: yo.gerente, ancho: true },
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
      this.borradorPendiente.set(leerBorrador<DatosBorrador>(this.clave));
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Al salir sin enviar, lo escrito queda guardado */
  ngOnDestroy(): void {
    clearTimeout(this.espera);
    this.guardar();
  }

  // ── Pasos

  /** "Siguiente" (o "Enviar solicitud" en el último paso): revisa lo obligatorio del paso antes de seguir */
  async avanzar(): Promise<void> {
    if (this.paso() === 3) {
      await this.enviar();
      return;
    }
    const errores: Record<string, string> = {};
    if (this.paso() === 1) {
      if (this.esNuevo()) {
        // Lo mismo que exige el servidor: TI necesita saber quién es, qué hace y dónde para crear sus accesos
        if (!this.personaNombre.trim()) {
          errores['personaNombre'] = 'Escribe el nombre de la persona que ingresa.';
        }
        const documento = this.documento.trim();
        if (!documento) {
          errores['documento'] = 'Escribe el documento de identidad de quien ingresa.';
        } else if (!/^[A-Za-z0-9]{8,12}$/.test(documento)) {
          errores['documento'] = 'El documento debe tener de 8 a 12 letras o números (el DNI tiene 8 dígitos).';
        }
        if (!this.cargo.trim()) {
          errores['cargo'] = 'Escribe el cargo de quien ingresa.';
        }
        if (this.empresaId === null) {
          errores['empresaId'] = 'Elige la empresa donde laborará.';
        }
        if (this.sedeId === null) {
          errores['sedeId'] = 'Elige la sede donde trabajará.';
        }
        if (!this.fechaIngreso) {
          errores['fechaIngreso'] = 'Indica la fecha de ingreso.';
        }
      }
      if (!this.area()) {
        errores['areaId'] = 'Elige el área: de ella salen quienes aprueban.';
      }
    } else if (this.activos().length === 0) {
      errores['bloques'] = 'Elige al menos una cosa para pedir.';
    }
    this.errores.set(errores);
    if (Object.keys(errores).length === 0) {
      this.irAPaso(this.paso() + 1);
    }
  }

  irAPaso(paso: number): void {
    this.paso.set(Math.min(3, Math.max(1, paso)));
    this.guardar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Lo pedido de un bloque en una línea, para la revisión */
  detalleDe(bloque: Bloque): string {
    const opciones = this.formulario()?.opciones;
    const etiqueta = (
      lista: { valor: string; etiqueta: string }[] | undefined,
      valor: string,
    ): string => lista?.find((o) => o.valor === valor)?.etiqueta ?? valor;
    const marcadasDe = (
      casillas: Record<string, boolean>,
      lista: { valor: string; etiqueta: string }[] | undefined,
    ): string[] => marcadas(casillas).map((clave) => etiqueta(lista, clave));
    switch (bloque) {
      case 'correo': {
        const licencias = this.correo.licencias.map((l) => etiqueta(opciones?.licencias, l));
        return (
          etiqueta(opciones?.tiposCorreo, this.correo.tipo) +
          (licencias.length ? ' · ' + licencias.join(', ') : '')
        );
      }
      case 'siga': {
        const modulos = this.siga.accesos.filter((a) => a.moduloSigaId !== null).length;
        return `${modulos} ${modulos === 1 ? 'módulo' : 'módulos'} en ${this.siga.empresas.length} ${this.siga.empresas.length === 1 ? 'empresa' : 'empresas'}`;
      }
      case 'sap':
        return `${etiqueta(opciones?.modosSap, this.sap.modo)} · ${this.sap.empresas.length} ${this.sap.empresas.length === 1 ? 'sociedad' : 'sociedades'}`;
      case 'ia':
        return (
          marcadasDe(this.ia, opciones?.herramientasIa).join(', ') || 'Sin herramientas marcadas'
        );
      default: {
        const lista = marcadasDe(this.equipo, opciones?.equipos);
        if (this.telefonia !== 'ninguna') {
          lista.push(etiqueta(opciones?.telefonia, this.telefonia));
        }
        return lista.join(', ') || 'Sin equipos marcados';
      }
    }
  }

  // ── Borrador

  /** Se guarda un momento después de escribir (no en cada tecla) */
  guardarLuego(): void {
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.guardar(), 800);
  }

  continuarBorrador(): void {
    const b = this.borradorPendiente()?.datos;
    if (!b) {
      return;
    }
    this.paraQuien.set(b.paraQuien);
    this.personaNombre = b.personaNombre;
    this.fechaIngreso = b.fechaIngreso;
    this.documento = b.documento;
    this.cargo = b.cargo;
    this.empresaId = b.empresaId;
    this.areaId.set(b.areaId);
    this.sedeId = b.sedeId;
    this.supervisor = b.supervisor;
    this.contacto = b.contacto;
    this.activos.set(b.activos);
    this.correo = b.correo;
    this.siga = b.siga;
    this.sap = b.sap;
    this.ia = b.ia;
    this.iaDetalle = b.iaDetalle;
    this.equipo = b.equipo;
    this.telefonia = b.telefonia;
    this.equipoDetalle = b.equipoDetalle;
    this.borradorPendiente.set(null);
    this.paso.set(b.paso);
  }

  descartarBorrador(): void {
    borrarBorrador(this.clave);
    this.borradorPendiente.set(null);
  }

  /** Guarda lo escrito si hay algo (y si no se envió ni hay un borrador anterior esperando respuesta) */
  private guardar(): void {
    if (this.enviada || this.borradorPendiente() || !this.formulario()) {
      return;
    }
    const conAlgo =
      this.activos().length > 0 ||
      this.personaNombre.trim() !== '' ||
      this.contacto.trim() !== '' ||
      this.paso() > 1;
    if (!conAlgo) {
      return;
    }
    guardarBorrador<DatosBorrador>(this.clave, {
      paso: this.paso(),
      paraQuien: this.paraQuien(),
      personaNombre: this.personaNombre,
      fechaIngreso: this.fechaIngreso,
      documento: this.documento,
      cargo: this.cargo,
      empresaId: this.empresaId,
      areaId: this.areaId(),
      sedeId: this.sedeId,
      supervisor: this.supervisor,
      contacto: this.contacto,
      activos: this.activos(),
      correo: this.correo,
      siga: this.siga,
      sap: this.sap,
      ia: this.ia,
      iaDetalle: this.iaDetalle,
      equipo: this.equipo,
      telefonia: this.telefonia,
      equipoDetalle: this.equipoDetalle,
    });
    this.guardadoEn.set(new Date());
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
    this.activos.update((activos) =>
      activos.includes(bloque) ? activos.filter((b) => b !== bloque) : [...activos, bloque],
    );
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

  /** Un módulo ya elegido en otra fila no se ofrece de nuevo */
  moduloElegidoEnOtraFila(moduloId: number, fila: number): boolean {
    return this.siga.accesos.some((acceso, i) => i !== fila && acceso.moduloSigaId === moduloId);
  }

  /** Ya no queda módulo por agregar */
  todosLosModulosElegidos(): boolean {
    return this.siga.accesos.length >= (this.formulario()?.modulosSiga.length ?? 0);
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
      cuerpo['equipo'] = {
        equipos: marcadas(this.equipo),
        telefonia: this.telefonia,
        detalle: this.equipoDetalle,
      };
    }

    this.guardando.set(true);
    this.errores.set({});
    try {
      const creada = await this.http.post<{ id: number; mensaje: string }>(API_SOLICITUDES, cuerpo);
      this.enviada = true;
      borrarBorrador(this.clave);
      avisos.exito(creada.mensaje);
      this.router.navigate(['/soporte/solicitudes', creada.id]);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
        // Vuelve al paso donde está lo que hay que corregir
        const campos = Object.keys(errorApi.errores);
        this.paso.set(campos.some((c) => CAMPOS_DEL_PASO_1.includes(c)) ? 1 : 2);
      }
      avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }

  private opcionesEmpresa(
    filtro: (e: FormularioSolicitud['empresas'][number]) => boolean,
  ): { id: number; etiqueta: string }[] {
    return (this.formulario()?.empresas ?? [])
      .filter(filtro)
      .map((e) => ({ id: e.id, etiqueta: e.razonSocial }));
  }
}

/** Las claves marcadas de un grupo de casillas */
function marcadas(casillas: Record<string, boolean>): string[] {
  return Object.entries(casillas)
    .filter(([, marcada]) => marcada)
    .map(([clave]) => clave);
}
