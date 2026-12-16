import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Ver } from '../../compartido/vista-rapida/ver.directive';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronRight,
  lucideCircleAlert,
  lucideCircleCheck,
  lucideFileText,
  lucidePackageCheck,
  lucideShieldCheck,
  lucideTruck,
  lucideUpload,
  lucideWrench,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { VisorDocumento } from '../../compartido/visor-documento';
import {
  CasoGarantia,
  CierreGarantia,
  IntervencionGarantia,
  PENDIENTES,
  PropuestaGarantia,
  RESULTADOS,
  TipoPendiente,
  claseCaso,
  etiquetaCaso,
  hoy,
  conIntervenciones,
} from './garantias.modelo';

type Dialogo = 'abrir' | 'enviar' | 'intervencion';

/**
 * Casos de garantía del equipo (en su pestaña Soporte): abrirlo cuando TI no pudo solucionarlo, marcar
 * que ya está con el proveedor y registrar cómo volvió. Mientras está abierto, el equipo sigue asignado.
 */
@Component({
  selector: 'nx-garantias-equipo',
  imports: [
    DatePipe,
    FormsModule,
    Ver,
    NgIcon,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTooltipImports,
    VisorDocumento,
  ],
  providers: [
    provideIcons({
      lucideChevronRight,
      lucideCircleAlert,
      lucideCircleCheck,
      lucideFileText,
      lucidePackageCheck,
      lucideUpload,
      lucideShieldCheck,
      lucideTruck,
      lucideWrench,
    }),
  ],
  template: `
    @if (visibles().length > 0) {
      <section [class]="soloCaso() ? '' : 'rounded-xl border bg-card p-5 shadow-xs'">
        @if (!soloCaso()) {
          <h2 class="mb-4 flex items-center gap-2 font-semibold">
            <ng-icon name="lucideShieldCheck" class="text-muted-foreground" /><span
              >Garantía con el proveedor</span
            >
          </h2>
        }
        <ul class="space-y-4">
          @for (c of enLista(); track c.id) {
            <li [class]="soloCaso() ? '' : plegado(c) ? 'rounded-lg border px-4 py-2.5' : 'rounded-lg border p-4'">
              <div
                class="flex flex-wrap items-center gap-x-2 gap-y-1"
                [class.cursor-pointer]="sePliega(c)"
                [attr.role]="sePliega(c) ? 'button' : null"
                [attr.tabindex]="sePliega(c) ? 0 : null"
                [attr.aria-expanded]="sePliega(c) ? !plegado(c) : null"
                (click)="sePliega(c) && alternar(c.id)"
                (keydown.enter)="sePliega(c) && alternar(c.id)"
              >
                @if (sePliega(c)) {
                  <ng-icon
                    name="lucideChevronRight"
                    class="text-muted-foreground transition-transform"
                    [class.rotate-90]="!plegado(c)"
                  />
                }
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  [class]="clase(c)"
                  >{{ textoCaso(c) }}</span
                >
                <span class="text-sm">
                  <span class="text-muted-foreground">Proveedor: </span
                  ><span class="font-medium">{{ c.proveedor }}</span
                  ><span class="text-muted-foreground"> · N° de caso: </span
                  ><span class="font-medium">{{ c.numeroCaso ?? 'sin registrar' }}</span>
                </span>
                <span class="text-xs text-muted-foreground">{{ tiempoDelCaso(c) }}</span>
                @if (plegado(c)) {
                  <span class="w-full truncate pl-6 text-xs text-muted-foreground sm:w-auto sm:flex-1 sm:pl-0"
                    >Falla: {{ c.falla }}</span
                  >
                }
              </div>
              @if (!plegado(c)) {
              @if (c.etapa !== 'CERRADO') {
                <ol class="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <li
                    class="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  >
                    Reportado
                  </li>
                  <li
                    class="rounded-full px-2 py-0.5"
                    [class]="
                      c.etapa === 'ENVIADO'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-muted text-muted-foreground'
                    "
                  >
                    {{
                      c.etapa === 'ENVIADO'
                        ? 'Se lo llevó el proveedor · ' + (c.fechaEnvio | date: 'd MMM')
                        : 'En uso hasta que lo atiendan'
                    }}
                  </li>
                  @if (c.pendiente) {
                    <li
                      class="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    >
                      Falta: {{ c.pendiente }}
                    </li>
                  }
                  <li class="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Solucionado</li>
                </ol>
              }
              <dl class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div class="rounded-lg bg-muted/40 p-3">
                  <dt
                    class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                  >
                    Falla reportada
                  </dt>
                  <dd class="mt-0.5 whitespace-pre-line">{{ c.falla }}</dd>
                </div>
                @if (c.etapa === 'CERRADO') {
                  <div class="rounded-lg bg-muted/40 p-3">
                    <dt
                      class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                    >
                      Resultado: {{ textoCaso(c) }} · cerrado el {{ c.fechaDevolucion | date: 'd MMM yyyy' }}
                    </dt>
                    <dd class="mt-0.5 whitespace-pre-line">
                      {{ resumenResultado(c) }}
                      @if (c.equipoReemplazo) {
                        <br /><span class="text-muted-foreground">Equipo nuevo: </span>
                        <a
                          class="font-mono font-medium text-primary hover:underline"
                          nxVer="equipo" [nxVerId]="c.equipoReemplazo"
                          >{{ c.equipoReemplazo }}</a
                        >
                      }
                    </dd>
                  </div>
                } @else if (c.contacto) {
                  <div class="rounded-lg bg-muted/40 p-3">
                    <dt
                      class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                    >
                      Contacto del proveedor
                    </dt>
                    <dd class="mt-0.5">{{ c.contacto }}</dd>
                  </div>
                }
              </dl>
              @if (c.intervenciones.length > 0) {
                <div class="mt-4">
                  <p class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                    Lo que hizo el proveedor ({{ c.intervenciones.length }}
                    {{ c.intervenciones.length === 1 ? 'intervención' : 'intervenciones' }})
                  </p>
                  <ol class="mt-2 space-y-3 border-l pl-4">
                    @for (i of c.intervenciones; track i.id; let n = $index, ultima = $last) {
                      <li class="relative text-sm">
                        <span
                          class="absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-2 ring-background"
                          [class]="
                            i.solucionado
                              ? 'bg-emerald-500'
                              : ultima && c.etapa !== 'CERRADO'
                                ? 'bg-amber-500'
                                : 'bg-muted-foreground/40'
                          "
                        ></span>
                        <p class="text-xs text-muted-foreground">
                          {{ n + 1 }}.ª intervención · {{ i.fecha | date: 'd MMM yyyy'
                          }}{{ i.registradoPor ? ' · registrada por ' + i.registradoPor : '' }}
                        </p>
                        <p class="whitespace-pre-line">{{ i.detalle }}</p>
                        @if (i.solucionado) {
                          <p class="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            Con esto quedó solucionado
                          </p>
                        } @else if (ultima && c.etapa !== 'CERRADO') {
                          <p class="text-xs font-medium text-amber-700 dark:text-amber-400">
                            Aún falta {{ textoPendiente(i.pendienteTipo) }}: {{ i.pendiente
                            }}{{ i.fechaEstimada ? ' · fecha estimada ' + (i.fechaEstimada | date: 'd MMM') : '' }}
                          </p>
                        } @else {
                          <p class="text-xs text-muted-foreground">
                            Quedó pendiente {{ textoPendiente(i.pendienteTipo) }}: {{ i.pendiente }} (se
                            atendió después)
                          </p>
                        }
                        @if (i.tieneFormato) {
                          <button
                            type="button"
                            class="mt-0.5 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                            (click)="verFormatoIntervencion(c, i)"
                          >
                            <ng-icon name="lucideFileText" size="13" />Ver formato
                          </button>
                        }
                      </li>
                    }
                  </ol>
                </div>
              }
              <!-- El formato de garantía del proveedor: se sube al cerrar o después, aunque el caso ya esté cerrado -->
              @if (c.tieneFormato || puedeGestionar()) {
                <div class="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  @if (c.tieneFormato) {
                    <button
                      hlmBtn
                      size="sm"
                      variant="outline"
                      type="button"
                      (click)="verFormato(c)"
                    >
                      <ng-icon name="lucideFileText" />Ver formato de garantía
                    </button>
                  } @else if (c.etapa === 'CERRADO') {
                    <span class="text-xs font-medium text-amber-700 dark:text-amber-400"
                      >Aún no se sube el formato de garantía que firma el proveedor</span
                    >
                  }
                  @if (puedeGestionar()) {
                    <button
                      hlmBtn
                      size="sm"
                      variant="ghost"
                      type="button"
                      [disabled]="subiendoFormato() === c.id"
                      (click)="selectorFormato.click()"
                    >
                      <ng-icon name="lucideUpload" />{{
                        subiendoFormato() === c.id
                          ? 'Subiendo...'
                          : c.tieneFormato
                            ? 'Cambiar formato'
                            : 'Subir formato (PDF)'
                      }}
                    </button>
                    <input
                      #selectorFormato
                      type="file"
                      accept="application/pdf"
                      class="hidden"
                      (change)="elegirFormato(c, $event)"
                    />
                  }
                </div>
              }
              @if (c.etapa !== 'CERRADO' && puedeGestionar()) {
                <div class="mt-3 flex flex-wrap gap-2">
                  @if (c.etapa === 'REPORTADO') {
                    <button
                      hlmBtn
                      size="sm"
                      variant="outline"
                      hlmTooltip="El proveedor se llevó el equipo: pasa a En reparación (sigue asignado) y desde esa fecha se cuentan los días fuera"
                      (click)="abrirDialogo('enviar', c)"
                    >
                      <ng-icon name="lucideTruck" />Se lo llevó el proveedor
                    </button>
                  }
                  <button
                    hlmBtn
                    size="sm"
                    [hlmTooltip]="
                      c.etapa === 'REPORTADO'
                        ? 'El técnico del proveedor vino: anota qué hizo y si quedó solucionado o falta algo (una pieza, otra visita)'
                        : 'El equipo volvió: anota qué hizo el proveedor y si quedó solucionado o falta algo'
                    "
                    (click)="abrirDialogo('intervencion', c)"
                  >
                    <ng-icon [name]="c.etapa === 'REPORTADO' ? 'lucideWrench' : 'lucidePackageCheck'" />{{
                      c.etapa === 'REPORTADO' ? 'Registrar intervención' : 'El proveedor lo devolvió'
                    }}
                  </button>
                </div>
                <p class="mt-2 text-xs text-muted-foreground">
                  {{
                    c.pendiente
                      ? 'Cuando el proveedor vuelva (con la pieza o en la siguiente visita), registra otra intervención en este mismo caso.'
                      : c.etapa === 'REPORTADO'
                        ? 'El usuario sigue usando el equipo. Cada vez que el técnico del proveedor venga, pulsa "Registrar intervención"; si se lo lleva, pulsa "Se lo llevó el proveedor".'
                        : 'Siguiente paso: cuando el proveedor lo devuelva, pulsa "El proveedor lo devolvió" e indica qué hizo.'
                  }}
                </p>
              }
              }
            </li>
          }
        </ul>
        @if (ocultos() > 0) {
          <button
            type="button"
            class="mt-3 text-sm font-medium text-primary hover:underline"
            (click)="verTodos.set(true)"
          >
            Ver {{ ocultos() }} {{ ocultos() === 1 ? 'caso anterior' : 'casos anteriores' }}
          </button>
        } @else if (verTodos() && cerrados() > CERRADOS_A_LA_VISTA) {
          <button type="button" class="mt-3 text-sm font-medium text-primary hover:underline" (click)="verTodos.set(false)">
            Ver solo los últimos
          </button>
        }
      </section>
    }

    <hlm-dialog [state]="dialogo() ? 'open' : 'closed'" (closed)="dialogo.set(null)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90vh] overflow-y-auto sm:max-w-lg"
      >
        @switch (dialogo()) {
          @case ('abrir') {
            <form class="space-y-4" (ngSubmit)="abrirCaso()">
              <hlm-dialog-header>
                <h3 hlmDialogTitle>Enviar a garantía</h3>
                <p hlmDialogDescription>
                  El usuario sigue usando el equipo hasta que el técnico del proveedor lo atienda.
                  Si el proveedor se lo lleva, lo indicas después y recién pasa a "En reparación".
                </p>
              </hlm-dialog-header>
              @if (propuesta(); as p) {
                @if (p.garantiaHasta) {
                  <p
                    class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm"
                    [class]="
                      p.garantiaVigente
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                    "
                  >
                    <ng-icon
                      [name]="p.garantiaVigente ? 'lucideCircleCheck' : 'lucideCircleAlert'"
                    />
                    Garantía {{ p.garantiaVigente ? 'vigente' : 'vencida' }}
                    {{ p.garantiaVigente ? 'hasta' : 'el' }}
                    {{ p.garantiaHasta | date: 'dd/MM/yyyy'
                    }}{{ p.compra ? ' · según la compra ' + p.compra : '' }}
                  </p>
                } @else {
                  <p class="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                    El equipo no tiene registrada una compra con garantía: revisa que la cubra.
                  </p>
                }
              }
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="space-y-1.5">
                  <label hlmLabel for="g-proveedor">Proveedor</label>
                  <input
                    hlmInput
                    id="g-proveedor"
                    name="proveedor"
                    class="w-full"
                    maxlength="255"
                    [(ngModel)]="proveedor"
                  />
                  @if (errores()['proveedor']) {
                    <p class="text-sm text-destructive">{{ errores()['proveedor'] }}</p>
                  }
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="g-caso">N° de caso del proveedor</label>
                  <input
                    hlmInput
                    id="g-caso"
                    name="numeroCaso"
                    class="w-full"
                    maxlength="100"
                    placeholder="Si ya te lo dieron"
                    [(ngModel)]="numeroCaso"
                  />
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="g-contacto">Contacto del proveedor</label>
                  <input
                    hlmInput
                    id="g-contacto"
                    name="contacto"
                    class="w-full"
                    maxlength="255"
                    [(ngModel)]="contacto"
                  />
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="g-fecha">Fecha de reporte</label>
                  <input
                    hlmInput
                    id="g-fecha"
                    name="fechaReporte"
                    type="date"
                    class="w-full"
                    [max]="hoy"
                    [(ngModel)]="fecha"
                  />
                  @if (errores()['fechaReporte']) {
                    <p class="text-sm text-destructive">{{ errores()['fechaReporte'] }}</p>
                  }
                </div>
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="g-falla">Falla reportada</label>
                <textarea
                  hlmInput
                  id="g-falla"
                  name="falla"
                  rows="3"
                  maxlength="2000"
                  class="min-h-20 w-full py-2"
                  placeholder="Qué tiene el equipo y qué se probó"
                  [(ngModel)]="falla"
                ></textarea>
                @if (errores()['falla']) {
                  <p class="text-sm text-destructive">{{ errores()['falla'] }}</p>
                }
              </div>
              @if (errores()['general']) {
                <p class="text-sm text-destructive">{{ errores()['general'] }}</p>
              }
              <hlm-dialog-footer>
                <button hlmBtn type="button" variant="outline" (click)="dialogo.set(null)">
                  Cancelar
                </button>
                <button hlmBtn type="submit" [disabled]="guardando()">
                  {{ guardando() ? 'Guardando...' : 'Abrir caso' }}
                </button>
              </hlm-dialog-footer>
            </form>
          }
          @case ('enviar') {
            <form class="space-y-4" (ngSubmit)="enviar()">
              <hlm-dialog-header>
                <h3 hlmDialogTitle>El proveedor se llevó el equipo</h3>
                <p hlmDialogDescription>
                  Pasa a "En reparación" (sigue asignado a su persona) y desde esta fecha se cuentan
                  los días que está fuera.
                </p>
              </hlm-dialog-header>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="space-y-1.5">
                  <label hlmLabel for="g-envio">Fecha de envío</label>
                  <input
                    hlmInput
                    id="g-envio"
                    name="fechaEnvio"
                    type="date"
                    class="w-full"
                    [max]="hoy"
                    [(ngModel)]="fecha"
                  />
                  @if (errores()['fechaEnvio']) {
                    <p class="text-sm text-destructive">{{ errores()['fechaEnvio'] }}</p>
                  }
                </div>
                <div class="space-y-1.5">
                  <label hlmLabel for="g-caso-envio">N° de caso del proveedor</label>
                  <input
                    hlmInput
                    id="g-caso-envio"
                    name="numeroCaso"
                    class="w-full"
                    maxlength="100"
                    [(ngModel)]="numeroCaso"
                  />
                </div>
              </div>
              <hlm-dialog-footer>
                <button hlmBtn type="button" variant="outline" (click)="dialogo.set(null)">
                  Cancelar
                </button>
                <button hlmBtn type="submit" [disabled]="guardando()">
                  {{ guardando() ? 'Guardando...' : 'Guardar' }}
                </button>
              </hlm-dialog-footer>
            </form>
          }
          @case ('intervencion') {
            <form class="space-y-4" (ngSubmit)="registrarIntervencion()">
              <hlm-dialog-header>
                <h3 hlmDialogTitle>
                  {{
                    casoActual()?.etapa === 'REPORTADO'
                      ? 'Intervención del técnico del proveedor'
                      : 'El proveedor devolvió el equipo'
                  }}
                </h3>
                <p hlmDialogDescription>
                  {{ casoActual()?.proveedor
                  }}{{ casoActual()?.numeroCaso ? ' · caso ' + casoActual()?.numeroCaso : '' }}
                </p>
              </hlm-dialog-header>
              <div class="rounded-lg bg-muted/40 p-3 text-sm">
                <p class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                  Falla reportada
                </p>
                <p class="mt-0.5 whitespace-pre-line">{{ casoActual()?.falla }}</p>
                @if (casoActual()?.pendiente) {
                  <p class="mt-2 text-xs font-medium text-amber-700 dark:text-amber-400">
                    Faltaba: {{ casoActual()?.pendiente }}
                  </p>
                }
              </div>
              <div class="grid gap-4 sm:grid-cols-[12rem_1fr]">
                <div class="space-y-1.5">
                  <label hlmLabel for="g-fecha-int">Fecha</label>
                  <input
                    hlmInput
                    id="g-fecha-int"
                    name="fecha"
                    type="date"
                    class="w-full"
                    [max]="hoy"
                    [(ngModel)]="fecha"
                  />
                  @if (errores()['fecha'] || errores()['fechaDevolucion']) {
                    <p class="text-sm text-destructive">
                      {{ errores()['fecha'] ?? errores()['fechaDevolucion'] }}
                    </p>
                  }
                </div>
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="g-detalle">¿Qué hizo?</label>
                <textarea
                  hlmInput
                  id="g-detalle"
                  name="detalle"
                  rows="2"
                  maxlength="2000"
                  class="min-h-16 w-full py-2"
                  placeholder="Ej.: cambió el teclado; la pantalla también está dañada"
                  [(ngModel)]="detalle"
                ></textarea>
                @if (errores()['detalle']) {
                  <p class="text-sm text-destructive">{{ errores()['detalle'] }}</p>
                }
              </div>
              <div class="space-y-1.5">
                <p hlmLabel>¿Quedó solucionado?</p>
                <div class="grid gap-2 sm:grid-cols-2">
                  <label
                    class="flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm"
                    [class.border-primary]="solucionado() === true"
                  >
                    <input
                      type="radio"
                      name="solucionado"
                      class="accent-primary"
                      [checked]="solucionado() === true"
                      (change)="solucionado.set(true)"
                    />Sí, se cierra el caso
                  </label>
                  <label
                    class="flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm"
                    [class.border-primary]="solucionado() === false"
                  >
                    <input
                      type="radio"
                      name="solucionado"
                      class="accent-primary"
                      [checked]="solucionado() === false"
                      (change)="solucionado.set(false)"
                    />No, falta algo
                  </label>
                </div>
                @if (errores()['solucionado']) {
                  <p class="text-sm text-destructive">{{ errores()['solucionado'] }}</p>
                }
              </div>
              @if (solucionado() === true) {
                <div class="grid gap-2">
                  <p class="text-sm font-medium">¿Qué hizo el proveedor con el equipo?</p>
                  @for (r of resultados; track r.valor) {
                    <label
                      class="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                      [class.border-primary]="resultado() === r.valor"
                    >
                      <input
                        type="radio"
                        name="resultado"
                        class="mt-1 accent-primary"
                        [value]="r.valor"
                        [checked]="resultado() === r.valor"
                        (change)="resultado.set(r.valor)"
                      />
                      <span
                        ><span class="block text-sm font-medium">{{ r.titulo }}</span
                        ><span class="block text-xs text-muted-foreground">{{ r.ayuda }}</span></span
                      >
                    </label>
                  }
                  @if (errores()['resultado']) {
                    <p class="text-sm text-destructive">{{ errores()['resultado'] }}</p>
                  }
                </div>
                @if (resultado() === 'REEMPLAZADO') {
                  <div class="space-y-1.5">
                    <label hlmLabel for="g-serie">N° de serie del equipo nuevo</label>
                    <input
                      hlmInput
                      id="g-serie"
                      name="numeroSerieNuevo"
                      class="w-full"
                      maxlength="255"
                      [(ngModel)]="serieNueva"
                    />
                    @if (errores()['numeroSerieNuevo'] || errores()['numeroSerie']) {
                      <p class="text-sm text-destructive">
                        {{ errores()['numeroSerieNuevo'] ?? errores()['numeroSerie'] }}
                      </p>
                    } @else {
                      <p class="text-xs text-muted-foreground">
                        Se registra con los mismos datos y la siguiente etiqueta. Si este estaba
                        asignado, se devuelve con su acta y luego asignas el nuevo a la misma persona.
                      </p>
                    }
                  </div>
                }
              }
              @if (solucionado() === false) {
                <div class="space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
                  <div class="flex flex-wrap gap-1.5">
                    @for (t of pendientes; track t.valor) {
                      <button
                        type="button"
                        class="rounded-full border px-3 py-1 text-xs font-medium"
                        [class]="
                          pendienteTipo() === t.valor
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'bg-background'
                        "
                        (click)="pendienteTipo.set(t.valor)"
                      >
                        {{ t.titulo }}
                      </button>
                    }
                  </div>
                  @if (errores()['pendienteTipo']) {
                    <p class="text-sm text-destructive">{{ errores()['pendienteTipo'] }}</p>
                  }
                  <div class="grid gap-3 sm:grid-cols-[1fr_11rem]">
                    <div class="space-y-1.5">
                      <label hlmLabel for="g-pendiente">¿Qué falta?</label>
                      <input
                        hlmInput
                        id="g-pendiente"
                        name="pendiente"
                        class="w-full"
                        maxlength="500"
                        placeholder="Ej.: pantalla nueva"
                        [(ngModel)]="pendiente"
                      />
                      @if (errores()['pendiente']) {
                        <p class="text-sm text-destructive">{{ errores()['pendiente'] }}</p>
                      }
                    </div>
                    <div class="space-y-1.5">
                      <label hlmLabel for="g-estimada">Fecha estimada</label>
                      <input
                        hlmInput
                        id="g-estimada"
                        name="fechaEstimada"
                        type="date"
                        class="w-full"
                        [min]="fecha()"
                        [(ngModel)]="fechaEstimada"
                      />
                      @if (errores()['fechaEstimada']) {
                        <p class="text-sm text-destructive">{{ errores()['fechaEstimada'] }}</p>
                      }
                    </div>
                  </div>
                  <p class="text-xs text-muted-foreground">
                    El caso sigue abierto con el mismo número; cuando el proveedor vuelva, registras
                    otra intervención.
                  </p>
                </div>
              }
              <div class="space-y-1.5">
                <label hlmLabel for="g-formato">Formato del proveedor (PDF, opcional)</label>
                <input
                  hlmInput
                  id="g-formato"
                  type="file"
                  accept="application/pdf"
                  class="w-full py-1.5"
                  (change)="formatoIntervencion.set($any($event.target).files?.[0] ?? null)"
                />
                @if (errores()['archivo']) {
                  <p class="text-sm text-destructive">{{ errores()['archivo'] }}</p>
                } @else {
                  <p class="text-xs text-muted-foreground">
                    El que deja el técnico en esta visita. Si aún no lo tienes, lo subes después
                    desde el caso.
                  </p>
                }
              </div>
              <hlm-dialog-footer>
                <button hlmBtn type="button" variant="outline" (click)="dialogo.set(null)">
                  Cancelar
                </button>
                <button hlmBtn type="submit" [disabled]="guardando()">
                  {{
                    guardando()
                      ? 'Guardando...'
                      : solucionado() === true
                        ? 'Guardar y cerrar caso'
                        : 'Guardar'
                  }}
                </button>
              </hlm-dialog-footer>
            </form>
          }
        }
      </hlm-dialog-content>
    </hlm-dialog>

    <nx-visor-documento
      [url]="formatoAbierto()?.url ?? null"
      [titulo]="formatoAbierto()?.titulo ?? null"
      (cerrar)="formatoAbierto.set(null)"
    />
  `,
})
export class GarantiasEquipo implements OnInit {
  readonly etiqueta = input.required<string>();
  /** Quien puede cambiar el estado del equipo: abre, envía y cierra casos */
  readonly puedeGestionar = input(false);
  /** Cada vez que sube, abre el formulario "Enviar a garantía" (el botón de la ficha) */
  readonly pedirApertura = input(0);
  /** El caso cambió el estado del equipo: la ficha se vuelve a cargar */
  readonly cambio = output<void>();
  /** Solo este caso, sin el marco de la tarjeta (el panel de Garantías en curso) */
  readonly soloCaso = input<number | null>(null);

