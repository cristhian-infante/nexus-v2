import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { EnlaceRemotoPipe } from '../../compartido/enlace-remoto.pipe';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCopy,
  lucideArrowLeft,
  lucideArrowRight,
  lucideBadgeDollarSign,
  lucideBox,
  lucideBuilding,
  lucideCamera,
  lucideCircuitBoard,
  lucideCpu,
  lucideDownload,
  lucideFileText,
  lucideHardDrive,
  lucideHash,
  lucideHeadphones,
  lucideHistory,
  lucideKeyboard,
  lucideLaptop,
  lucideLayoutGrid,
  lucideMapPin,
  lucideChevronDown,
  lucideMemoryStick,
  lucideMonitor,
  lucideMouse,
  lucidePencil,
  lucidePrinter,
  lucideReceipt,
  lucideRefreshCw,
  lucideRouter,
  lucideScreenShare,
  lucideServer,
  lucideShieldCheck,
  lucideSmartphone,
  lucideTablet,
  lucideTrash2,
  lucideTv,
  lucideUndo2,
  lucideArrowRightLeft,
  lucideUserPlus,
  lucideUserRound,
  lucideLayers,
  lucideWrench,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { iniciales } from '../../compartido/iniciales';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { avisos } from '../../nucleo/avisos';
import { SesionService } from '../../nucleo/sesion.service';
import { AdquisicionEquipo } from './adquisicion-equipo';
import { CambiosEquipo } from './cambios-equipo';
import { ConfiguracionesEquipo } from './configuraciones-equipo';
import { EvidenciasEquipo } from './evidencias-equipo';
import { ImprimirEtiquetas } from './imprimir-etiquetas';
import { SoporteEquipo } from './soporte-equipo';
import { GarantiasEquipo } from '../garantias/garantias-equipo';
import { VenderEquipo } from './vender-equipo';
import { DarDeBaja } from '../bajas/dar-de-baja';
import { InformeBaja } from '../bajas/informe-baja';
import { AsignarEnModal } from '../asignaciones/asignar-en-modal';
import { DevolverEnModal } from '../asignaciones/devolver-en-modal';
import { CorregirAsignacion, TransferirAsignacion } from '../asignaciones/transferir-y-corregir';
import {
  DetalleEquipo,
  ESTADOS,
  EstadoEquipo,
  UbicacionDelEquipo,
  iconoDelTipo,
} from './equipos.modelo';
import { CambiarUbicacion } from './cambiar-ubicacion';
import { CambiarEstado } from './cambiar-estado';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { formatearCelular } from '../../operaciones/firmas-correo/firma-correo';
import { ESTADOS_INFORME, TIPOS_MANTENIMIENTO } from '../mantenimientos/mantenimientos.modelo';
import { VisorDocumento } from '../../compartido/visor-documento';

type Pestana = 'resumen' | 'software' | 'evidencias' | 'compra' | 'soporte' | 'historial';

