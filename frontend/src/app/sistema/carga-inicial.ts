import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBrush, lucideClipboardList, lucideCloudDownload, lucideFileSpreadsheet, lucideTable, lucideUpload } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmProgressImports } from '@spartan-ng/helm/progress';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../compartido/confirmacion';
import { ApiService, ErrorApi } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { SesionService } from '../nucleo/sesion.service';
import { conMarca, nombreApp } from '../nucleo/marca';

const API = '/api/sistema/carga-inicial';

type Seccion = 'inventario' | 'listas' | 'solicitudes' | 'limpieza';

/** Las pestañas de la carga inicial */
const SECCIONES: { clave: Seccion; titulo: string; icono: string; descripcion: string; peligro?: boolean }[] = [
  {
    clave: 'inventario',
    titulo: 'Inventario',
    icono: 'lucideTable',
    descripcion: conMarca('Equipos, asignaciones y software desde la plantilla de Excel: descárgala, revísala y cárgala. También corrige lo que ya está en Nexus.'),
  },
  {
    clave: 'listas',
    titulo: 'Listas de Microsoft',
    icono: 'lucideCloudDownload',
    descripcion: 'La primera carga del inventario y las líneas, directo desde los CSV de las listas de Microsoft.',
  },
  {
    clave: 'solicitudes',
    titulo: 'Solicitudes',
    icono: 'lucideClipboardList',
    descripcion: 'Las solicitudes de accesos y equipos que vienen de la lista de Microsoft.',
  },
  {
    clave: 'limpieza',
    titulo: 'Limpieza',
    icono: 'lucideBrush',
    descripcion: conMarca('Borrar los equipos inactivos o vaciar Nexus para empezar de cero. Siempre con respaldo y confirmación: no se puede deshacer.'),
    peligro: true,
  },
];

/** Lo que responde la importación de la lista de solicitudes */
interface ImportacionSolicitudes {
  creadas: number;
  requierenAtencion: number;
  omitidas: number;
  avisos: string[];
  mensaje: string;
}

/** Solicitudes que vinieron de la lista de Microsoft (para borrarlas y volver a importar) */
interface Importadas {
  solicitudes: number;
  /** Las que tienen asignaciones de equipos enlazadas: las asignaciones se quedan */
  conAsignacion: number;
}

interface Estado {
  disponible: boolean;
  motivo: string | null;
}

/** Lo que lleva la revisión o carga en curso (lo informa el servidor) */
interface Progreso {
  fase: 'LEYENDO' | 'PROCESANDO' | 'TERMINANDO';
  hoja: string | null;
  numeroDeHoja: number;
  hojas: number;
  filas: number;
  totalFilas: number;
}

interface Resultado {
  guardado: boolean;
  /** existentes: de las cargadas, las que ya estaban en la base (p. ej. desde RR.HH.) y se reutilizan */
  hojas: {
    hoja: string;
    filas: number;
    cargadas: number;
    existentes: number;
    actualizadas: number;
  }[];
  problemas: { hoja: string; fila: number; columna: string | null; mensaje: string }[];
  totalProblemas: number;
  /** Correcciones a lo que ya estaba en Nexus (filas existentes de empresas, sedes, personas, modelos y equipos) */
  cambios: {
    hoja: string;
    fila: number;
    registro: string;
    columna: string;
    antes: string | null;
    despues: string | null;
  }[];
  totalCambios: number;
}

/** Lo que cuelga de los equipos inactivos (GET /equipos-inactivos) */
interface ResumenInactivos {
  equipos: number;
  asignaciones: number;
  actas: number;
  evidencias: number;
  informesBaja: number;
  mantenimientos: number;
  comprasItems: number;
}

/**
 * Carga inicial (sistema.carga-inicial), en pestañas: el inventario desde la plantilla de Excel (primero se revisa sin
 * guardar nada y solo con la revisión sin errores se carga), la primera carga desde las listas de Microsoft, la
 * importación de solicitudes y la limpieza (borrar inactivos o vaciar Nexus). La pestaña va en la URL (?seccion=).
 */