  private readonly http = inject(ApiService);
  private readonly router = inject(Router);

  protected readonly resultados = RESULTADOS;
  protected readonly pendientes = PENDIENTES;
  protected readonly clase = claseCaso;
  protected readonly textoCaso = etiquetaCaso;
  protected hoy = hoy();

  readonly casos = signal<CasoGarantia[]>([]);
  readonly visibles = computed(() => {
    const id = this.soloCaso();
    return id ? this.casos().filter((c) => c.id === id) : this.casos();
  });
  /** Los casos cerrados se ven en una línea (se despliegan al pulsarlos) y solo los últimos, para que la ficha no crezca */
  protected readonly CERRADOS_A_LA_VISTA = 3;
  readonly desplegados = signal<ReadonlySet<number>>(new Set());
  readonly verTodos = signal(false);
  readonly cerrados = computed(() => this.visibles().filter((c) => c.etapa === 'CERRADO').length);
  readonly enLista = computed(() => {
    if (this.soloCaso() || this.verTodos()) {
      return this.visibles();
    }
    let cerradosVistos = 0;
    return this.visibles().filter((c) => c.etapa !== 'CERRADO' || ++cerradosVistos <= this.CERRADOS_A_LA_VISTA);
  });
  readonly ocultos = computed(() => this.visibles().length - this.enLista().length);