/** Ficha del equipo: datos, especificaciones, software, asignación e historiales; cambio de estado. */
@Component({
  selector: 'nx-equipo-detalle',
  imports: [
    AsignarEnModal,
    DevolverEnModal,
    EnlaceRemotoPipe,
    VisorDocumento,
    RouterLink,
    Ver,
    DatePipe,
    FormsModule,
    NgIcon,
    AdquisicionEquipo,
    CambiosEquipo,
    ConfiguracionesEquipo,
    EvidenciasEquipo,
    ImprimirEtiquetas,
    SoporteEquipo,
    GarantiasEquipo,
    VenderEquipo,
    DarDeBaja,
    InformeBaja,
    TransferirAsignacion,
    CorregirAsignacion,
    CambiarUbicacion,
    CambiarEstado,
    HlmTooltipImports,
    HlmButtonImports,
    HlmDropdownMenuImports,
    HlmDialogImports,
    HlmLabelImports,
    HlmTextareaImports,
  ],
  providers: [
    provideIcons({
      lucideCopy,
      lucideArrowLeft,
      lucideArrowRight,
      lucideBadgeDollarSign,
      lucideBox,
      lucideBuilding,
      lucideCamera,
      lucideCircuitBoard,
      lucideCpu,
      lucideDownload,
      lucideFileText,
      lucideHardDrive,
      lucideHash,
      lucideHeadphones,
      lucideHistory,
      lucideKeyboard,
      lucideLaptop,
      lucideLayers,
      lucideLayoutGrid,
      lucideMapPin,
      lucideChevronDown,
      lucideMemoryStick,
      lucideMonitor,
      lucideMouse,
      lucidePencil,
      lucidePrinter,
      lucideReceipt,
      lucideRefreshCw,
      lucideRouter,
      lucideScreenShare,
      lucideServer,
      lucideShieldCheck,
      lucideSmartphone,
      lucideTablet,
      lucideTrash2,
      lucideTv,
      lucideUndo2,
      lucideArrowRightLeft,
      lucideUserPlus,
      lucideUserRound,
      lucideWrench,
    }),
  ],
  templateUrl: './equipo-detalle.html',
})
export class EquipoDetalle implements OnInit {
  /** El documento abierto en el visor (sin abrir otra pestaña) */
  readonly documentoAbierto = signal<{ url: string; titulo?: string } | null>(null);
  /** El informe de baja que se abrió desde el historial de estados (en una ventana, sin salir de la ficha) */
  readonly informeBajaAbierto = signal<number | null>(null);

  /** El motivo sin el "(BAJ-2026-0003)" del final: el código va en el enlace al informe */
  sinCodigo(motivo: string, codigo: string): string {
    return motivo.replace(` (${codigo})`, '');
  }

  /** De la ruta /inventario/equipos/:etiqueta */
  readonly etiqueta = input.required<string>();
  /** ?pestana=soporte abre esa pestaña; con ?registrar=1 abre además el formulario de soporte sin ticket */
  readonly pestanaPedida = input<string | undefined>(undefined, { alias: 'pestana' });
  readonly registrar = input<string | undefined>();
  /** ?garantia=1 (desde el menú de la lista) abre el formulario "Enviar a garantía" */
  readonly garantia = input<string | undefined>();
  /** ?estado=1 (desde el menú de la lista) abre "Cambiar estado"; ?estado=INOPERATIVO lo deja ya elegido */
  readonly estadoPedido = input<string | undefined>(undefined, { alias: 'estado' });

  private readonly http = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly confirmacion = inject(ConfirmacionService);

  protected readonly estados = ESTADOS;
  readonly equipo = signal<DetalleEquipo | null>(null);
  readonly noEncontrado = signal(false);
  /** Ventanas de transferir el equipo a otra persona y de ponerlo a cargo (si está asignado sin persona) */
  readonly transfiriendo = signal(false);
  /** Asignar en un modal, sin salir de la ficha */
  readonly asignando = signal(false);
  /** Registrar la devolución en un modal, sin salir de la ficha */
  readonly devolviendo = signal(false);
  readonly poniendoACargo = signal(false);

  readonly cambiandoEstado = signal(false);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  readonly imprimiendoEtiqueta = signal(false);
  readonly vendiendo = signal(false);
  /** El formulario del informe de baja (al pasar el equipo a inactivo) */
  readonly dandoDeBaja = signal(false);

