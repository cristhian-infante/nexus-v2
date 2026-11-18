import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucideLayoutGrid, lucideLightbulb, lucideMonitorSmartphone, lucidePlus, lucideSend, lucideTrash2, lucideWrench } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { IconoCategoria, SelectorAdjuntos } from './piezas';
import { ACTUALIZACIONES_SIGA, API_TICKETS, AccesoRemoto, EquipoElegible, FormularioTicket, GRUPOS, GrupoTicket, errorDeAdjuntos, imagenesPegadas, parteJson, revisarArchivos } from './tickets.modelo';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { BotonRecorrido } from '../../ayuda/recorridos';

const PASOS_ATENCION = ['TI recibe tu ticket y lo asigna a un técnico.', 'Te escribimos aquí si necesitamos más datos.', 'Cuando esté resuelto, te pediremos confirmarlo.'];

const CONSEJOS = [
  'Indica desde cuándo ocurre y si le pasa a alguien más.',
  'Copia el mensaje de error tal como aparece.',
  'Adjunta una captura de pantalla: ahorra muchas preguntas.',
];

/**
 * Nuevo ticket (Create de v1): grupo → categoría, las preguntas propias de la categoría (módulo de
 * SIGA o aplicación), título, descripción, sede, equipo y adjuntos. Al enviar dice qué falta; si el equipo elegido es una
 * computadora, antes confirma su acceso remoto. Sin equipo elegido, el técnico lo elige entre los de quien reporta.
 */
@Component({
  selector: 'nx-nuevo-ticket',
  imports: [BotonRecorrido, SelectorBuscable, FormsModule, RouterLink, NgIcon, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports, IconoCategoria, SelectorAdjuntos],
  providers: [provideIcons({ lucideArrowLeft, lucideSend, lucideLightbulb, lucideWrench, lucideLayoutGrid, lucideMonitorSmartphone, lucidePlus, lucideTrash2 })],
  templateUrl: './nuevo-ticket.html',
})
export class NuevoTicket implements OnInit {
  /** ?equipo=OSFLAP0001 desde "Tiene un problema" de Mis equipos: ese equipo ya elegido */
  readonly equipo = input<string>();

  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  private readonly router = inject(Router);

  protected readonly grupos = GRUPOS;
  protected readonly actualizaciones = ACTUALIZACIONES_SIGA;
  protected readonly pasos = PASOS_ATENCION;
  protected readonly consejos = CONSEJOS;

  readonly opciones = signal<FormularioTicket | null>(null);
  readonly grupo = signal<GrupoTicket>('soporte');
  readonly categoriaId = signal<number | null>(null);
  readonly adjuntos = signal<File[]>([]);
  titulo = '';
  descripcion = '';
  moduloSigaId: number | null = null;
  actualizacionSiga = '';
  aplicacionInternaId: number | null = null;
  sedeId: number | null = null;
  equipoId: number | null = null;

  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  readonly categoriasDelGrupo = computed(() => (this.opciones()?.categorias ?? []).filter((c) => c.grupo === this.grupo()));
  readonly categoria = computed(() => this.opciones()?.categorias.find((c) => c.id === this.categoriaId()) ?? null);

  async ngOnInit(): Promise<void> {
    try {
      const opciones = await this.http.get<FormularioTicket>(`${API_TICKETS}/formulario`);
      this.opciones.set(opciones);
      this.sedeId = opciones.sedeUsuario;
      this.equipoId = opciones.misEquipos.find((e) => e.etiqueta === this.equipo())?.id ?? null;
    } catch (error) {
      avisos.error(error);
    }
  }