@Component({
  selector: 'nx-carga-inicial',
  imports: [RouterLink, NgIcon, HlmBadgeImports, HlmButtonImports, HlmProgressImports, HlmTableImports],
  providers: [provideIcons({ lucideBrush, lucideClipboardList, lucideCloudDownload, lucideFileSpreadsheet, lucideTable, lucideUpload })],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Carga inicial</h1>
        <p class="text-sm text-muted-foreground">
          Lo que se trae a {{ app }} de una vez: el inventario desde la plantilla de Excel o desde las listas de Microsoft y las
          solicitudes de la lista de Microsoft. Lo que ya está en {{ app }} se reutiliza sin duplicarse.
        </p>
      </div>

      <!-- Secciones: cada una en su pestaña (?seccion=) -->
      <nav class="flex gap-1 overflow-x-auto rounded-xl border bg-card p-1" aria-label="Secciones de la carga inicial">
        @for (s of secciones(); track s.clave) {
          <a
            [routerLink]="[]"
            [queryParams]="{ seccion: s.clave }"
            class="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition"
            [class]="
              seccion() === s.clave
                ? s.peligro
                  ? 'bg-red-500/10 text-red-700 dark:text-red-400'
                  : 'bg-primary/10 text-primary'
                : s.peligro
                  ? 'text-red-600/80 hover:bg-red-500/10 dark:text-red-400/80'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            "
            [attr.aria-current]="seccion() === s.clave ? 'page' : null"
          >
            <ng-icon [name]="s.icono" size="16" />
            {{ s.titulo }}
          </a>
        }
      </nav>
      <p class="-mt-1 text-sm text-muted-foreground">{{ seccionActual().descripcion }}</p>

      @switch (seccion()) {
        @case ('listas') {
          @if (estado(); as e) {
            @if (!e.disponible && !resultado()?.guardado) {
                <div
                  class="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {{ e.motivo }}
                </div>

            } @else if (listas()?.equipos || listas()?.lineas) {
              <section class="rounded-xl border border-primary/30 bg-primary/5 p-4">
                <p class="text-xs font-semibold tracking-wide text-primary uppercase">
                  Primera carga
                </p>
                <h2 class="font-semibold">Desde las listas de Microsoft</h2>
                <p class="mt-1 text-sm text-muted-foreground">
                  Sube los CSV exportados de las listas "Inventario de Equipos" y "Inventario de
                  Líneas" (juntos o por separado: si cargaste los equipos, puedes subir las líneas después). {{ app }} los cruza con lo que trajo la sincronización (empresas, sedes,
                  personas y usuarios): lo que coincide se reutiliza y lo que falta se agrega. Los
                  equipos inactivos no se cargan. Después, para corregir o agregar, usa la pestaña
                  Inventario.
                </p>
                <div class="mt-3 grid gap-3 sm:grid-cols-2">
                  @for (lista of tiposDeLista; track lista.clave) {
                    @if (!listas()?.[lista.clave]) {
                      <div class="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                        <span class="min-w-0 flex-1 truncate">
                          <span class="block text-xs">{{ lista.nombre }}</span>
                          Ya cargado: corrige o agrega con la plantilla
                        </span>
                      </div>
                    } @else {
                    <label
                      class="flex cursor-pointer items-center gap-2 rounded-md border border-dashed bg-card px-3 py-2 text-sm hover:bg-muted"
                    >
                      <svg
                        class="size-4 shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                        <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                      </svg>
                      <span class="min-w-0 flex-1 truncate">
                        <span class="block text-xs text-muted-foreground">{{ lista.nombre }}</span>
                        {{ csv()[lista.clave]?.name ?? 'Elegir archivo .csv' }}
                      </span>
                      <input
                        type="file"
                        accept=".csv"
                        class="sr-only"
                        (change)="elegirCsv(lista.clave, $event)"
                      />
                    </label>
                    }
                  }
                </div>
                <div class="mt-3 flex flex-wrap gap-2">
                  <button
                    hlmBtn
                    size="sm"
                    variant="outline"
                    [disabled]="!hayCsv() || procesando()"
                    (click)="revisarListas()"
                  >
                    {{ procesando() === 'revisar' && desdeListas() ? 'Revisando…' : 'Revisar' }}
                  </button>
                  <button
                    hlmBtn
                    size="sm"
                    [disabled]="!listasRevisadas() || procesando()"
                    (click)="cargarListas()"
                  >
                    {{ procesando() === 'cargar' && desdeListas() ? 'Cargando…' : 'Cargar' }}
                  </button>
                </div>
                @if (avisosDeListas().length) {
                  <details class="mt-3 rounded-md border bg-card p-3 text-sm">
                    <summary class="cursor-pointer font-medium">
                      Lo que conviene saber ({{ avisosDeListas().length }})
                    </summary>
                    <ul
                      class="mt-2 max-h-64 list-disc space-y-0.5 overflow-auto pl-5 text-muted-foreground"
                    >
                      @for (aviso of avisosDeListas(); track $index) {
                        <li>{{ aviso }}</li>
                      }
                    </ul>
                  </details>
                }
              </section>
            } @else {
              <div class="rounded-xl border bg-card p-6 text-center text-sm">
                <p class="font-medium">El inventario ya tiene equipos y líneas</p>
                <p class="mt-1 text-muted-foreground">
                  Las listas de Microsoft son solo para la primera carga. Para corregir o agregar, usa la plantilla.
                </p>
                <a hlmBtn variant="outline" size="sm" class="mt-3" [routerLink]="[]" [queryParams]="{ seccion: 'inventario' }">Ir a Inventario</a>
              </div>
            }
          } @else {
            <div class="h-40 animate-pulse rounded-xl bg-muted"></div>
          }
        }
        @case ('solicitudes') {
          <section class="rounded-xl border bg-card p-4">
            <h2 class="font-semibold">Importar la lista de solicitudes de Microsoft</h2>
            <p class="mt-1 text-sm text-muted-foreground">
              Sube el CSV exportado de la lista de solicitudes. Cada fila se crea como solicitud con su estado; las que ya
              están en {{ app }} (por su número) no se repiten. Las pendientes que no tienen quién las apruebe quedan en
              <span class="font-medium text-foreground">Sin aprobador</span>, para enviarlas a los aprobadores de su área.
            </p>
            <div class="mt-3 flex flex-wrap items-center gap-2">
              <label class="flex min-w-64 cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm hover:bg-muted">
                <ng-icon name="lucideFileSpreadsheet" size="16" class="shrink-0 text-muted-foreground" />
                <span class="truncate">{{ csvSolicitudes()?.name ?? 'Elegir archivo .csv' }}</span>
                <input type="file" accept=".csv,text/csv" class="sr-only" (change)="elegirSolicitudes($event)" />
              </label>
              <button hlmBtn size="sm" [disabled]="!csvSolicitudes() || importando()" (click)="importarSolicitudes()">
                <ng-icon name="lucideUpload" size="15" class="mr-1.5" /> {{ importando() ? 'Importando…' : 'Importar' }}
              </button>
            </div>
          </section>
          @if (importacion(); as i) {
            <section
              class="rounded-xl border p-4 text-sm"
              [class]="i.requierenAtencion ? 'border-amber-300 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/20' : 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/20'"
            >
              <p class="font-semibold">{{ i.mensaje }}</p>
              <ul class="mt-2 flex flex-wrap gap-2 text-xs">
                <li class="rounded-full bg-background px-2.5 py-1 font-medium">{{ i.creadas }} creadas</li>
                <li class="rounded-full bg-background px-2.5 py-1">{{ i.omitidas }} ya estaban</li>
                @if (i.requierenAtencion) {
                  <li class="rounded-full bg-amber-500/15 px-2.5 py-1 font-medium text-amber-800 dark:text-amber-300">
                    {{ i.requierenAtencion }} sin aprobador
                  </li>
                }
              </ul>
              @if (i.requierenAtencion) {
                <p class="mt-3">
                  <a class="font-medium text-primary underline" routerLink="/soporte/solicitudes" [queryParams]="{ vista: 'sin_aprobador' }"
                    >Ver las que no tienen aprobador</a
                  >: ábrelas y elige su área para enviarlas a sus aprobadores.
                </p>
              }
              @if (i.avisos.length) {
                <details class="mt-3 rounded-md border bg-card p-3">
                  <summary class="cursor-pointer font-medium">Lo que conviene saber ({{ i.avisos.length }})</summary>
                  <ul class="mt-2 max-h-64 list-disc space-y-0.5 overflow-auto pl-5 text-muted-foreground">
                    @for (aviso of i.avisos; track $index) {
                      <li>{{ aviso }}</li>
                    }
                  </ul>
                </details>
              }
            </section>
          }
          @if (importadas(); as x) {
            @if (x.solicitudes > 0) {
              <section class="rounded-xl border border-red-200 bg-card p-4 dark:border-red-900/60">
                <h2 class="font-semibold">¿Subiste una lista desactualizada?</h2>
                <p class="mt-1 text-sm text-muted-foreground">
                  Borra las <strong class="text-foreground">{{ x.solicitudes }}</strong> solicitudes que vinieron de la lista de Microsoft, con su
                  historial y sus avisos, y vuelve a importar el CSV al día. Las solicitudes creadas en {{ app }}, los equipos y sus
                  asignaciones no se tocan. No se puede deshacer.
                </p>
                @if (x.conAsignacion > 0) {
                  <p class="mt-2 text-sm text-amber-800 dark:text-amber-300">
                    {{ x.conAsignacion }} {{ x.conAsignacion === 1 ? 'tiene' : 'tienen' }} equipos asignados: esas asignaciones se quedan, solo
                    sin la solicitud de la que salieron.
                  </p>
                }
                <button hlmBtn size="sm" variant="destructive" class="mt-3" [disabled]="borrandoImportadas()" (click)="borrarImportadas()">
                  {{ borrandoImportadas() ? 'Borrando…' : 'Borrar las importadas' }}
                </button>
              </section>
            }
          }
        }
        @case ('limpieza') {
          <!-- Limpiar producción: los equipos dados de baja -->
          @if (inactivos(); as x) {
            <section class="rounded-xl border border-red-200 bg-card p-4 dark:border-red-900/60">
              <h2 class="font-semibold">Eliminar los equipos inactivos</h2>
              <p class="mt-1 text-sm text-muted-foreground">
                Para dejar {{ app }} solo con los equipos vigentes antes de cargar la data limpia. Se borran
                para siempre los equipos
                <strong>inactivos</strong> (dados de baja) y todo lo suyo: asignaciones con sus actas y
                firmas, evidencias, informes de baja, compras, software y mantenimientos. Los tickets
                que los mencionaban quedan sin equipo. No se puede deshacer.
              </p>
              @if (x.equipos === 0) {
                <p class="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  No hay equipos inactivos.
                </p>
              } @else {
                <ul class="mt-3 flex flex-wrap gap-2 text-xs">
                  <li
                    class="rounded-full bg-red-100 px-2.5 py-1 font-semibold text-red-800 dark:bg-red-950 dark:text-red-300"
                  >
                    {{ x.equipos }} equipos
                  </li>
                  <li class="rounded-full bg-muted px-2.5 py-1">{{ x.asignaciones }} asignaciones</li>
                  <li class="rounded-full bg-muted px-2.5 py-1">{{ x.actas }} actas</li>
                  <li class="rounded-full bg-muted px-2.5 py-1">{{ x.evidencias }} evidencias</li>
                  <li class="rounded-full bg-muted px-2.5 py-1">
                    {{ x.informesBaja }} informes de baja
                  </li>
                  <li class="rounded-full bg-muted px-2.5 py-1">
                    {{ x.mantenimientos }} mantenimientos
                  </li>
                  <li class="rounded-full bg-muted px-2.5 py-1">
                    {{ x.comprasItems }} equipos en compras
                  </li>
                </ul>
                <div class="mt-4 grid gap-3 sm:grid-cols-2">
                  <div class="rounded-lg border p-3">
                    <p class="text-xs font-semibold text-muted-foreground">Primero</p>
                    <p class="text-sm">
                      Descarga el respaldo: la plantilla con todo lo que hay hoy en {{ app }}, inactivos
                      incluidos.
                    </p>
                    <a
                      hlmBtn
                      variant="outline"
                      size="sm"
                      class="mt-2"
                      href="/api/sistema/carga-inicial/plantilla"
                      download="RESPALDO_NEXUS_V2.xlsx"
                      (click)="respaldoDescargado.set(true)"
                    >
                      {{ respaldoDescargado() ? '✓ Respaldo descargado' : 'Descargar respaldo' }}
                    </a>
                  </div>
                  <div class="rounded-lg border p-3" [class.opacity-50]="!respaldoDescargado()">
                    <p class="text-xs font-semibold text-muted-foreground">Después</p>
                    <label class="text-sm" for="confirmarEliminar"
                      >Escribe <strong>ELIMINAR</strong> para confirmar</label
                    >
                    <div class="mt-2 flex gap-2">
                      <input
                        id="confirmarEliminar"
                        class="h-8 w-full rounded-md border bg-transparent px-2 text-sm"
                        autocomplete="off"
                        [disabled]="!respaldoDescargado() || eliminando()"
                        [value]="confirmarTexto()"
                        (input)="confirmarTexto.set($any($event.target).value)"
                      />
                      <button
                        hlmBtn
                        size="sm"
                        variant="destructive"
                        [disabled]="
                          !respaldoDescargado() || confirmarTexto() !== 'ELIMINAR' || eliminando()
                        "
                        (click)="eliminarInactivos()"
                      >
                        {{ eliminando() ? 'Eliminando…' : 'Eliminar' }}
                      </button>
                    </div>
                  </div>
                </div>
              }
            </section>
          }

          <!-- Empezar desde cero -->
          @if (aVaciar(); as tablas) {
            <section
              class="rounded-xl border-2 border-red-300 bg-red-50/40 p-4 dark:border-red-900 dark:bg-red-950/20"
            >
              <h2 class="font-semibold text-red-800 dark:text-red-300">
                Vaciar {{ app }} y empezar desde cero
              </h2>
              <p class="mt-1 text-sm text-muted-foreground">
                Borra <strong>todo</strong>: equipos, personas, usuarios, actas, tickets, solicitudes,
                líneas, vacaciones y la auditoría, y los id vuelven a empezar en 1. Se conservan solo
                los roles, los permisos y los catálogos base. Tú quedas como único usuario, con el rol
                Super Administrador: vuelve a iniciar sesión y carga la plantilla. Los demás usuarios se
                vuelven a crear cuando entren. No se puede deshacer.
              </p>
              @if (totalAVaciar() === 0) {
                <p class="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  {{ app }} ya está vacío.
                </p>
              } @else {
                <p class="mt-3 text-sm">
                  <strong>{{ totalAVaciar() }}</strong> filas en {{ tablasConDatos() }} tablas, entre
                  ellas:
                </p>
                <ul class="mt-2 flex flex-wrap gap-2 text-xs">
                  @for (tabla of principales(tablas); track tabla[0]) {
                    <li class="rounded-full bg-muted px-2.5 py-1">{{ tabla[0] }}: {{ tabla[1] }}</li>
                  }
                </ul>
                <div class="mt-4 grid gap-3 sm:grid-cols-2">
                  <div class="rounded-lg border bg-card p-3">
                    <p class="text-xs font-semibold text-muted-foreground">Primero</p>
                    <p class="text-sm">
                      Descarga el respaldo: la plantilla con todo lo que hay hoy en {{ app }}.
                    </p>
                    <a
                      hlmBtn
                      variant="outline"
                      size="sm"
                      class="mt-2"
                      href="/api/sistema/carga-inicial/plantilla"
                      download="RESPALDO_NEXUS_V2.xlsx"
                      (click)="respaldoTotal.set(true)"
                    >
                      {{ respaldoTotal() ? '✓ Respaldo descargado' : 'Descargar respaldo' }}
                    </a>
                  </div>
                  <div class="rounded-lg border bg-card p-3" [class.opacity-50]="!respaldoTotal()">
                    <p class="text-xs font-semibold text-muted-foreground">Después</p>
                    <label class="text-sm" for="confirmarVaciar"
                      >Escribe <strong>VACIAR NEXUS</strong> para confirmar</label
                    >
                    <div class="mt-2 flex gap-2">
                      <input
                        id="confirmarVaciar"
                        class="h-8 w-full rounded-md border bg-transparent px-2 text-sm"
                        autocomplete="off"
                        [disabled]="!respaldoTotal() || vaciando()"
                        [value]="textoVaciar()"
                        (input)="textoVaciar.set($any($event.target).value)"
                      />
                      <button
                        hlmBtn
                        size="sm"
                        variant="destructive"
                        [disabled]="!respaldoTotal() || textoVaciar() !== 'VACIAR NEXUS' || vaciando()"
                        (click)="vaciarTodo()"
                      >
                        {{ vaciando() ? 'Vaciando…' : 'Vaciar' }}
                      </button>
                    </div>
                  </div>
                </div>
              }
            </section>
          }
        }
        @default {
          @if (estado(); as e) {
            @if (!e.disponible && !resultado()?.guardado) {
                <div
                  class="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {{ e.motivo }}
                </div>
            } @else {
              <div class="grid gap-4 md:grid-cols-3">
                <div class="rounded-xl border bg-card p-4">
                  <p class="text-xs font-semibold text-muted-foreground">Paso 1</p>
                  <h2 class="font-semibold">Llena la plantilla</h2>
                  <p class="mt-1 text-sm text-muted-foreground">
                    Trae lo que ya hay en {{ app }}: lo amarillo se puede corregir y lo gris no. Agrega lo
                    nuevo debajo. Cada columna se explica al pasar el mouse por su encabezado.
                  </p>
                  <a
                    hlmBtn
                    variant="outline"
                    size="sm"
                    class="mt-3"
                    href="/api/sistema/carga-inicial/plantilla"
                    download
                  >
                    <svg
                      class="size-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 15V3" />
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <path d="m7 10 5 5 5-5" />
                    </svg>
                    <span>Descargar plantilla</span>
                  </a>
                </div>
                <div class="rounded-xl border bg-card p-4">
                  <p class="text-xs font-semibold text-muted-foreground">Paso 2</p>
                  <h2 class="font-semibold">Revísala</h2>
                  <p class="mt-1 text-sm text-muted-foreground">
                    Se prueba la carga completa sin guardar nada y se listan todos los errores.
                  </p>
                  <label
                    class="mt-3 flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm hover:bg-muted"
                  >
                    <svg
                      class="size-4 shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                    </svg>
                    <span class="truncate">{{ archivo()?.name ?? 'Elegir archivo .xlsx' }}</span>
                    <input type="file" accept=".xlsx" class="sr-only" (change)="elegir($event)" />
                  </label>
                  <button
                    hlmBtn
                    size="sm"
                    class="mt-3"
                    [disabled]="!archivo() || procesando()"
                    (click)="revisar()"
                  >
                    {{ procesando() === 'revisar' ? 'Revisando…' : 'Revisar' }}
                  </button>
                </div>
                <div class="rounded-xl border bg-card p-4">
                  <p class="text-xs font-semibold text-muted-foreground">Paso 3</p>
                  <h2 class="font-semibold">Cárgala</h2>
                  <p class="mt-1 text-sm text-muted-foreground">
                    Se habilita cuando la revisión no tiene errores. Agrega lo nuevo y aplica las
                    correcciones que mostró la revisión.
                  </p>
                  <button
                    hlmBtn
                    size="sm"
                    class="mt-3"
                    [disabled]="!listaParaCargar() || procesando()"
                    (click)="cargar()"
                  >
                    {{ procesando() === 'cargar' ? 'Cargando…' : 'Cargar datos' }}
                  </button>
                </div>
              </div>
            }
          } @else {
            <div class="h-40 animate-pulse rounded-xl bg-muted"></div>
          }
        }
      }

      <!-- Avance y resultado de la revisión o carga, en la pestaña de donde salió -->
      @if (seccion() === origen()) {
        @if (procesando(); as accion) {
          <div class="rounded-xl border bg-card p-4" role="status" aria-live="polite">
            <div class="flex items-baseline justify-between gap-4">
              <p class="font-semibold">
                {{ accion === 'revisar' ? 'Revisando la plantilla' : 'Cargando los datos' }}
              </p>
              @if (porcentaje() !== null) {
                <span class="text-lg font-semibold tabular-nums">{{ porcentaje() }}%</span>
              }
            </div>
            <hlm-progress class="mt-3 h-2" [value]="porcentaje()" aria-label="Avance">
              <hlm-progress-indicator />
            </hlm-progress>
            <div
              class="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground"
            >
              <span>{{ detalleDelAvance() }}</span>
              <span class="tabular-nums">{{ transcurrido() }}</span>
            </div>
          </div>
        }

        @if (resultado(); as r) {
          @if (r.guardado) {
            <div
              class="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              Datos cargados: {{ totalCargadas() }} filas en {{ r.hojas.length }} hojas{{
                r.totalCambios ? '; ' + totalActualizadas() + ' registros corregidos' : ''
              }}.
            </div>
          } @else if (r.totalProblemas === 0) {
            <div
              class="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              La plantilla no tiene errores: {{ totalCargadas() }} filas listas para cargar{{
                r.totalCambios
                  ? ', con ' +
                    r.totalCambios +
                    ' correcciones a lo que ya está en ' + app + ' (revísalas abajo)'
                  : ''
              }}. No se guardó nada todavía.
            </div>
          }

          <div class="grid gap-4 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
            <div hlmTableContainer class="rounded-xl border">
              <table hlmTable>
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh>Hoja</th>
                    <th hlmTh class="text-right">Filas</th>
                    <th hlmTh class="text-right">Correctas</th>
                    <th
                      hlmTh
                      class="text-right"
                      title="Ya estaban en {{ app }} (p. ej. desde RR.HH.) y se reutilizan"
                    >
                      Ya existían
                    </th>
                    <th
                      hlmTh
                      class="text-right"
                      title="De las que ya existían, las que traen correcciones"
                    >
                      Corregidas
                    </th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (h of r.hojas; track h.hoja) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono text-xs">{{ h.hoja }}</td>
                      <td hlmTd class="text-right tabular-nums">{{ h.filas }}</td>
                      <td
                        hlmTd
                        class="text-right tabular-nums"
                        [class.text-destructive]="h.cargadas < h.filas"
                      >
                        {{ h.cargadas }}
                      </td>
                      <td hlmTd class="text-right tabular-nums text-muted-foreground">
                        {{ h.existentes }}
                      </td>
                      <td
                        hlmTd
                        class="text-right tabular-nums"
                        [class.font-semibold]="h.actualizadas"
                        [class.text-muted-foreground]="!h.actualizadas"
                      >
                        {{ h.actualizadas }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            @if (r.totalProblemas > 0) {
              <div class="flex flex-col gap-2 max-lg:order-first">
                <p class="text-sm">
                  <span hlmBadge variant="destructive"
                    >{{ r.totalProblemas }} {{ r.totalProblemas === 1 ? 'error' : 'errores' }}</span
                  >
                  <span class="ml-2 text-muted-foreground"
                    >No se guardó nada. Corrige la plantilla y vuelve a revisarla.</span
                  >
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
                  <p class="text-xs text-muted-foreground">
                    Se muestran los primeros {{ r.problemas.length }}: corrígelos y vuelve a revisar
                    para ver el resto.
                  </p>
                }
              </div>
            }
          </div>

          @if (r.totalCambios > 0) {
            <div class="flex flex-col gap-2">
              <p class="text-sm">
                <span class="font-semibold">{{
                  r.guardado ? 'Correcciones aplicadas' : 'Correcciones que se aplicarán'
                }}</span>
                <span class="ml-2 text-muted-foreground"
                  >{{ r.totalCambios }} {{ r.totalCambios === 1 ? 'cambio' : 'cambios' }} a lo que ya
                  estaba en {{ app }}. Quedan en la auditoría.</span
                >
              </p>
              <div hlmTableContainer class="max-h-[60vh] overflow-y-auto rounded-xl border">
                <table hlmTable>
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh>Hoja</th>
                      <th hlmTh class="text-right">Fila</th>
                      <th hlmTh>Registro</th>
                      <th hlmTh>Columna</th>
                      <th hlmTh>Antes</th>
                      <th hlmTh>Después</th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (c of r.cambios; track $index) {
                      <tr hlmTr>
                        <td hlmTd class="font-mono text-xs">{{ c.hoja }}</td>
                        <td hlmTd class="text-right tabular-nums">{{ c.fila }}</td>
                        <td hlmTd class="font-medium">{{ c.registro }}</td>
                        <td hlmTd class="font-mono text-xs">{{ c.columna }}</td>
                        <td
                          hlmTd
                          class="text-sm whitespace-normal text-muted-foreground"
                          [class.line-through]="c.antes !== null"
                        >
                          {{ c.antes ?? '(vacío)' }}
                        </td>
                        <td hlmTd class="text-sm font-medium whitespace-normal">
                          {{ c.despues ?? '(vacío)' }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (r.totalCambios > r.cambios.length) {
                <p class="text-xs text-muted-foreground">
                  Se muestran los primeros {{ r.cambios.length }} de {{ r.totalCambios }}.
                </p>
              }
            </div>
          }
        }
      }
    </div>
  `,
})
export class CargaInicial implements OnInit {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  /** ?seccion=inventario|listas|solicitudes|limpieza */
  readonly seccionPedida = input<string>(undefined, { alias: 'seccion' });

  private readonly http = inject(ApiService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly sesion = inject(SesionService);

  /** Las pestañas que puede usar (Solicitudes, solo quien configura las solicitudes) */
  readonly secciones = computed(() => SECCIONES.filter((s) => s.clave !== 'solicitudes' || this.sesion.puede('soporte.solicitudes.configurar')));
  readonly seccion = computed<Seccion>(() => {
    const pedida = this.seccionPedida();
    return this.secciones().some((s) => s.clave === pedida) ? (pedida as Seccion) : 'inventario';
  });
  readonly seccionActual = computed(() => this.secciones().find((s) => s.clave === this.seccion())!);
  /** De qué pestaña salió la revisión o carga en curso (su avance y resultado se ven solo ahí) */
  readonly origen = signal<Seccion>('inventario');

  // ── Solicitudes de la lista de Microsoft ──

  readonly csvSolicitudes = signal<File | null>(null);
  readonly importando = signal(false);
  readonly importacion = signal<ImportacionSolicitudes | null>(null);
  readonly importadas = signal<Importadas | null>(null);
  readonly borrandoImportadas = signal(false);

  elegirSolicitudes(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    this.csvSolicitudes.set(entrada.files?.[0] ?? null);
    this.importacion.set(null);
    entrada.value = '';
  }

  /** Crea las solicitudes del CSV (las que ya están, por su número, no se repiten) */
  async importarSolicitudes(): Promise<void> {
    const archivo = this.csvSolicitudes();
    if (!archivo) {
      return;
    }
    const envio = new FormData();
    envio.append('archivo', archivo);
    this.importando.set(true);
    try {
      const resultado = await this.http.post<ImportacionSolicitudes>('/api/soporte/solicitudes/importar', envio);
      this.importacion.set(resultado);
      this.csvSolicitudes.set(null);
      avisos.exito(resultado.mensaje);
      this.contarImportadas();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.importando.set(false);
    }
  }

  private async contarImportadas(): Promise<void> {
    if (!this.sesion.puede('soporte.solicitudes.configurar')) {
      return;
    }
    try {
      this.importadas.set(await this.http.get<Importadas>('/api/soporte/solicitudes/importadas'));
    } catch {
      this.importadas.set(null);
    }
  }

  /** Borra las solicitudes importadas (las creadas en Nexus se quedan) para volver a importar la lista al día */
  async borrarImportadas(): Promise<void> {
    const x = this.importadas();
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Borrar las solicitudes importadas',
      mensaje: `Se borrarán para siempre ${x?.solicitudes} solicitudes que vinieron de la lista de Microsoft, con su historial y sus avisos. Las creadas en ${this.app} no se tocan. ¿Continuar?`,
      textoConfirmar: 'Borrar para siempre',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    this.borrandoImportadas.set(true);
    try {
      const borradas = await this.http.post<Importadas>('/api/soporte/solicitudes/importadas/borrar', {});
      avisos.exito(`Se borraron ${borradas.solicitudes} solicitudes importadas. Ya puedes importar la lista al día.`);
      this.importacion.set(null);
      await this.contarImportadas();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.borrandoImportadas.set(false);
    }
  }

  readonly estado = signal<Estado | null>(null);
  /** Cuánto se borraría al eliminar los equipos inactivos */
  readonly inactivos = signal<ResumenInactivos | null>(null);
  readonly respaldoDescargado = signal(false);
  readonly confirmarTexto = signal('');
  readonly eliminando = signal(false);
  /** Lo que se vaciaría al empezar desde cero: tabla → filas */
  readonly aVaciar = signal<Record<string, number> | null>(null);
  readonly respaldoTotal = signal(false);
  readonly textoVaciar = signal('');
  readonly vaciando = signal(false);
  readonly totalAVaciar = computed(() =>
    Object.values(this.aVaciar() ?? {}).reduce((a, b) => a + b, 0),
  );
  readonly tablasConDatos = computed(() => Object.keys(this.aVaciar() ?? {}).length);
  readonly archivo = signal<File | null>(null);
  readonly resultado = signal<Resultado | null>(null);
  readonly procesando = signal<'revisar' | 'cargar' | null>(null);
  readonly progreso = signal<Progreso | null>(null);
  /** Segundos desde que empezó la revisión o carga en curso */
  readonly segundos = signal(0);

  /** null mientras no se sabe cuánto falta (subiendo o leyendo el archivo): la barra queda en movimiento */
  readonly porcentaje = computed(() => {
    const p = this.progreso();
    if (!p || p.fase === 'LEYENDO' || p.totalFilas === 0) {
      return null;
    }
    return p.fase === 'TERMINANDO' ? 100 : Math.min(99, Math.floor((p.filas / p.totalFilas) * 100));
  });

  readonly detalleDelAvance = computed(() => {
    const p = this.progreso();
    if (!p) {
      return 'Subiendo el archivo…';
    }
    if (p.fase === 'LEYENDO') {
      return 'Leyendo el archivo…';
    }
    if (p.fase === 'TERMINANDO') {
      return this.procesando() === 'cargar' ? 'Guardando…' : 'Terminando la revisión…';
    }
    const numero = new Intl.NumberFormat('es-PE');
    return `Hoja ${p.numeroDeHoja} de ${p.hojas} · ${p.hoja} · ${numero.format(p.filas)} de ${numero.format(p.totalFilas)} filas`;
  });

  readonly transcurrido = computed(() => {
    const s = this.segundos();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  /** El archivo que pasó la revisión sin errores: solo ese se puede cargar */
  private readonly revisado = signal<File | null>(null);

  readonly listaParaCargar = computed(() => !!this.archivo() && this.revisado() === this.archivo());
  readonly totalCargadas = computed(() =>
    (this.resultado()?.hojas ?? []).reduce((total, h) => total + h.cargadas, 0),
  );
  readonly totalActualizadas = computed(() =>
    (this.resultado()?.hojas ?? []).reduce((total, h) => total + h.actualizadas, 0),
  );

  // ── Primera carga desde las listas de Microsoft ──

  protected readonly tiposDeLista: { clave: 'equipos' | 'lineas'; nombre: string }[] = [
    { clave: 'equipos', nombre: 'Inventario de Equipos' },
    { clave: 'lineas', nombre: 'Inventario de Líneas' },
  ];
  /** Qué listas se pueden cargar todavía (cada una solo mientras no haya equipos / líneas) */
  readonly listas = signal<{ equipos: boolean; lineas: boolean } | null>(null);
  readonly csv = signal<Partial<Record<'equipos' | 'lineas', File>>>({});
  readonly hayCsv = computed(() => !!this.csv().equipos || !!this.csv().lineas);
  /** Los archivos de la última revisión sin errores (Cargar se habilita con esos mismos) */
  readonly revisadasListas = signal<Partial<Record<'equipos' | 'lineas', File>> | null>(null);
  readonly listasRevisadas = computed(() => this.hayCsv() && this.revisadasListas() === this.csv());
  readonly avisosDeListas = signal<string[]>([]);
  /** Lo que se está procesando viene de las listas (y no de la plantilla) */
  readonly desdeListas = signal(false);

  elegirCsv(clave: 'equipos' | 'lineas', evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    this.csv.update((actual) => ({ ...actual, [clave]: archivo }));
    this.resultado.set(null);
    this.avisosDeListas.set([]);
    entrada.value = '';
  }

  async revisarListas(): Promise<void> {
    const resultado = await this.enviarListas(`${API}/listas/revisar`, 'revisar');
    this.revisadasListas.set(resultado && resultado.totalProblemas === 0 ? this.csv() : null);
  }

  async cargarListas(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Cargar desde las listas',
      mensaje: `Se cargarán ${this.totalCargadas()} filas desde las listas de Microsoft.`,
      textoConfirmar: 'Cargar',
    });
    if (!confirmado) {
      return;
    }
    const resultado = await this.enviarListas(`${API}/listas`, 'cargar');
    if (resultado?.guardado) {
      avisos.exito('Listas cargadas. Desde ahora, para corregir o agregar, usa la plantilla.');
      this.revisadasListas.set(null);
      this.csv.set({});
      this.listas.set(await this.http.get<{ equipos: boolean; lineas: boolean }>(`${API}/listas`));
      this.contarInactivos();
      this.contarAVaciar();
    }
  }

  private async enviarListas(
    ruta: string,
    accion: 'revisar' | 'cargar',
  ): Promise<Resultado | null> {
    const envio = new FormData();
    const { equipos, lineas } = this.csv();
    if (equipos) {
      envio.append('equipos', equipos);
    }
    if (lineas) {
      envio.append('lineas', lineas);
    }
    this.desdeListas.set(true);
    this.origen.set('listas');
    try {
      const respuesta = await this.enviarFormulario<{ resultado: Resultado; avisos: string[] }>(
        ruta,
        envio,
        accion,
      );
      this.avisosDeListas.set(respuesta?.avisos ?? []);
      if (respuesta) {
        this.resultado.set(respuesta.resultado);
      }
      return respuesta?.resultado ?? null;
    } finally {
      this.desdeListas.set(false);
    }
  }

  async ngOnInit(): Promise<void> {
    this.contarInactivos();
    this.contarImportadas();
    this.contarAVaciar();
    this.http
      .get<{ equipos: boolean; lineas: boolean }>(`${API}/listas`)
      .then((listas) => this.listas.set(listas))
      .catch(() => this.listas.set(null));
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
      mensaje:
        this.totalActualizadas() > 0
          ? `Se cargarán ${this.totalCargadas()} filas y se corregirán ${this.totalActualizadas()} registros que ya estaban en ${this.app} (${this.resultado()?.totalCambios} cambios).`
          : `Se cargarán ${this.totalCargadas()} filas (las que ya existían se reutilizan sin cambios).`,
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

  private async enviar(
    ruta: string,
    archivo: File,
    accion: 'revisar' | 'cargar',
  ): Promise<Resultado | null> {
    const envio = new FormData();
    envio.append('archivo', archivo);
    this.origen.set('inventario');
    const resultado = await this.enviarFormulario<Resultado>(ruta, envio, accion);
    if (resultado) {
      this.resultado.set(resultado);
    }

    return resultado;
  }

  /** Envía la revisión o la carga siguiendo su avance (la barra de progreso); null si falló (ya se avisó) */
  private async enviarFormulario<T>(
    ruta: string,
    envio: FormData,
    accion: 'revisar' | 'cargar',
  ): Promise<T | null> {
    const seguimiento = crypto.randomUUID();
    this.progreso.set(null);
    this.segundos.set(0);
    this.procesando.set(accion);
    void this.seguirAvance(seguimiento, Date.now());
    try {
      return await this.http.post<T>(`${ruta}?progreso=${seguimiento}`, envio);
    } catch (error) {
      avisos.error(ErrorApi.desde(error));

      return null;
    } finally {
      this.procesando.set(null);
      this.progreso.set(null);
    }
  }

  /** Consulta el avance cada medio segundo mientras dure la revisión o carga (un fallo solo se salta esa consulta). */
  private async seguirAvance(seguimiento: string, inicio: number): Promise<void> {
    while (this.procesando()) {
      await new Promise((listo) => setTimeout(listo, 500));
      this.segundos.set(Math.floor((Date.now() - inicio) / 1000));
      try {
        const avance = await this.http.get<Progreso | null>(`${API}/progreso/${seguimiento}`);
        if (avance && this.procesando()) {
          this.progreso.set(avance);
        }
      } catch {
        // Se vuelve a intentar en la siguiente vuelta
      }
    }
  }

  private async contarInactivos(): Promise<void> {
    try {
      this.inactivos.set(
        await this.http.get<ResumenInactivos>('/api/sistema/carga-inicial/equipos-inactivos'),
      );
    } catch {
      this.inactivos.set(null);
    }
  }

  async eliminarInactivos(): Promise<void> {
    const x = this.inactivos();
    const confirmado = await this.confirmacion.pedir({
      titulo: 'Eliminar equipos inactivos',
      mensaje: `Se borrarán para siempre ${x?.equipos} equipos inactivos con ${x?.asignaciones} asignaciones y ${x?.actas} actas. ¿Continuar?`,
      textoConfirmar: 'Eliminar para siempre',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    this.eliminando.set(true);
    try {
      const borrado = await this.http.post<ResumenInactivos>(
        '/api/sistema/carga-inicial/equipos-inactivos/eliminar',
        { confirmacion: this.confirmarTexto() },
      );
      avisos.exito(`Se eliminaron ${borrado.equipos} equipos inactivos.`);
      this.confirmarTexto.set('');
      await this.contarInactivos();
    } catch (error) {
      avisos.error(error);
    } finally {
      this.eliminando.set(false);
    }
  }

  /** Las tablas que más le dicen al usuario, si tienen datos */
  principales(tablas: Record<string, number>): [string, number][] {
    const nombres: Record<string, string> = {
      equipos: 'Equipos',
      personas: 'Personas',
      users: 'Usuarios',
      asignaciones: 'Asignaciones',
      actas: 'Actas',
      tickets: 'Tickets',
      solicitudes: 'Solicitudes',
      lineas: 'Líneas',
      empresas: 'Empresas',
      sedes: 'Sedes',
      modelos: 'Modelos',
      compras: 'Compras',
      vacaciones: 'Vacaciones',
      auditoria: 'Auditoría',
    };
    return Object.entries(nombres)
      .filter(([tabla]) => tablas[tabla])
      .map(([tabla, nombre]) => [nombre, tablas[tabla]]);
  }

  private async contarAVaciar(): Promise<void> {
    try {
      this.aVaciar.set(
        await this.http.get<Record<string, number>>('/api/sistema/carga-inicial/vaciar'),
      );
    } catch {
      this.aVaciar.set(null);
    }
  }

  async vaciarTodo(): Promise<void> {
    const confirmado = await this.confirmacion.pedir({
      titulo: conMarca('Vaciar Nexus'),
      mensaje: `Se borrarán ${this.totalAVaciar()} filas: equipos, personas, usuarios, actas, tickets, todo. Quedarás como único usuario. ¿Continuar?`,
      textoConfirmar: 'Vaciar para siempre',
      peligroso: true,
    });
    if (!confirmado) {
      return;
    }
    this.vaciando.set(true);
    try {
      await this.http.post('/api/sistema/carga-inicial/vaciar', {
        confirmacion: this.textoVaciar(),
      });
      avisos.exito(conMarca('Nexus quedó vacío. Vuelve a iniciar sesión para cargar la plantilla.'));
      // La sesión apuntaba a datos que ya no existen: se vuelve a entrar
      setTimeout(() => location.assign('/'), 1500);
    } catch (error) {
      avisos.error(error);
      this.vaciando.set(false);
    }
  }
}