  sePliega(c: CasoGarantia): boolean {
    return !this.soloCaso() && c.etapa === 'CERRADO';
  }

  plegado(c: CasoGarantia): boolean {
    return this.sePliega(c) && !this.desplegados().has(c.id);
  }

  alternar(id: number): void {
    const nuevos = new Set(this.desplegados());
    if (!nuevos.delete(id)) {
      nuevos.add(id);
    }
    this.desplegados.set(nuevos);
  }

  /** El resultado sin repetir la última intervención: "Reparado tras 2 intervenciones; la última: se cambió el cover" */
  resumenResultado(c: CasoGarantia): string {
    const detalle = c.detalleResultado?.trim() || null;
    const ultima = c.intervenciones.at(-1)?.detalle?.trim() ?? null;
    const n = c.intervenciones.length;
    if (n === 0 || !detalle || detalle !== ultima) {
      return detalle ?? 'Sin detalle.';
    }
    if (n === 1) {
      return `${etiquetaCaso(c)} en una intervención: ${detalle}`;
    }
    return `${etiquetaCaso(c)} tras ${n} intervenciones; la última: ${detalle}`;
  }

  readonly propuesta = signal<PropuestaGarantia | null>(null);
  readonly dialogo = signal<Dialogo | null>(null);
  readonly casoActual = signal<CasoGarantia | null>(null);
  readonly guardando = signal(false);
  readonly errores = signal<Record<string, string>>({});

