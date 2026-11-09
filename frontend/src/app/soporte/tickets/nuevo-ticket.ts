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
 * SIGA o aplicación), título, descripción, sede, equipo y adjuntos.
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

  // ── Acceso remoto: antes de enviar se confirma (o se completa) para que TI pueda conectarse

  /** La ventana del acceso remoto: confirmar los guardados o escribirlos */
  readonly remoto = signal<'confirmar' | 'editar' | null>(null);
  /** El equipo al que corresponden los accesos (null: no tiene equipo; quedan escritos en el ticket) */
  equipoAccesoId: number | null = null;
  /** Lo que se escribe en la ventana: programa e ID */
  accesos: AccesoRemoto[] = [];
  readonly errorRemoto = signal<string | null>(null);

  readonly herramientas = computed(() => Object.entries(this.opciones()?.herramientasRemotas ?? {}).map(([valor, nombre]) => ({ valor, nombre })));

  nombreHerramienta(valor: string): string {
    return this.opciones()?.herramientasRemotas[valor] ?? valor;
  }

  equipoDeAcceso(): EquipoElegible | null {
    return this.opciones()?.misEquipos.find((e) => e.id === this.equipoAccesoId) ?? null;
  }

  /** Abre la ventana: con el equipo elegido (o el único que tiene) muestra sus accesos para confirmarlos */
  private abrirRemoto(): void {
    const mios = this.opciones()?.misEquipos ?? [];
    this.equipoAccesoId = this.equipoId ?? (mios.length === 1 ? mios[0].id : null);
    this.prepararAccesos();
  }

  /** Al cambiar de equipo en la ventana: sus accesos, o una fila vacía para escribirlos */
  prepararAccesos(): void {
    const guardados = this.equipoDeAcceso()?.accesos ?? [];
    this.errorRemoto.set(null);
    this.accesos = guardados.length ? guardados.map((a) => ({ ...a })) : [{ herramienta: 'Rustdesk', codigo: '' }];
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
    } else if ((this.opciones()?.misEquipos.length ?? 0) > 1 && this.equipoAccesoId === null) {
      this.errorRemoto.set('Elige de qué equipo son estos datos.');
    } else {
      await this.crear(accesos);
    }
  }

  async enviar(): Promise<void> {
    const opciones = this.opciones();
    const categoria = this.categoria();
    if (!opciones || !categoria) {
      this.errores.set({ categoriaId: 'Elige de qué se trata tu problema.' });
      return;
    }
    const errorArchivos = revisarArchivos(this.adjuntos(), opciones.limitesAdjuntos);
    if (errorArchivos) {
      this.errores.set({ adjuntos: errorArchivos });
      return;
    }
    this.abrirRemoto();
  }

  /** Crea el ticket; con accesos, se guardan en el equipo elegido (o se escriben en el ticket si no tiene) */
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
        equipoAccesoId: accesos ? this.equipoAccesoId : null,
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
