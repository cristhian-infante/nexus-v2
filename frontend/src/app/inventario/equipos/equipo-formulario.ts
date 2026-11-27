import { KeyValuePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideBox,
  lucideCamera,
  lucideCircleCheck,
  lucideCopyPlus,
  lucideEye,
  lucideFilePlus,
  lucideInfo,
  lucideLayers,
  lucideList,
  lucideNetwork,
  lucideSave,
  lucideScreenShare,
  lucideTag,
  lucideTriangleAlert,
  lucideWrench,
} from '@ng-icons/lucide';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { FotoElegida, FotosConCategoria } from '../../compartido/fotos-con-categoria';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { CampoDeRed, DATOS_POR_CATEGORIA, DetalleEquipo, OpcionesEquipo, SiguienteEtiqueta, formatearMac } from './equipos.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';

const API = '/api/inventario/equipos';

/**
 * Alta y edición de equipos (mismas secciones que v1). La etiqueta no se escribe: al crear se
 * muestra la que se generará; el estado no se edita aquí (se cambia desde la ficha). Los datos de
 * red y sistema dependen de la categoría del tipo: un celular no lleva dominio ni nombre de PC.
 */
@Component({
  selector: 'nx-equipo-formulario',
  imports: [
    SelectorBuscable,
    FormsModule,
    RouterLink,
    KeyValuePipe,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTextareaImports,
    FotosConCategoria,
  ],
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucideBox,
      lucideCamera,
      lucideCircleCheck,
      lucideCopyPlus,
      lucideEye,
      lucideFilePlus,
      lucideInfo,
      lucideLayers,
      lucideList,
      lucideNetwork,
      lucideSave,
      lucideScreenShare,
      lucideTag,
      lucideTriangleAlert,
      lucideWrench,
    }),
  ],
  templateUrl: './equipo-formulario.html',
})
export class EquipoFormulario implements OnInit {
  /** Solo al editar: de la ruta /inventario/equipos/:etiqueta/editar */
  readonly etiqueta = input<string>();

  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  private readonly router = inject(Router);

  readonly opciones = signal<OpcionesEquipo | null>(null);
  readonly equipo = signal<DetalleEquipo | null>(null);
  readonly siguienteEtiqueta = signal<SiguienteEtiqueta | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  // ── Al editar: si se cambió la empresa o el tipo, la etiqueta ya no les corresponde y se puede corregir

  /** Se marca solo al cambiar empresa o tipo; se puede desmarcar para dejar la etiqueta como está */
  readonly corregirEtiqueta = signal(true);
  /** La etiqueta que tendría (la siguiente de su prefijo) */
  readonly etiquetaCorregida = signal<SiguienteEtiqueta | null>(null);
  readonly cambioDeEtiqueta = computed(() => {
    const e = this.equipo();
    return (
      this.editando() &&
      !!e &&
      !!this.empresaId() &&
      !!this.tipoActivoId() &&
      (this.empresaId() !== (e.empresa?.id ?? null) || this.tipoActivoId() !== (e.tipoActivo?.id ?? null))
    );
  });

  /** Al editar con otra empresa o tipo: la etiqueta que le correspondería */
  private readonly vistaPreviaCorreccion = effect(() => {
    const cambio = this.cambioDeEtiqueta();
    const empresaId = this.empresaId();
    const tipoActivoId = this.tipoActivoId();
    untracked(() => {
      this.etiquetaCorregida.set(null);
      if (cambio && empresaId && tipoActivoId) {
        this.http
          .get<SiguienteEtiqueta>(`${API}/siguiente-etiqueta`, { empresaId, tipoActivoId })
          .then((s) => this.etiquetaCorregida.set(s))
          .catch(() => this.etiquetaCorregida.set(null));
      }
    });
  });

  /** El equipo que se acaba de crear: abre la ventana de "¿y ahora?" (crear otro igual, desde cero, verlo…) */
  readonly creado = signal<string | null>(null);
  /** Cuántos se crearon seguidos desde que se entró (para el mensaje de la ventana) */
  readonly creadosSeguidos = signal(0);