  readonly proveedor = signal('');
  readonly contacto = signal('');
  readonly numeroCaso = signal('');
  readonly falla = signal('');
  readonly fecha = signal(hoy());
  readonly resultado = signal<string | null>(null);
  readonly serieNueva = signal('');
  readonly detalle = signal('');
  readonly solucionado = signal<boolean | null>(null);
  readonly pendienteTipo = signal<TipoPendiente | null>(null);
  readonly pendiente = signal('');
  readonly fechaEstimada = signal('');
  /** El PDF que dejó el técnico en esta intervención */
  readonly formatoIntervencion = signal<File | null>(null);
  /** El caso cuyo formato se está subiendo */
  readonly subiendoFormato = signal<number | null>(null);
  readonly formatoAbierto = signal<{ url: string; titulo: string } | null>(null);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  constructor() {
    effect(() => {
      if (this.pedirApertura() > 0 && this.puedeGestionar()) {
        void this.abrirApertura();
      }
    });
  }

  private get url(): string {
    return `/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/garantias`;
  }

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  /** ¿Tiene un caso abierto? (la ficha no ofrece abrir otro) */
  tieneAbierto(): boolean {
    return this.casos().some((c) => c.etapa !== 'CERRADO');
  }

  private async cargar(): Promise<void> {
    try {
      this.casos.set(conIntervenciones(await this.http.get<CasoGarantia[]>(this.url)));
    } catch (error) {
      avisos.error(error);
    }
  }

