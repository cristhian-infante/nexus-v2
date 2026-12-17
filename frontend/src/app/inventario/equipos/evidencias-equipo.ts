import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ConfirmacionService } from '../../compartido/confirmacion';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { TomarFoto } from '../../compartido/tomar-foto';

interface Evidencia {
  id: number;
  categoria: string;
  tipoEvento: string;
  nombreOriginal: string | null;
  mimeType: string | null;
  tamanoBytes: number | null;
  notas: string | null;
  creadoEn: string;
  creadoPor: string | null;
}

const CATEGORIAS: Record<string, string> = {
  FRONTAL: 'Frontal',
  TRASERA: 'Trasera',
  LATERAL: 'Lateral',
  TECLADO: 'Teclado',
  PANTALLA: 'Pantalla',
  NUMERO_SERIE: 'N° de serie',
  DEFECTO: 'Defecto',
  OTRO: 'Otro',
};

const EVENTOS: Record<string, string> = {
  REGISTRO_INICIAL: 'Registro inicial',
  ENTREGA: 'Entrega',
  DEVOLUCION: 'Devolución',
  MANTENIMIENTO: 'Mantenimiento',
  BAJA: 'Baja',
  INSPECCION: 'Inspección',
  SOPORTE: 'Soporte',
};

/** Límite del navegador (v1): el servidor acepta hasta 10 MB y revisa el contenido */
const MAXIMO_MB = 8;
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/** Fotos de evidencia del equipo en su ficha: galería, subida y borrado. */
@Component({
  selector: 'nx-evidencias-equipo',
  imports: [TomarFoto, SelectorBuscable, DatePipe, FormsModule, HlmButtonImports, HlmDialogImports, HlmLabelImports, HlmTextareaImports],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h2 class="font-semibold">Evidencias</h2>
        @if (puedeSubir()) {
          <button hlmBtn size="sm" variant="outline" (click)="abrirSubida()">Agregar fotos</button>
        }
      </div>

      @if (evidencias() === null) {
        <div class="h-24 animate-pulse rounded-md bg-muted"></div>
      } @else if (evidencias()!.length === 0) {
        <p class="text-sm text-muted-foreground">Sin fotos de evidencia.</p>
      } @else {
        @for (grupo of porEvento(); track grupo.evento) {
          <h3 class="mt-3 mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{{ eventos[grupo.evento] ?? grupo.evento }}</h3>
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            @for (ev of grupo.fotos; track ev.id) {
              <figure class="group relative overflow-hidden rounded-md border">
                <button type="button" class="block w-full" (click)="ampliada.set(ev)">
                  <img [src]="url(ev)" [alt]="categorias[ev.categoria] ?? ev.categoria" loading="lazy" class="aspect-square w-full object-cover" />
                </button>
                <figcaption class="p-1.5 text-xs">
                  <span class="font-medium">{{ categorias[ev.categoria] ?? ev.categoria }}</span>
                  @if (ev.notas) {
                    <span class="block truncate text-muted-foreground" [title]="ev.notas">{{ ev.notas }}</span>
                  }
                </figcaption>
                @if (puedeEditar()) {
                  <button
                    type="button"
                    class="absolute top-1 right-1 rounded bg-background/90 px-1.5 text-xs text-destructive opacity-0 shadow group-hover:opacity-100 focus:opacity-100"
                    (click)="eliminar(ev)"
                  >
                    Eliminar
                  </button>
                }
              </figure>
            }
          </div>
        }
      }
    </section>

    <!-- Foto ampliada -->
    <hlm-dialog [state]="ampliada() ? 'open' : 'closed'" (closed)="ampliada.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-3xl">
        @if (ampliada(); as ev) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>{{ categorias[ev.categoria] ?? ev.categoria }} · {{ eventos[ev.tipoEvento] ?? ev.tipoEvento }}</h3>
            <p hlmDialogDescription>Subida el {{ ev.creadoEn | date: 'dd/MM/yyyy HH:mm' }} por {{ ev.creadoPor ?? '—' }}</p>
          </hlm-dialog-header>
          <img [src]="url(ev)" [alt]="ev.nombreOriginal ?? 'Evidencia'" class="max-h-[70vh] w-full rounded-md object-contain" />
          @if (ev.notas) {
            <p class="text-sm">{{ ev.notas }}</p>
          }
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <!-- Subida -->
    <hlm-dialog [state]="subiendo() ? 'open' : 'closed'" (closed)="subiendo.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        <form class="space-y-4" (ngSubmit)="subir()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Agregar fotos a {{ etiqueta() }}</h3>
            <p hlmDialogDescription>Hasta 2 fotos por categoría y evento; JPG, PNG, WEBP o HEIC de hasta {{ maximoMb }} MB.</p>
          </hlm-dialog-header>

          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label hlmLabel for="evento">Evento</label>
              <select id="evento" name="evento" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="evento">
                @for (e of listaEventos; track e[0]) {
                  <option [value]="e[0]">{{ e[1] }}</option>
                }
              </select>
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="categoria">Categoría</label>
              <select id="categoria" name="categoria" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [(ngModel)]="categoria">
                @for (c of listaCategorias; track c[0]) {
                  <option [value]="c[0]">{{ c[1] }}</option>
                }
              </select>
            </div>
          </div>

          <div class="space-y-1.5">
            <label hlmLabel for="fotos">Fotos</label>
            <div class="flex flex-wrap items-center gap-2">
              <input id="fotos" type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif" class="block min-w-0 flex-1 text-sm" (change)="elegir($any($event.target))" />
              <nx-tomar-foto (foto)="agregarFoto($event)" />
            </div>
            @if (elegidas().length > 0) {
              <p class="text-xs text-muted-foreground">{{ elegidas().length === 1 ? '1 foto lista para subir' : elegidas().length + ' fotos listas para subir' }}: {{ nombresElegidas() }}</p>
            }
            @if (errores()['archivo']) {
              <p class="text-sm text-destructive">{{ errores()['archivo'] }}</p>
            }
            @if (errores()['categoria']) {
              <p class="text-sm text-destructive">{{ errores()['categoria'] }}</p>
            }
          </div>

          <div class="space-y-1.5">
            <label hlmLabel for="notas">Notas (opcional)</label>
            <textarea hlmTextarea id="notas" name="notas" rows="2" maxlength="1000" class="w-full" [(ngModel)]="notas"></textarea>
          </div>

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="subiendo.set(false)">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="elegidas().length === 0 || guardando()">
              {{ guardando() ? 'Subiendo...' : elegidas().length > 1 ? 'Subir ' + elegidas().length + ' fotos' : 'Subir foto' }}
            </button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class EvidenciasEquipo implements OnInit {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  readonly etiqueta = input.required<string>();
  readonly puedeSubir = input(false);
  readonly puedeEditar = input(false);

  protected readonly categorias = CATEGORIAS;
  protected readonly eventos = EVENTOS;
  protected readonly listaCategorias = Object.entries(CATEGORIAS);
  protected readonly listaEventos = Object.entries(EVENTOS);
  protected readonly maximoMb = MAXIMO_MB;

  readonly evidencias = signal<Evidencia[] | null>(null);
  readonly ampliada = signal<Evidencia | null>(null);
  readonly subiendo = signal(false);
  readonly guardando = signal(false);
  readonly elegidas = signal<File[]>([]);
  readonly errores = signal<Record<string, string>>({});
  evento = 'INSPECCION';
  categoria = 'FRONTAL';
  notas = '';

  /** Agrupadas por evento, en el orden de los eventos */
  readonly porEvento = computed(() => {
    const evidencias = this.evidencias() ?? [];

    return Object.keys(EVENTOS)
      .map((evento) => ({ evento, fotos: evidencias.filter((e) => e.tipoEvento === evento) }))
      .filter((grupo) => grupo.fotos.length > 0);
  });

  ngOnInit(): void {
    this.cargar();
  }

  url(evidencia: Evidencia): string {
    // Las imágenes no pasan por ApiService: llevan la base de la API a mano
    return `${this.apiUrl}${this.ruta()}/${evidencia.id}/archivo`;
  }

  abrirSubida(): void {
    this.elegidas.set([]);
    this.errores.set({});
    this.notas = '';
    this.subiendo.set(true);
  }

  elegir(entrada: HTMLInputElement): void {
    this.validarYElegir(Array.from(entrada.files ?? []));
  }

  /** La foto tomada con la cámara se suma a las elegidas */
  agregarFoto(foto: File): void {
    this.validarYElegir([...this.elegidas(), foto]);
  }

  protected nombresElegidas(): string {
    return this.elegidas().map((archivo) => archivo.name).join(', ');
  }

  private validarYElegir(archivos: File[]): void {
    const invalida = archivos.find((a) => (a.type && !TIPOS.includes(a.type)) || a.size > MAXIMO_MB * 1024 * 1024);

    if (archivos.length > 2) {
      this.errores.set({ archivo: 'Elige como máximo 2 fotos por categoría.' });
      this.elegidas.set([]);
    } else if (invalida) {
      this.errores.set({ archivo: `${invalida.name}: debe ser JPG, PNG, WEBP o HEIC de hasta ${MAXIMO_MB} MB.` });
      this.elegidas.set([]);
    } else {
      this.errores.set({});
      this.elegidas.set(archivos);
    }
  }

  async subir(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    let subidas = 0;

    try {
      for (const archivo of this.elegidas()) {
        const datos = new FormData();
        datos.append('archivo', archivo);
        datos.append('categoria', this.categoria);
        datos.append('tipoEvento', this.evento);
        if (this.notas.trim()) {
          datos.append('notas', this.notas.trim());
        }
        await this.http.post(this.ruta(), datos);
        subidas++;
      }
      avisos.exito(subidas === 1 ? 'Foto subida.' : `${subidas} fotos subidas.`);
      this.subiendo.set(false);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
      if (subidas > 0) {
        await this.cargar();
      }
    }
  }

  async eliminar(evidencia: Evidencia): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar foto',
      mensaje: `Se borrará la foto "${CATEGORIAS[evidencia.categoria] ?? evidencia.categoria}" de ${EVENTOS[evidencia.tipoEvento] ?? evidencia.tipoEvento}.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });

    if (confirmado) {
      try {
        await this.http.delete(`${this.ruta()}/${evidencia.id}`);
        avisos.exito('Evidencia eliminada.');
        await this.cargar();
      } catch (error) {
        avisos.error(error);
      }
    }
  }

  private async cargar(): Promise<void> {
    try {
      this.evidencias.set(await this.http.get<Evidencia[]>(this.ruta()));
    } catch (error) {
      avisos.error(error);
    }
  }

  private ruta(): string {
    return `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/evidencias`;
  }
}