  // Campos
  readonly empresaId = signal<number | null>(null);
  readonly sedeId = signal<number | null>(null);
  readonly fabricanteId = signal<number | null>(null);
  readonly tipoActivoId = signal<number | null>(null);
  readonly modeloId = signal<number | null>(null);
  readonly numeroSerie = signal('');
  /** El segundo IMEI de un celular de doble SIM (el primero va en numeroSerie) */
  readonly imei2 = signal('');
  readonly color = signal('');
  readonly notasCondicion = signal('');
  readonly ip = signal('');
  readonly macWifi = signal('');
  readonly macEthernet = signal('');
  readonly nombrePc = signal('');
  readonly nombreUsuarioPc = signal('');
  readonly dominio = signal('');
  readonly sistemaOperativoId = signal<number | null>(null);
  readonly osLicenciado = signal(false);
  readonly aplicaciones = signal<Set<number>>(new Set());
  readonly vpn = signal('');
  readonly accesos = signal<Record<string, string>>({});
  readonly ultimoMantenimiento = signal('');

  readonly editando = computed(() => !!this.etiqueta());
  readonly herramientas = computed(() => Object.entries(this.opciones()?.herramientasRemotas ?? {}));

  /** Cascada de v1: fabricante → tipos que fabrica → modelos de ese fabricante y tipo */
  readonly tiposDelFabricante = computed(() => {
    const opciones = this.opciones();
    const fabricante = opciones?.fabricantes.find((f) => f.id === this.fabricanteId());

    return fabricante ? (opciones?.tiposActivo ?? []).filter((t) => fabricante.tipoActivoIds.includes(t.id)) : [];
  });
  readonly modelosDisponibles = computed(() =>
    (this.opciones()?.modelos ?? []).filter((m) => m.fabricanteId === this.fabricanteId() && m.tipoActivoId === this.tipoActivoId()),
  );

  /** Categoría del tipo elegido; sin tipo se piden los datos de una computadora (como el backend) */
  readonly categoria = computed(() => this.opciones()?.tiposActivo.find((t) => t.id === this.tipoActivoId())?.categoria ?? 'COMPUTO');
  readonly datosDeLaCategoria = computed(() => DATOS_POR_CATEGORIA[this.categoria()]);
  /** Dominio, MAC WiFi y sistema operativo solo son obligatorios al crear una computadora */
  readonly pideDatosDePc = computed(() => !this.editando() && this.categoria() === 'COMPUTO');

  lleva(campo: CampoDeRed): boolean {
    return this.datosDeLaCategoria().campos.includes(campo);
  }

  /** v1 deshabilitaba nombre y usuario del PC con el equipo DISPONIBLE (sin persona asignada) */
  readonly sinUsuario = computed(() => (this.equipo()?.estado ?? 'DISPONIBLE') === 'DISPONIBLE');

  constructor() {
    // Al crear: vista previa de la etiqueta cuando hay empresa y tipo
    effect(() => {
      const empresaId = this.empresaId();
      const tipoActivoId = this.tipoActivoId();

      untracked(() => this.cargarSiguienteEtiqueta(empresaId, tipoActivoId));
    });
  }

  /** La etiqueta que tendrá el equipo (al crear, con empresa y tipo elegidos) */
  private cargarSiguienteEtiqueta(empresaId: number | null, tipoActivoId: number | null): void {
    if (!this.editando() && empresaId && tipoActivoId) {
      this.http
        .get<SiguienteEtiqueta>(`${API}/siguiente-etiqueta`, { empresaId, tipoActivoId })
        .then((s) => this.siguienteEtiqueta.set(s))
        .catch(() => this.siguienteEtiqueta.set(null));
    } else {
      this.siguienteEtiqueta.set(null);
    }
  }

  // ── Después de crear

  /**
   * Otro del mismo modelo: queda todo lo común (empresa, sede, modelo, color, sistema, aplicaciones, dominio) y se
   * vacía lo que es de cada equipo (serie, IMEI, MAC, IP, nombre del PC, accesos remotos, notas y fotos).
   */
  crearOtroIgual(): void {
    this.numeroSerie.set('');
    this.imei2.set('');
    this.ip.set('');
    this.macWifi.set('');
    this.macEthernet.set('');
    this.nombrePc.set('');
    this.nombreUsuarioPc.set('');
    this.notasCondicion.set('');
    this.accesos.set({});
    this.fotos.set([]);
    this.prepararOtro();
  }