  elegirGrupo(grupo: GrupoTicket): void {
    this.grupo.set(grupo);
    if (this.categoria()?.grupo !== grupo) {
      this.categoriaId.set(null);
    }
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  errorAdjuntos(): string | undefined {
    return errorDeAdjuntos(this.errores());
  }

  /** Ctrl+V de una captura en la descripción: la imagen se suma a los adjuntos (el texto se pega normal). */
  pegar(evento: ClipboardEvent): void {
    const imagenes = imagenesPegadas(evento.clipboardData);
    if (imagenes.length === 0) {
      return;
    }
    evento.preventDefault();
    this.adjuntos.update((actuales) => [...actuales, ...imagenes]);
    const limites = this.opciones()?.limitesAdjuntos;
    const error = limites ? revisarArchivos(this.adjuntos(), limites) : null;
    this.errores.update(({ adjuntos: _anterior, ...resto }) => (error ? { ...resto, adjuntos: error } : resto));
  }

  /** El equipo elegido en el formulario */
  equipoElegido(): EquipoElegible | null {
    return this.opciones()?.misEquipos.find((e) => e.id === this.equipoId) ?? null;
  }

  // ── Acceso remoto: si el equipo elegido es una computadora, antes de enviar se confirma (o se completa)

  /** La ventana del acceso remoto: confirmar los guardados o escribirlos */
  readonly remoto = signal<'confirmar' | 'editar' | null>(null);
  /** Lo que se escribe en la ventana: programa e ID */
  accesos: AccesoRemoto[] = [];
  readonly errorRemoto = signal<string | null>(null);

  readonly herramientas = computed(() => Object.entries(this.opciones()?.herramientasRemotas ?? {}).map(([valor, nombre]) => ({ valor, nombre })));

  /** El ícono del programa de acceso remoto, o null si no tiene */
  iconoHerramienta(valor: string): string | null {
    const ruta = this.opciones()?.iconosHerramientas?.[valor];

    return ruta ? `${this.apiUrl}${ruta}` : null;
  }

  nombreHerramienta(valor: string): string {
    return this.opciones()?.herramientasRemotas[valor] ?? valor;
  }

  /** Abre la ventana con los accesos guardados del equipo elegido, o una fila vacía (con el primer programa) para escribirlos */
  private abrirRemoto(): void {
    const guardados = this.equipoElegido()?.accesos ?? [];
    this.errorRemoto.set(null);
    this.accesos = guardados.length ? guardados.map((a) => ({ ...a })) : [{ herramienta: this.herramientas()[0]?.valor ?? 'Otro', codigo: '' }];
    this.remoto.set(guardados.length ? 'confirmar' : 'editar');
  }

  agregarAcceso(): void {
    const usadas = new Set(this.accesos.map((a) => a.herramienta));
    const libre = this.herramientas().find((h) => !usadas.has(h.valor));
    if (libre) {
      this.accesos = [...this.accesos, { herramienta: libre.valor, codigo: '' }];
    }
  }

  quitarAcceso(indice: number): void {
    this.accesos = this.accesos.filter((_, i) => i !== indice);
  }

  cerrarRemoto(): void {
    if (!this.guardando()) {
      this.remoto.set(null);
    }
  }

  /** "Sí, están bien": se envía sin tocar los accesos del equipo */
  async confirmarRemoto(): Promise<void> {
    await this.crear(null);
  }

  /** Envía con los accesos escritos: al menos uno, cada programa una vez y con su ID */
  async guardarRemoto(): Promise<void> {
    const accesos = this.accesos.map((a) => ({ herramienta: a.herramienta, codigo: a.codigo.trim() }));
    const programas = accesos.map((a) => a.herramienta);
    if (accesos.length === 0) {
      this.errorRemoto.set('Agrega al menos un acceso remoto.');
    } else if (accesos.some((a) => !a.codigo)) {
      this.errorRemoto.set('Escribe el ID de cada programa.');
    } else if (new Set(programas).size !== programas.length) {
      this.errorRemoto.set('Elegiste el mismo programa dos veces.');
    } else {
      await this.crear(accesos);
    }
  }

  /** Lo que falta o está mal antes de enviar (lo mismo que revisa el servidor) */
  private revisar(): Record<string, string> {
    const errores: Record<string, string> = {};
    if (!this.categoria()) {
      errores['categoriaId'] = 'Elige de qué se trata tu problema.';
    }
    const titulo = this.titulo.trim();
    if (!titulo) {
      errores['titulo'] = 'Escribe un título corto para tu problema.';
    } else if (titulo.length < 5) {
      errores['titulo'] = 'El título debe tener al menos 5 caracteres.';
    }
    const descripcion = this.descripcion.trim();
    if (!descripcion) {
      errores['descripcion'] = 'Cuéntanos qué pasa.';
    } else if (descripcion.length < 10) {
      errores['descripcion'] = 'Describe el problema con un poco más de detalle.';
    }
    const opciones = this.opciones();
    const errorArchivos = opciones ? revisarArchivos(this.adjuntos(), opciones.limitesAdjuntos) : null;
    if (errorArchivos) {
      errores['adjuntos'] = errorArchivos;
    }

    return errores;
  }

  /** "Enviar ticket": dice qué falta; con una computadora elegida, antes confirma su acceso remoto */
  async enviar(): Promise<void> {
    if (!this.opciones()) {
      return;
    }
    const errores = this.revisar();
    this.errores.set(errores);
    const pendientes = Object.values(errores);
    if (pendientes.length) {
      avisos.error(pendientes.length === 1 ? pendientes[0] : `Completa lo que falta (${pendientes.length}): ${pendientes.join(' ')}`);
      // Lleva al primer campo con observación
      setTimeout(() => document.querySelector('[data-error-ticket]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    if (this.equipoElegido()?.admiteRemoto) {
      this.abrirRemoto();
    } else {
      await this.crear(null);
    }
  }

  /** Crea el ticket; con accesos, se guardan en el equipo elegido */
  private async crear(accesos: AccesoRemoto[] | null): Promise<void> {
    const categoria = this.categoria()!;
    this.guardando.set(true);
    this.errores.set({});
    const envio = new FormData();
    envio.append(
      'datos',
      parteJson({
        categoriaId: categoria.id,
        titulo: this.titulo,
        descripcion: this.descripcion,
        moduloSigaId: categoria.pregunta === 'modulo_siga' ? this.moduloSigaId : null,
        actualizacionSiga: categoria.pregunta === 'modulo_siga' && this.actualizacionSiga ? this.actualizacionSiga : null,
        aplicacionInternaId: categoria.pregunta === 'aplicacion' ? this.aplicacionInternaId : null,
        sedeId: this.sedeId,
        equipoId: this.equipoId,
        equipoAccesoId: accesos ? this.equipoId : null,
        accesosRemotos: accesos,
      }),
    );
    for (const archivo of this.adjuntos()) {
      envio.append('adjuntos', archivo, archivo.name);
    }

    try {
      const creado = await this.http.post<{ id: number; codigo: string }>(API_TICKETS, envio);
      this.remoto.set(null);
      avisos.exito(`Ticket ${creado.codigo} registrado. TI ya lo tiene en su bandeja.`);
      this.router.navigate(['/soporte/tickets', creado.id]);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      if (errorApi.estado === 422) {
        this.errores.set(errorApi.errores);
        // Lo del acceso remoto se corrige en la ventana; lo demás, en el formulario
        const delRemoto = errorApi.errores['accesosRemotos'] ?? errorApi.errores['equipoAccesoId'];
        if (delRemoto) {
          this.errorRemoto.set(delRemoto);
          this.remoto.set('editar');
          return;
        }
      }
      this.remoto.set(null);
      avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