  protected readonly pestanas: { id: Pestana; titulo: string; icono: string }[] = [
    { id: 'resumen', titulo: 'Resumen', icono: 'lucideLayoutGrid' },
    { id: 'software', titulo: 'Software y configuración', icono: 'lucideLayers' },
    { id: 'evidencias', titulo: 'Evidencias', icono: 'lucideCamera' },
    { id: 'compra', titulo: 'Compra y licencias', icono: 'lucideReceipt' },
    { id: 'soporte', titulo: 'Soporte', icono: 'lucideWrench' },
    { id: 'historial', titulo: 'Historial', icono: 'lucideHistory' },
  ];
  readonly pestana = signal<Pestana>('resumen');
  /** Cada vez que sube, la pestaña Soporte abre el formulario para registrar un soporte sin ticket */
  readonly pedirRegistroSoporte = signal(0);
  /** Cada vez que sube, la pestaña Soporte abre el formulario "Enviar a garantía" */
  readonly pedirGarantia = signal(0);
  protected readonly iconoDelTipo = iconoDelTipo;
  protected readonly iniciales = iniciales;
  protected readonly apiUrl = inject(CONFIGURACION).apiUrl;
  protected readonly tipoDeActa = {
    ENTREGA: 'Entrega',
    DEVOLUCION: 'Devolución',
    VENTA: 'Venta',
  } as const;
  protected readonly tiposDeMantenimiento = TIPOS_MANTENIMIENTO;
  protected readonly estadosDeMantenimiento = ESTADOS_INFORME;
  protected readonly estadoDeActa = {
    PENDIENTE: 'Pendiente de firma',
    APROBADO: 'Firmada',
    RECHAZADO: 'Rechazada',
    SIN_FIRMA: 'Cerrada sin firma',
    EN_REVISION: 'En papel · por revisar',
    ANULADO: 'Anulada',
  } as const;
  protected readonly validacionInforme = {
    PENDIENTE: 'Por validar del usuario',
    VALIDADO: 'Validado por el usuario',
    RECHAZADO: 'Rechazado por el usuario',
  } as const;

  /** Se devolvió por avería y TI aún no hace su informe técnico (el acta de devolución lo espera), salvo que se devolvió sin informe */
  informePendiente(a: {
    hasta: string | null;
    motivoDevolucion: string | null;
    informeOrigen?: string | null;
    sinInformeTecnico?: boolean;
  }): boolean {
    return !!a.hasta && a.motivoDevolucion === 'AVERIA' && !a.informeOrigen && !a.sinInformeTecnico;
  }

  /** Marca de tiempo para no ver un PDF de informe ya reemplazado */
  ahora(): number {
    return Date.now();
  }

  async ngOnInit(): Promise<void> {
    const pedida = this.pestanas.find((p) => p.id === this.pestanaPedida());
    if (pedida) {
      this.pestana.set(pedida.id);
    }
    if (this.registrar() === '1' && this.puedeRegistrarSoporte()) {
      this.registrarSoporte();
    }
    if (this.garantia() === '1' && this.puede('cambiar-estado')) {
      this.enviarAGarantia();
    }
    await this.cargarEquipo();
    const estado = this.estadoPedido();
    const equipo = this.equipo();
    if (
      estado &&
      equipo &&
      this.puede('cambiar-estado') &&
      !equipo.enGarantia &&
      equipo.estadosSiguientes.length > 0
    ) {
      this.abrirCambioDeEstado();
    }
  }

  /** El lugar del equipo dentro de su sede (oficina, almacén…) */
  readonly ubicacion = signal<UbicacionDelEquipo | null>(null);
  /** La ventana de sede y lugar */
  readonly cambiandoUbicacion = signal(false);

  /** Las líneas (chips) del equipo: un celular muestra su número y su operador */
  readonly lineas = signal<
    {
      id: number;
      numero: string;
      operador: string | null;
      operadorLogoUrl: string | null;
      plan: string | null;
    }[]
  >([]);
  protected readonly celular = formatearCelular;

  /** También al abrir o cerrar un caso de garantía: el equipo cambió de estado */
  async cargarEquipo(): Promise<void> {
    try {
      this.equipo.set(
        await this.http.get<DetalleEquipo>(
          `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}`,
        ),
      );
      this.ubicacion.set(
        await this.http
          .get<UbicacionDelEquipo>(
            `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/ubicacion`,
          )
          .catch(() => null),
      );
      if (this.equipo()?.accesosRemotos?.length && !Object.keys(this.programas().nombres).length) {
        this.programas.set(
          await this.http
            .get<{ nombres: Record<string, string>; iconos: Record<string, string> }>(
              '/api/inventario/equipos/herramientas-remotas',
            )
            .catch(() => ({ nombres: {}, iconos: {} })),
        );
      }
      this.lineas.set(
        await this.http
          .get<ReturnType<typeof this.lineas>>(
            `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/lineas`,
          )
          .catch(() => []),
      );
    } catch (error) {
      if (ErrorApi.desde(error).estado === 404) {
        this.noEncontrado.set(true);
      } else {
        avisos.error(error);
      }
    }
  }