  private limpiar(): void {
    this.errores.set({});
    this.hoy = hoy();
    this.fecha.set(this.hoy);
  }

  async abrirApertura(): Promise<void> {
    // Con un caso abierto no se abre otro (aunque se llegue con ?garantia=1 de un enlace viejo)
    await this.cargar();
    if (this.tieneAbierto()) {
      avisos.error(
        'Este equipo ya tiene un caso de garantía abierto: ciérralo cuando el proveedor lo devuelva.',
      );
      return;
    }
    this.limpiar();
    this.proveedor.set('');
    this.contacto.set('');
    this.numeroCaso.set('');
    this.falla.set('');
    this.propuesta.set(null);
    this.dialogo.set('abrir');
    try {
      const p = await this.http.get<PropuestaGarantia>(`${this.url}/propuesta`);
      this.propuesta.set(p);
      this.proveedor.update((actual) => actual || p.proveedor || '');
      this.contacto.update((actual) => actual || p.contacto || '');
    } catch {
      this.propuesta.set(null);
    }
  }

  abrirDialogo(dialogo: Dialogo, caso: CasoGarantia): void {
    this.limpiar();
    this.casoActual.set(caso);
    this.numeroCaso.set(caso.numeroCaso ?? '');
    this.resultado.set(null);
    this.serieNueva.set('');
    this.detalle.set('');
    this.solucionado.set(null);
    this.pendienteTipo.set(null);
    this.pendiente.set('');
    this.fechaEstimada.set('');
    this.formatoIntervencion.set(null);
    this.dialogo.set(dialogo);
  }

