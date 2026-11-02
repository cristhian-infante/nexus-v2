import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../compartido/confirmacion';
import { ApiService, ErrorApi } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';

const API = '/api/sistema/carga-inicial';
const API_FOTOS = `${API}/fotos`;
/** Lo mismo que acepta el backend (FotosListaMicrosoft.MAXIMO_ZIP) */
const MAXIMO_ZIP = 500 * 1024 * 1024;

interface Estado {
  disponible: boolean;
  motivo: string | null;
}

interface Resultado {
  guardado: boolean;
  /** existentes: de las cargadas, las que ya estaban en la base (p. ej. desde RR.HH.) y se reutilizan */
  hojas: { hoja: string; filas: number; cargadas: number; existentes: number }[];
  problemas: { hoja: string; fila: number; columna: string | null; mensaje: string }[];
  totalProblemas: number;
}

/** Resumen de la importación de fotos de la lista de Microsoft (FotosListaMicrosoft.Resultado). */
interface ResultadoFotos {
  guardado: boolean;
  archivos: number;
  emparejadas: number;
  equiposActualizados: number;
  yaImportadas: number;
  totalSinEquipo: number;
  sinEquipo: string[];
  equiposSinArchivo: number;
  ejemplosSinArchivo: string[];
  totalErrores: number;
  errores: { archivo: string; mensaje: string }[];
}

/**
 * Carga inicial de una base nueva desde la plantilla de Excel (sistema.carga-inicial). Primero se
 * revisa (no guarda nada y muestra todos los errores por hoja, fila y columna); solo con la revisión
 * sin errores se puede cargar.
 */