  /** Técnicos de TI: registran el soporte que hicieron sin ticket */
  puedeRegistrarSoporte(): boolean {
    return this.sesion.puede('soporte.tickets.atender');
  }

  /** Al cambiar de pestaña a mano, volver a Soporte no reabre el formulario */
  cambiarPestana(pestana: Pestana): void {
    this.pedirRegistroSoporte.set(0);
    this.pedirGarantia.set(0);
    this.pestana.set(pestana);
  }

  enviarAGarantia(): void {
    this.pestana.set('soporte');
    this.pedirGarantia.update((n) => n + 1);
  }

  registrarSoporte(): void {
    this.pestana.set('soporte');
    this.pedirRegistroSoporte.update((n) => n + 1);
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`inventario.equipos.${accion}`);
  }

  /** El PDF del acta se genera al pedirlo; el enlace lleva la base de la API (no pasa por ApiService). */
  /** Las imágenes no pasan por ApiService: llevan la base de la API a mano */
  urlImagen(ruta: string): string {
    return `${this.apiUrl}${ruta}`;
  }

  urlPdfActa(actaId: number): string {
    return `${this.apiUrl}/api/inventario/actas/${actaId}/pdf`;
  }

  /** La ventana de cambiar estado (la arma CambiarEstado) */
  abrirCambioDeEstado(): void {
    this.cambiandoEstado.set(true);
  }

  async eliminar(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: `Eliminar ${this.etiqueta()}`,
      mensaje: 'El equipo se enviará a la papelera. Podrás restaurarlo después.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado) {
      try {
        await this.http.delete(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}`);
        avisos.exito(`Equipo ${this.etiqueta()} eliminado.`);
        this.router.navigate(['/inventario/equipos']);
      } catch (error) {
        avisos.error(error);
      }
    }
  }

  /** Estado del historial (v1 lo guardó con la clave del enum); null si es un valor que ya no existe */
  estadoInfo(valor: string | null): (typeof ESTADOS)[EstadoEquipo] | null {
    return valor && valor in ESTADOS ? ESTADOS[valor as EstadoEquipo] : null;
  }

  /** Especificaciones del modelo como fichas (solo las que tienen dato) */
  especificaciones(
    s: NonNullable<DetalleEquipo['especificaciones']>,
  ): { titulo: string; valor: string; icono: string }[] {
    return [
      { titulo: 'Procesador', valor: s.cpu, icono: 'lucideCpu' },
      {
        titulo: 'Memoria RAM',
        valor: s.ramGb ? `${s.ramGb} GB` : null,
        icono: 'lucideMemoryStick',
      },
      { titulo: 'SSD', valor: s.ssdGb ? `${s.ssdGb} GB` : null, icono: 'lucideHardDrive' },
      {
        titulo: 'Disco duro',
        valor: s.discoDuroGb ? `${s.discoDuroGb} GB ${s.tipoDiscoDuro ?? ''}`.trim() : null,
        icono: 'lucideHardDrive',
      },
      { titulo: 'Tarjeta de video', valor: s.gpu, icono: 'lucideMonitor' },
      { titulo: 'Placa madre', valor: s.motherboard, icono: 'lucideCircuitBoard' },
    ].map((dato) => ({ ...dato, valor: dato.valor ?? '—' }));
  }

  /** Los programas de acceso remoto: su nombre y su ícono (los que tienen uno) */
  readonly programas = signal<{ nombres: Record<string, string>; iconos: Record<string, string> }>({
    nombres: {},
    iconos: {},
  });

  herramienta(valor: string): string {
    return (
      this.programas().nombres[valor] ??
      { Anydesk: 'AnyDesk', Rustdesk: 'RustDesk', Teamviewer: 'TeamViewer' }[valor] ??
      valor
    );
  }

  async copiarCodigo(codigo: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(codigo.replace(/\s+/g, ''));
      avisos.exito('Código copiado.');
    } catch {
      avisos.error('No se pudo copiar el código.');
    }
  }

  /** El ícono del programa, o null si no tiene */
  iconoHerramienta(valor: string): string | null {
    const ruta = this.programas().iconos[valor];
    return ruta ? this.apiUrl + ruta : null;
  }
}