  async abrirCaso(): Promise<void> {
    await this.guardar(async () => {
      await this.http.post<CasoGarantia>(this.url, {
        proveedor: this.proveedor(),
        contacto: this.contacto() || null,
        numeroCaso: this.numeroCaso() || null,
        falla: this.falla(),
        fechaReporte: this.fecha() || null,
      });
      avisos.exito('Caso de garantía abierto: el equipo quedó en reparación.');
    });
  }

  async enviar(): Promise<void> {
    await this.guardar(async () => {
      await this.http.post<CasoGarantia>(
        `/api/inventario/garantias/${this.casoActual()!.id}/enviar`,
        {
          fechaEnvio: this.fecha() || null,
          numeroCaso: this.numeroCaso() || null,
        },
      );
      avisos.exito('Marcado como enviado al proveedor.');
    });
  }

  verFormato(caso: CasoGarantia): void {
    this.formatoAbierto.set({
      url: `${this.apiUrl}/api/inventario/garantias/${caso.id}/formato`,
      titulo: `Formato de garantía · ${caso.proveedor}${caso.numeroCaso ? ' · caso ' + caso.numeroCaso : ''}`,
    });
  }

  verFormatoIntervencion(caso: CasoGarantia, intervencion: IntervencionGarantia): void {
    this.formatoAbierto.set({
      url: `${this.apiUrl}/api/inventario/garantias/${caso.id}/intervenciones/${intervencion.id}/formato`,
      titulo: `Formato · ${caso.proveedor} · ${intervencion.fecha}`,
    });
  }

