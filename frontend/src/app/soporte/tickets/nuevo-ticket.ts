import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucideLayoutGrid, lucideLightbulb, lucideSend, lucideWrench } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { IconoCategoria, SelectorAdjuntos } from './piezas';
import { ACTUALIZACIONES_SIGA, API_TICKETS, FormularioTicket, GRUPOS, GrupoTicket, errorDeAdjuntos, imagenesPegadas, parteJson, revisarArchivos } from './tickets.modelo';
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
  imports: [BotonRecorrido, SelectorBuscable, FormsModule, RouterLink, NgIcon, HlmButtonImports, HlmInputImports, HlmLabelImports, HlmTextareaImports, IconoCategoria, SelectorAdjuntos],
  providers: [provideIcons({ lucideArrowLeft, lucideSend, lucideLightbulb, lucideWrench, lucideLayoutGrid })],
  templateUrl: './nuevo-ticket.html',
})
export class NuevoTicket implements OnInit {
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
      }),
    );
    for (const archivo of this.adjuntos()) {
      envio.append('adjuntos', archivo, archivo.name);
    }

    try {
      const creado = await this.http.post<{ id: number; codigo: string }>(API_TICKETS, envio);
      avisos.exito(`Ticket ${creado.codigo} registrado. TI ya lo tiene en su bandeja.`);
      this.router.navigate(['/soporte/tickets', creado.id]);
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