@Component({
  selector: 'nx-carga-inicial',
  imports: [HlmBadgeImports, HlmButtonImports, HlmTableImports],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Carga inicial</h1>
        <p class="text-muted-foreground">
          Carga el inventario desde la plantilla de Excel: equipos, asignaciones y software. Lo que ya trajo RR.HH. (personas, empresas, sedes y cargos) se
          reutiliza, sin duplicarse.
        </p>
      </div>

      @if (estado(); as e) {
        @if (!e.disponible && !resultado()?.guardado) {
          <div class="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {{ e.motivo }}
          </div>
        } @else {
          <div class="grid gap-4 md:grid-cols-3">
            <div class="rounded-xl border bg-card p-4">
              <p class="text-xs font-semibold text-muted-foreground">Paso 1</p>
              <h2 class="font-semibold">Llena la plantilla</h2>
              <p class="mt-1 text-sm text-muted-foreground">
                Trae en gris lo que ya hay en Nexus (no se puede cambiar): agrega lo nuevo debajo. Cada columna se explica al pasar el mouse por su encabezado.
              </p>
              <a hlmBtn variant="outline" size="sm" class="mt-3" href="/api/sistema/carga-inicial/plantilla" download>
                <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/></svg>
                <span>Descargar plantilla</span>
              </a>
            </div>
            <div class="rounded-xl border bg-card p-4">
              <p class="text-xs font-semibold text-muted-foreground">Paso 2</p>
              <h2 class="font-semibold">Revísala</h2>
              <p class="mt-1 text-sm text-muted-foreground">Se prueba la carga completa sin guardar nada y se listan todos los errores.</p>
              <label class="mt-3 flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm hover:bg-muted">
                <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>
                <span class="truncate">{{ archivo()?.name ?? 'Elegir archivo .xlsx' }}</span>
                <input type="file" accept=".xlsx" class="sr-only" (change)="elegir($event)" />
              </label>
              <button hlmBtn size="sm" class="mt-3" [disabled]="!archivo() || procesando()" (click)="revisar()">
                {{ procesando() === 'revisar' ? 'Revisando...' : 'Revisar' }}
              </button>
            </div>
            <div class="rounded-xl border bg-card p-4">
              <p class="text-xs font-semibold text-muted-foreground">Paso 3</p>
              <h2 class="font-semibold">Cárgala</h2>
              <p class="mt-1 text-sm text-muted-foreground">Se habilita cuando la revisión no tiene errores. Lo que ya está en Nexus no se toca: solo se agrega lo nuevo.</p>
              <button hlmBtn size="sm" class="mt-3" [disabled]="!listaParaCargar() || procesando()" (click)="cargar()">
                {{ procesando() === 'cargar' ? 'Cargando...' : 'Cargar datos' }}
              </button>
            </div>
          </div>
        }
      } @else {
        <div class="h-40 animate-pulse rounded-xl bg-muted"></div>
      }

      @if (resultado(); as r) {
        @if (r.guardado) {
          <div class="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            Datos cargados: {{ totalCargadas() }} filas en {{ r.hojas.length }} hojas.
          </div>
        } @else if (r.totalProblemas === 0) {
          <div class="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            La plantilla no tiene errores: {{ totalCargadas() }} filas listas para cargar. No se guardó nada todavía.
          </div>
        }

        <div class="grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div hlmTableContainer class="rounded-xl border">
            <table hlmTable>
              <thead hlmTHead>
                <tr hlmTr>
                  <th hlmTh>Hoja</th>
                  <th hlmTh class="text-right">Filas</th>
                  <th hlmTh class="text-right">Correctas</th>
                  <th hlmTh class="text-right" title="Ya estaban en Nexus (p. ej. desde RR.HH.) y se reutilizan">Ya existían</th>
                </tr>
              </thead>
              <tbody hlmTBody>
                @for (h of r.hojas; track h.hoja) {
                  <tr hlmTr>
                    <td hlmTd class="font-mono text-xs">{{ h.hoja }}</td>
                    <td hlmTd class="text-right tabular-nums">{{ h.filas }}</td>
                    <td hlmTd class="text-right tabular-nums" [class.text-destructive]="h.cargadas < h.filas">{{ h.cargadas }}</td>
                    <td hlmTd class="text-right tabular-nums text-muted-foreground">{{ h.existentes }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          @if (r.totalProblemas > 0) {
            <div class="flex flex-col gap-2 max-lg:order-first">
              <p class="text-sm">
                <span hlmBadge variant="destructive">{{ r.totalProblemas }} {{ r.totalProblemas === 1 ? 'error' : 'errores' }}</span>
                <span class="ml-2 text-muted-foreground">No se guardó nada. Corrige la plantilla y vuelve a revisarla.</span>
              </p>
              <div hlmTableContainer class="max-h-[60vh] overflow-y-auto rounded-xl border">
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>Hoja</th>
                      <th hlmTh class="text-right">Fila</th>
                      <th hlmTh>Columna</th>
                      <th hlmTh>Problema</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (p of r.problemas; track $index) {
                      <tr hlmTr>
                        <td hlmTd class="font-mono text-xs">{{ p.hoja }}</td>
                        <td hlmTd class="text-right tabular-nums">{{ p.fila }}</td>
                        <td hlmTd class="font-mono text-xs">{{ p.columna ?? '—' }}</td>
                        <td hlmTd class="min-w-64 text-sm whitespace-normal">{{ p.mensaje }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (r.totalProblemas > r.problemas.length) {
                <p class="text-xs text-muted-foreground">Se muestran los primeros {{ r.problemas.length }}: corrígelos y vuelve a revisar para ver el resto.</p>
              }
            </div>
          }
        </div>
      }

      <section class="flex flex-col gap-4 border-t pt-6">
        <div>
          <h2 class="text-xl font-bold tracking-tight">Fotos de la lista de Microsoft</h2>
          <p class="text-muted-foreground">
            La columna "Foto" de la lista "Inventario de Equipos" no se pudo traer: cada equipo quedó con la línea "Foto (lista de Microsoft): ..." en sus
            notas. Sube los adjuntos en un ZIP y cada foto se guarda como evidencia frontal del registro inicial del equipo que tiene ese nombre de archivo.
          </p>
        </div>

        <div class="grid gap-4 md:grid-cols-3">
          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs font-semibold text-muted-foreground">Paso 1</p>
            <h3 class="font-semibold">Descarga los adjuntos</h3>
            <ul class="mt-1 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
              <li>
                Las fotos son adjuntos de cada elemento de la lista (OneDrive no sincroniza listas). Bájalos todos a una carpeta con un flujo de
                Power Automate (por cada elemento, copiar sus adjuntos a OneDrive) o con un script de PnP PowerShell de TI.
              </li>
              <li>Comprime todo en un ZIP de hasta 500 MB (si pesa más, divídelo). Las carpetas no importan: se usa el nombre del archivo.</li>
              <li>No cambies los nombres de los archivos.</li>
            </ul>
          </div>
          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs font-semibold text-muted-foreground">Paso 2</p>
            <h3 class="font-semibold">Revisa el ZIP</h3>
            <p class="mt-1 text-sm text-muted-foreground">Se emparejan las fotos con los equipos sin guardar nada.</p>
            <label class="mt-3 flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm hover:bg-muted">
              <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>
              <span class="truncate">{{ zip()?.name ?? 'Elegir archivo .zip' }}</span>
              <input type="file" accept=".zip,application/zip" class="sr-only" (change)="elegirZip($event)" />
            </label>
            <button hlmBtn size="sm" class="mt-3" [disabled]="!zip() || procesandoFotos()" (click)="revisarFotos()">
              {{ procesandoFotos() === 'revisar' ? 'Revisando...' : 'Revisar' }}
            </button>
          </div>
          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs font-semibold text-muted-foreground">Paso 3</p>
            <h3 class="font-semibold">Carga las fotos</h3>
            <p class="mt-1 text-sm text-muted-foreground">
              Las fotos con error se saltan y las demás se cargan. Puedes volver a subir el mismo ZIP: lo que ya se importó no se duplica.
            </p>
            <button hlmBtn size="sm" class="mt-3" [disabled]="!fotosListas() || procesandoFotos()" (click)="cargarFotos()">
              {{ procesandoFotos() === 'cargar' ? 'Cargando...' : 'Cargar fotos' }}
            </button>
          </div>
        </div>

        @if (resultadoFotos(); as f) {
          @if (f.guardado) {
            <div class="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              Fotos cargadas: {{ f.emparejadas }} en {{ f.equiposActualizados }} equipos.
            </div>
          } @else {
            <div class="rounded-xl border bg-card p-4 text-sm">
              {{ f.emparejadas }} fotos listas para cargar en {{ f.equiposActualizados }} equipos. No se guardó nada todavía.
            </div>
          }

          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div class="rounded-xl border bg-card p-3">
              <p class="text-xs text-muted-foreground">Archivos en el ZIP</p>
              <p class="text-2xl font-semibold tabular-nums">{{ f.archivos }}</p>
            </div>
            <div class="rounded-xl border bg-card p-3">
              <p class="text-xs text-muted-foreground">{{ f.guardado ? 'Fotos cargadas' : 'Fotos emparejadas' }}</p>
              <p class="text-2xl font-semibold tabular-nums">{{ f.emparejadas }}</p>
            </div>
            <div class="rounded-xl border bg-card p-3">
              <p class="text-xs text-muted-foreground">Ya importadas antes</p>
              <p class="text-2xl font-semibold tabular-nums">{{ f.yaImportadas }}</p>
            </div>
            <div class="rounded-xl border bg-card p-3">
              <p class="text-xs text-muted-foreground">Archivos sin equipo</p>
              <p class="text-2xl font-semibold tabular-nums">{{ f.totalSinEquipo }}</p>
            </div>
            <div class="rounded-xl border bg-card p-3">
              <p class="text-xs text-muted-foreground">Equipos sin su foto en el ZIP</p>
              <p class="text-2xl font-semibold tabular-nums">{{ f.equiposSinArchivo }}</p>
            </div>
          </div>

          @if (f.totalErrores > 0) {
            <div class="flex flex-col gap-2">
              <p class="text-sm">
                <span hlmBadge variant="destructive">{{ f.totalErrores }} {{ f.totalErrores === 1 ? 'error' : 'errores' }}</span>
                <span class="ml-2 text-muted-foreground">Estos archivos no se cargan.</span>
              </p>
              <div hlmTableContainer class="max-h-[50vh] overflow-y-auto rounded-xl border">
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>Archivo</th>
                      <th hlmTh>Problema</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (e of f.errores; track $index) {
                      <tr hlmTr>
                        <td hlmTd class="font-mono text-xs break-all whitespace-normal">{{ e.archivo }}</td>
                        <td hlmTd class="min-w-64 text-sm whitespace-normal">{{ e.mensaje }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (f.totalErrores > f.errores.length) {
                <p class="text-xs text-muted-foreground">Se muestran los primeros {{ f.errores.length }}.</p>
              }
            </div>
          }

          <div class="grid gap-4 lg:grid-cols-2">
            @if (f.totalSinEquipo > 0) {
              <div class="rounded-xl border bg-card p-4">
                <h3 class="font-semibold">Archivos sin equipo</h3>
                <p class="text-sm text-muted-foreground">Ningún equipo espera una foto con ese nombre.</p>
                <ul class="mt-2 max-h-60 overflow-y-auto font-mono text-xs break-all">
                  @for (nombre of f.sinEquipo; track $index) {
                    <li>{{ nombre }}</li>
                  }
                </ul>
                @if (f.totalSinEquipo > f.sinEquipo.length) {
                  <p class="mt-1 text-xs text-muted-foreground">Y {{ f.totalSinEquipo - f.sinEquipo.length }} más.</p>
                }
              </div>
            }
            @if (f.equiposSinArchivo > 0) {
              <div class="rounded-xl border bg-card p-4">
                <h3 class="font-semibold">Equipos sin su foto en el ZIP</h3>
                <p class="text-sm text-muted-foreground">Siguen esperando la foto de su línea en las notas.</p>
                <ul class="mt-2 max-h-60 overflow-y-auto font-mono text-xs break-all">
                  @for (ejemplo of f.ejemplosSinArchivo; track $index) {
                    <li>{{ ejemplo }}</li>
                  }
                </ul>
                @if (f.equiposSinArchivo > f.ejemplosSinArchivo.length) {
                  <p class="mt-1 text-xs text-muted-foreground">Y {{ f.equiposSinArchivo - f.ejemplosSinArchivo.length }} más.</p>
                }
              </div>
            }
          </div>
        }
      </section>
    </div>
  `,
})
export class CargaInicial implements OnInit {
  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly estado = signal<Estado | null>(null);
  readonly archivo = signal<File | null>(null);
  readonly resultado = signal<Resultado | null>(null);
  readonly procesando = signal<'revisar' | 'cargar' | null>(null);
  /** El archivo que pasó la revisión sin errores: solo ese se puede cargar */
  private readonly revisado = signal<File | null>(null);

  readonly zip = signal<File | null>(null);
  readonly resultadoFotos = signal<ResultadoFotos | null>(null);
  readonly procesandoFotos = signal<'revisar' | 'cargar' | null>(null);
  /** El ZIP que ya se revisó: solo ese se puede cargar */
  private readonly zipRevisado = signal<File | null>(null);
  readonly fotosListas = computed(() => !!this.zip() && this.zipRevisado() === this.zip() && (this.resultadoFotos()?.emparejadas ?? 0) > 0);

  readonly listaParaCargar = computed(() => !!this.archivo() && this.revisado() === this.archivo());
  readonly totalCargadas = computed(() => (this.resultado()?.hojas ?? []).reduce((total, h) => total + h.cargadas, 0));

  async ngOnInit(): Promise<void> {
    try {
      this.estado.set(await this.http.get<Estado>(API));
    } catch (error) {
      avisos.error(error);
    }
  }

  elegir(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    this.archivo.set(entrada.files?.[0] ?? null);
    this.resultado.set(null);
    entrada.value = '';
  }

  async revisar(): Promise<void> {
    const archivo = this.archivo();
    if (!archivo) {
      return;
    }
    const resultado = await this.enviar(`${API}/revisar`, archivo, 'revisar');
    this.revisado.set(resultado && resultado.totalProblemas === 0 ? archivo : null);
  }

  async cargar(): Promise<void> {
    const archivo = this.archivo();
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Cargar datos',
      mensaje: `Se cargarán ${this.totalCargadas()} filas (las que ya existían se reutilizan sin cambios).`,
      textoConfirmar: 'Cargar',
    });
    if (!archivo || !confirmado) {
      return;
    }
    const resultado = await this.enviar(API, archivo, 'cargar');
    if (resultado?.guardado) {
      avisos.exito('Datos cargados.');
      this.revisado.set(null);
      this.estado.set(await this.http.get<Estado>(API));
    }
  }

  elegirZip(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    this.zip.set(entrada.files?.[0] ?? null);
    this.resultadoFotos.set(null);
    this.zipRevisado.set(null);
    entrada.value = '';
  }

  async revisarFotos(): Promise<void> {
    const zip = this.zip();
    if (!zip) {
      return;
    }
    const resultado = await this.enviarFotos(`${API_FOTOS}/revisar`, zip, 'revisar');
    this.zipRevisado.set(resultado ? zip : null);
  }

  async cargarFotos(): Promise<void> {
    const zip = this.zip();
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Cargar fotos',
      mensaje: `Se cargarán ${this.resultadoFotos()?.emparejadas ?? 0} fotos como evidencia del registro inicial de cada equipo.`,
      textoConfirmar: 'Cargar',
    });
    if (!zip || !confirmado) {
      return;
    }
    const resultado = await this.enviarFotos(API_FOTOS, zip, 'cargar');
    if (resultado) {
      avisos.exito(`Fotos cargadas: ${resultado.emparejadas}.`);
      this.zipRevisado.set(null);
    }
  }

  /** El ZIP va como cuerpo del pedido (no como formulario), así el backend acepta hasta 500 MB. */
  private async enviarFotos(ruta: string, zip: File, accion: 'revisar' | 'cargar'): Promise<ResultadoFotos | null> {
    if (zip.size > MAXIMO_ZIP) {
      avisos.error(new ErrorApi(422, 'El ZIP no debe pesar más de 500 MB. Divídelo en varios ZIP más pequeños.'));

      return null;
    }
    this.procesandoFotos.set(accion);
    try {
      const resultado = await this.http.post<ResultadoFotos>(ruta, zip);
      this.resultadoFotos.set(resultado);

      return resultado;
    } catch (error) {
      avisos.error(ErrorApi.desde(error));

      return null;
    } finally {
      this.procesandoFotos.set(null);
    }
  }

  private async enviar(ruta: string, archivo: File, accion: 'revisar' | 'cargar'): Promise<Resultado | null> {
    const envio = new FormData();
    envio.append('archivo', archivo);
    this.procesando.set(accion);
    try {
      const resultado = await this.http.post<Resultado>(ruta, envio);
      this.resultado.set(resultado);

      return resultado;
    } catch (error) {
      avisos.error(ErrorApi.desde(error));

      return null;
    } finally {
      this.procesando.set(null);
    }
  }
}