  /** Desde cuándo y cuánto duró: "Reportado el 16 dic. 2026 · cerrado el mismo día" */
  tiempoDelCaso(c: CasoGarantia): string {
    const fecha = (valor: string | null) =>
      valor ? new Date(valor + 'T00:00:00').toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    const dias = c.diasFuera === 1 ? '1 día' : `${c.diasFuera} días`;
    const reportado = `Reportado el ${fecha(c.fechaReporte)}`;
    if (c.etapa === 'CERRADO' && c.fechaDevolucion) {
      const total = Math.max(
        0,
        Math.round((Date.parse(c.fechaDevolucion) - Date.parse(c.fechaReporte)) / 86_400_000),
      );
      return `${reportado} · cerrado ${total === 0 ? 'el mismo día' : total === 1 ? 'al día siguiente' : `a los ${total} días`}`;
    }
    if (c.etapa === 'ENVIADO') {
      return `${reportado} · ${dias} con el proveedor`;
    }
    return `${reportado} · ${dias} esperando al proveedor (sigue en uso)`;
  }

  textoPendiente(tipo: TipoPendiente | null): string {
    return tipo === 'PIEZA' ? 'una pieza' : tipo === 'VISITA' ? 'otra visita' : 'algo';
  }

  async elegirFormato(caso: CasoGarantia, evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo) {
      return;
    }
    this.subiendoFormato.set(caso.id);
    try {
      await this.subirFormato(caso.id, archivo);
      avisos.exito('Formato de garantía guardado.');
      await this.cargar();
    } catch (error) {
      avisos.error(this.errorDeArchivo(error));
    } finally {
      this.subiendoFormato.set(null);
    }
  }

  private subirFormato(casoId: number, archivo: File): Promise<CasoGarantia> {
    const datos = new FormData();
    datos.append('archivo', archivo);
    return this.http.post<CasoGarantia>(`/api/inventario/garantias/${casoId}/formato`, datos);
  }

  /** El motivo exacto (no es PDF, pesa mucho) viene en el campo "archivo" */
  private errorDeArchivo(error: unknown): ErrorApi {
    const api = ErrorApi.desde(error);
    return api.errores['archivo'] ? new ErrorApi(api.estado, api.errores['archivo']) : api;
  }

  /** Una visita o devolución: si quedó solucionado cierra el caso; si no, queda abierto con lo que falta */
  async registrarIntervencion(): Promise<void> {
    await this.guardar(async () => {
      const solucionado = this.solucionado();
      const datos = new FormData();
      datos.append(
        'datos',
        new Blob(
          [
            JSON.stringify({
              fecha: this.fecha() || null,
              detalle: this.detalle(),
              solucionado,
              resultado: solucionado ? this.resultado() : null,
              numeroSerieNuevo:
                solucionado && this.resultado() === 'REEMPLAZADO' ? this.serieNueva() : null,
              pendienteTipo: solucionado === false ? this.pendienteTipo() : null,
              pendiente: solucionado === false ? this.pendiente() : null,
              fechaEstimada: solucionado === false ? this.fechaEstimada() || null : null,
            }),
          ],
          { type: 'application/json' },
        ),
      );
      const formato = this.formatoIntervencion();
      if (formato) {
        datos.append('archivo', formato);
      }
      const cierre = await this.http.post<CierreGarantia>(
        `/api/inventario/garantias/${this.casoActual()!.id}/intervenciones`,
        datos,
      );
      if (cierre.equipoNuevo && cierre.personaId) {
        avisos.exito(
          `Se registró ${cierre.equipoNuevo}. Asígnaselo a la misma persona para generar su acta.`,
        );
        await this.router.navigate(['/inventario/asignaciones/nueva'], {
          queryParams: {
            equipo: cierre.equipoNuevo,
            persona: cierre.personaBusqueda,
            personaId: cierre.personaId,
            tipo: 'CAMBIO_EQUIPO',
          },
        });
      } else if (cierre.equipoNuevo) {
        avisos.exito(`Se registró ${cierre.equipoNuevo} como disponible.`);
        await this.router.navigate(['/inventario/equipos', cierre.equipoNuevo]);
      } else if (solucionado) {
        avisos.exito('Intervención registrada: caso de garantía cerrado.');
      } else {
        avisos.exito('Intervención registrada: el caso sigue abierto con lo que falta.');
      }
    });
  }

  /** Guarda, vuelve a cargar los casos y avisa a la ficha (el equipo cambió de estado) */
  private async guardar(accion: () => Promise<void>): Promise<void> {
    this.errores.set({});
    this.guardando.set(true);
    try {
      await accion();
      this.dialogo.set(null);
      await this.cargar();
      this.cambio.emit();
    } catch (error) {
      const api = ErrorApi.desde(error);
      if (api.estado === 422 && Object.keys(api.errores).length) {
        this.errores.set(api.errores);
        if (api.errores['general'] && this.dialogo() !== 'abrir') {
          avisos.error(api);
        }
      } else {
        avisos.error(api);
      }
    } finally {
      this.guardando.set(false);
    }
  }
}