  /** Otro distinto: el formulario vacío */
  crearDesdeCero(): void {
    this.empresaId.set(null);
    this.sedeId.set(null);
    this.fabricanteId.set(null);
    this.tipoActivoId.set(null);
    this.modeloId.set(null);
    this.color.set('');
    this.dominio.set('');
    this.sistemaOperativoId.set(null);
    this.osLicenciado.set(false);
    this.aplicaciones.set(new Set());
    this.vpn.set('');
    this.ultimoMantenimiento.set('');
    this.crearOtroIgual();
  }

  private prepararOtro(): void {
    this.errores.set({});
    this.creado.set(null);
    // La etiqueta siguiente cambió (la anterior ya se usó), aunque la empresa y el tipo sean los mismos
    this.cargarSiguienteEtiqueta(this.empresaId(), this.tipoActivoId());
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => document.getElementById('serie')?.focus(), 250);
  }

  verCreado(): void {
    const etiqueta = this.creado();
    this.creado.set(null);
    this.router.navigate(['/inventario/equipos', etiqueta]);
  }

  irALaLista(): void {
    this.creado.set(null);
    this.router.navigate(['/inventario/equipos']);
  }

  async ngOnInit(): Promise<void> {
    try {
      this.opciones.set(await this.http.get<OpcionesEquipo>(`${API}/opciones`));

      if (this.etiqueta()) {
        const equipo = await this.http.get<DetalleEquipo>(`${API}/${encodeURIComponent(this.etiqueta()!)}`);
        this.equipo.set(equipo);
        this.llenar(equipo);
      }
    } catch (error) {
      avisos.error(error);
    }
  }

  elegirFabricante(valor: string): void {
    this.fabricanteId.set(valor ? Number(valor) : null);
    this.tipoActivoId.set(null);
    this.modeloId.set(null);
  }

  elegirTipo(valor: string): void {
    this.tipoActivoId.set(valor ? Number(valor) : null);
    this.modeloId.set(null);
    this.limpiarLoQueNoLleva();
  }

  /** Al pasar, por ejemplo, de laptop a celular no se guarda el dominio ni el nombre de PC que se escribió antes */
  private limpiarLoQueNoLleva(): void {
    if (!this.lleva('ip')) {
      this.ip.set('');
    }
    if (!this.lleva('macWifi')) {
      this.macWifi.set('');
    }
    if (!this.lleva('macEthernet')) {
      this.macEthernet.set('');
    }
    if (!this.lleva('pc')) {
      this.nombrePc.set('');
      this.nombreUsuarioPc.set('');
    }
    if (!this.lleva('dominio')) {
      this.dominio.set('');
    }
    if (!this.lleva('sistemaOperativo')) {
      this.sistemaOperativoId.set(null);
      this.osLicenciado.set(false);
    }
    if (!this.lleva('aplicaciones')) {
      this.aplicaciones.set(new Set());
    }
    if (!this.lleva('remoto')) {
      this.accesos.set({});
      this.vpn.set('');
    }
  }

  alternarAplicacion(id: number): void {
    this.aplicaciones.update((actuales) => {
      const nuevas = new Set(actuales);
      nuevas.has(id) ? nuevas.delete(id) : nuevas.add(id);

      return nuevas;
    });
  }

  /** El ícono del programa de acceso remoto, o null si no tiene */
  iconoHerramienta(herramienta: string): string | null {
    const ruta = this.opciones()?.iconosHerramientas?.[herramienta];

    return ruta ? `${this.apiUrl}${ruta}` : null;
  }

  alternarHerramienta(herramienta: string): void {
    this.accesos.update((actuales) => {
      const nuevos = { ...actuales };
      herramienta in nuevos ? delete nuevos[herramienta] : (nuevos[herramienta] = '');

      return nuevos;
    });
  }

  escribirCodigo(herramienta: string, codigo: string): void {
    this.accesos.update((actuales) => ({ ...actuales, [herramienta]: codigo }));
  }

  mac(campo: 'macWifi' | 'macEthernet', valor: string, entrada: HTMLInputElement): void {
    const formateada = formatearMac(valor);
    this[campo].set(formateada);
    entrada.value = formateada;
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  /** Fotos del registro inicial: en v1 también se subían con un segundo pedido tras crear el equipo */
  readonly fotos = signal<FotoElegida[]>([]);

  private async subirFotos(etiqueta: string): Promise<void> {
    let fallidas = 0;
    for (const foto of this.fotos()) {
      const datos = new FormData();
      datos.append('archivo', foto.archivo);
      datos.append('categoria', foto.categoria);
      datos.append('tipoEvento', 'REGISTRO_INICIAL');
      if (foto.nota.trim()) {
        datos.append('notas', foto.nota.trim());
      }
      try {
        await this.http.post(`${API}/${encodeURIComponent(etiqueta)}/evidencias`, datos);
      } catch {
        fallidas++;
      }
    }
    if (fallidas > 0) {
      avisos.error(`${fallidas} foto(s) no se pudieron subir (máximo 2 por categoría). Agrégalas desde la ficha del equipo.`);
    }
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});

    const datos = {
      empresaId: this.empresaId(),
      sedeId: this.sedeId(),
      fabricanteId: this.fabricanteId(),
      tipoActivoId: this.tipoActivoId(),
      modeloId: this.modeloId(),
      numeroSerie: this.numeroSerie(),
      imei2: this.categoria() === 'MOVIL' ? this.imei2() : '',
      color: this.color(),
      notasCondicion: this.notasCondicion(),
      ip: this.ip(),
      macWifi: this.macWifi(),
      macEthernet: this.macEthernet(),
      nombrePc: this.nombrePc(),
      nombreUsuarioPc: this.nombreUsuarioPc(),
      dominio: this.dominio(),
      sistemaOperativoId: this.sistemaOperativoId(),
      osLicenciado: this.osLicenciado(),
      aplicaciones: [...this.aplicaciones()],
      vpn: this.vpn() || null,
      accesosRemotos: Object.entries(this.accesos()).map(([herramienta, codigo]) => ({ herramienta, codigo })),
      ultimoMantenimiento: this.ultimoMantenimiento() || null,
    };

    try {
      const guardado = this.editando()
        ? await this.http.put<DetalleEquipo>(
            `${API}/${encodeURIComponent(this.etiqueta()!)}${this.cambioDeEtiqueta() && this.corregirEtiqueta() ? '?corregirEtiqueta=true' : ''}`,
            datos,
          )
        : await this.http.post<DetalleEquipo>(API, datos);

      avisos.exito(
        this.editando()
          ? guardado.etiqueta !== this.etiqueta()
            ? `Equipo actualizado: su etiqueta ahora es ${guardado.etiqueta}. Reimprime su QR.`
            : 'Equipo actualizado exitosamente.'
          : `Equipo ${guardado.etiqueta} creado exitosamente.`,
      );
      if (this.editando()) {
        this.router.navigate(['/inventario/equipos', guardado.etiqueta]);
      } else {
        await this.subirFotos(guardado.etiqueta);
        // ¿Y ahora? Otro igual, otro desde cero, verlo o volver a la lista
        this.creadosSeguidos.update((n) => n + 1);
        this.creado.set(guardado.etiqueta);
      }
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
        avisos.error(errorApi);
      } else {
        avisos.error(errorApi);
      }
    } finally {
      this.guardando.set(false);
    }
  }

  private llenar(e: DetalleEquipo): void {
    this.empresaId.set(e.empresa?.id ?? null);
    this.sedeId.set(e.sede?.id ?? null);
    this.fabricanteId.set(e.fabricante?.id ?? null);
    this.tipoActivoId.set(e.tipoActivo?.id ?? null);
    this.modeloId.set(e.modelo?.id ?? null);
    this.numeroSerie.set(e.numeroSerie ?? '');
    this.imei2.set(e.imei2 ?? '');
    this.color.set(e.color ?? '');
    this.notasCondicion.set(e.notasCondicion ?? '');
    this.ip.set(e.ip ?? '');
    this.macWifi.set(e.macWifi ?? '');
    this.macEthernet.set(e.macEthernet ?? '');
    this.nombrePc.set(e.nombrePc ?? '');
    this.nombreUsuarioPc.set(e.nombreUsuarioPc ?? '');
    this.dominio.set(e.dominio ?? '');
    this.sistemaOperativoId.set(e.sistemaOperativo?.id ?? null);
    this.osLicenciado.set(e.osLicenciado);
    this.aplicaciones.set(new Set(e.aplicaciones.map((a) => a.id)));
    this.vpn.set(e.vpn ?? '');
    this.accesos.set(Object.fromEntries(e.accesosRemotos.map((a) => [a.herramienta, a.codigo])));
    this.ultimoMantenimiento.set(e.ultimoMantenimiento ?? '');
  }
}
