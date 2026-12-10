import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { SelectorBuscable } from '../../compartido/selector-buscable';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Máximo de cuotas por planilla (formato OSFC-TI-FT-06) */
export const MAX_CUOTAS = 24;

/** Día en que cierra la planilla: desde ese día la primera cuota pasa al mes siguiente */
export const CIERRE_PLANILLA = 22;

export type Modalidad = 'PLANILLA' | 'ABONO';
export type Moneda = 'USD' | 'PEN';

const aMes = (anio: number, mes: number): string => `${anio}-${String(mes + 1).padStart(2, '0')}`;

/** "2026-11" → "Noviembre 2026" */
export function nombreMes(mesAnio: string): string {
  const [anio, mes] = mesAnio.split('-').map(Number);
  return `${MESES[mes - 1]} ${anio}`;
}

/** Mes de la primera cuota si no se elige otro: antes del 22, el mes en curso; desde el 22, el siguiente (como el servidor). */
export function inicioAutomatico(hoy = new Date()): string {
  const fecha = new Date(hoy.getFullYear(), hoy.getMonth() + (hoy.getDate() >= CIERRE_PLANILLA ? 1 : 0), 1);
  return aMes(fecha.getFullYear(), fecha.getMonth());
}

/**
 * Cuotas iguales desde el mes de inicio, con el ajuste del redondeo en la última (como el servidor y
 * v1): 1000 en 3 → 333.33, 333.33, 333.34.
 */
export function cronograma(precio: number, cuotas: number, mesInicio: string): { item: number; periodo: string; monto: number }[] {
  const n = Math.max(1, Math.min(MAX_CUOTAS, Math.trunc(cuotas) || 1));
  const centavos = Math.round(precio * 100);
  const base = Math.floor(centavos / n);
  const [anio, mes] = mesInicio.split('-').map(Number);

  return Array.from({ length: n }, (_, i) => {
    const fecha = new Date(anio, mes - 1 + i, 1);
    return {
      item: i + 1,
      periodo: `${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`,
      monto: (i === n - 1 ? centavos - base * (n - 1) : base) / 100,
    };
  });
}

const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
  'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis',
  'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function letras(n: number): string {
  const menor100 = (x: number) => (x < 30 ? UNIDADES[x] : DECENAS[Math.floor(x / 10)] + (x % 10 ? ' y ' + UNIDADES[x % 10] : ''));
  const menor1000 = (x: number) => (x === 100 ? 'cien' : [CENTENAS[Math.floor(x / 100)], x % 100 ? menor100(x % 100) : ''].filter(Boolean).join(' '));
  const apocope = (s: string) => s.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  if (n === 0) {
    return 'cero';
  }
  const millones = Math.floor(n / 1e6);
  const miles = Math.floor((n % 1e6) / 1000);
  const resto = n % 1000;

  return [
    millones ? (millones === 1 ? 'un millón' : apocope(menor1000(millones)) + ' millones') : '',
    miles ? (miles === 1 ? 'mil' : apocope(menor1000(miles)) + ' mil') : '',
    resto ? menor1000(resto) : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** "S/ 1,250.50 (Mil doscientos cincuenta con 50/100 soles)": como lo escribe el formato */
export function precioEnTexto(monto: number, moneda: Moneda): string {
  const centavos = Math.round(monto * 100);
  const entero = Math.floor(centavos / 100);
  const texto = letras(entero);
  const cifra = (centavos / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return `${moneda === 'USD' ? 'US$' : 'S/'} ${cifra} (${texto.charAt(0).toUpperCase() + texto.slice(1)} con ${String(centavos % 100).padStart(2, '0')}/100 ${moneda === 'USD' ? 'dólares' : 'soles'})`;
}

/**
 * Venta del equipo a un colaborador, con los dos formatos de TI: descuento por planilla (OSFC-TI-FT-06,
 * con autorización y cronograma) o abono en cuenta (OSF-TI-FT-06, deposita y adjunta el voucher). El
 * equipo queda reservado hasta que el comprador firma el acta.
 */
@Component({
  selector: 'nx-vender-equipo',
  imports: [SelectorBuscable, DecimalPipe, FormsModule, HlmButtonImports, HlmDialogImports, HlmInputImports, HlmLabelImports, HlmTextareaImports, BuscarPersona],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="abierto.set(false)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="max-h-[94dvh] w-[calc(100vw-1.5rem)] overflow-y-auto sm:max-w-[min(80rem,calc(100vw-4rem))]">
        <form class="space-y-5" (ngSubmit)="vender()">
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Vender {{ etiqueta() }}</h3>
            <p hlmDialogDescription>El equipo queda reservado hasta que el comprador firme el formato de venta.</p>
          </hlm-dialog-header>

          <!-- A lo ancho: a la izquierda el comprador y el precio, a la derecha los datos del equipo (todo a la vista, sin bajar) -->
          <div class="grid gap-5 lg:grid-cols-2 lg:items-start">
          <div class="space-y-5">
          <!-- Modalidad de pago -->
          <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Modalidad de pago">
            @for (m of modalidades; track m.valor) {
              <button
                type="button"
                role="radio"
                class="rounded-xl border p-3 text-left transition-colors"
                [class]="modalidad() === m.valor ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'hover:bg-muted/50'"
                [attr.aria-checked]="modalidad() === m.valor"
                (click)="modalidad.set(m.valor)"
              >
                <span class="block text-sm font-semibold">{{ m.titulo }}</span>
                <span class="mt-0.5 block text-xs text-muted-foreground">{{ m.detalle }}</span>
              </button>
            }
          </div>
          @if (errores()['modalidad']) { <p class="text-sm text-destructive">{{ errores()['modalidad'] }}</p> }

          <div class="space-y-1.5">
            <span hlmLabel>Comprador</span>
            <nx-buscar-persona idEntrada="comprador" [(elegida)]="comprador" />
            @if (errores()['personaId']) { <p class="text-sm text-destructive">{{ errores()['personaId'] }}</p> }
          </div>

          @if (esPlanilla()) {
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="space-y-1.5">
                <label hlmLabel for="cargoVenta">Cargo</label>
                <input hlmInput id="cargoVenta" name="cargo" maxlength="150" class="w-full" placeholder="El de su ficha" [(ngModel)]="cargo" />
                @if (errores()['cargo']) { <p class="text-sm text-destructive">{{ errores()['cargo'] }}</p> }
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="ciudadVenta">Ciudad de firma</label>
                <input hlmInput id="ciudadVenta" name="ciudad" maxlength="80" class="w-full" [(ngModel)]="ciudad" />
                @if (errores()['ciudad']) { <p class="text-sm text-destructive">{{ errores()['ciudad'] }}</p> }
              </div>
            </div>
          }

          <!-- Precio -->
          <div class="grid gap-3" [class]="esPlanilla() ? 'sm:grid-cols-4' : 'sm:grid-cols-2'">
            <div class="space-y-1.5">
              <label hlmLabel for="moneda">Moneda</label>
              <select id="moneda" name="moneda" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [ngModel]="moneda()" (ngModelChange)="moneda.set($event)">
                <option value="USD">Dólares (US$)</option>
                <option value="PEN">Soles (S/)</option>
              </select>
            </div>
            <div class="space-y-1.5">
              <label hlmLabel for="precio">{{ esPlanilla() ? 'Precio total' : 'Precio pactado' }} ({{ simbolo() }})</label>
              <input hlmInput id="precio" name="precio" type="number" min="1" step="0.01" inputmode="decimal" class="w-full" [ngModel]="precio()" (ngModelChange)="precio.set($event)" />
              @if (errores()['precio']) { <p class="text-sm text-destructive">{{ errores()['precio'] }}</p> }
            </div>
            @if (esPlanilla()) {
              <div class="space-y-1.5">
                <label hlmLabel for="cuotas">Cuotas</label>
                <select id="cuotas" name="cuotas" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [ngModel]="cuotas()" (ngModelChange)="cuotas.set(+$event)">
                  @for (n of numerosDeCuotas; track n) {
                    <option [ngValue]="n" [selected]="n === cuotas()">{{ n }}</option>
                  }
                </select>
                @if (errores()['cuotas']) { <p class="text-sm text-destructive">{{ errores()['cuotas'] }}</p> }
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="mesInicio">Primer descuento</label>
                <select id="mesInicio" name="mesInicio" class="h-9 w-full rounded-md border bg-background px-2 text-sm" [ngModel]="mesInicio()" (ngModelChange)="mesInicio.set($event)">
                  <option value="" [selected]="!mesInicio()">Automático: {{ nombreMes(automatico) }}</option>
                  @for (m of mesesPosibles; track m) {
                    <option [value]="m" [selected]="m === mesInicio()">{{ nombreMes(m) }}</option>
                  }
                </select>
                @if (errores()['mesInicio']) { <p class="text-sm text-destructive">{{ errores()['mesInicio'] }}</p> }
              </div>
            }
          </div>

          @if (Number(precio()) >= 1) {
            <p class="rounded-lg bg-muted/50 px-3 py-2 text-sm"><span class="text-muted-foreground">Son:</span> {{ textoPrecio() }}</p>
          }
          @if (esPlanilla() && cuotasCalculadas().length > 0) {
            <p class="text-xs text-muted-foreground">
              La planilla cierra el {{ cierre }} de cada mes: hoy la primera cuota sería en {{ nombreMes(automatico) }}.
              @if (mesInicio()) {
                Elegiste empezar en <strong class="text-foreground">{{ nombreMes(mesInicio()) }}</strong>.
              }
            </p>
            <div class="max-h-48 overflow-auto rounded-md border">
              <table class="w-full text-sm">
                <thead class="bg-muted text-xs text-muted-foreground"><tr><th class="px-3 py-1.5 text-left">Cuota</th><th class="px-3 py-1.5 text-left">Periodo</th><th class="px-3 py-1.5 text-right">Monto</th></tr></thead>
                <tbody class="divide-y">
                  @for (c of cuotasCalculadas(); track c.item) {
                    <tr><td class="px-3 py-1">{{ c.item }}</td><td class="px-3 py-1">{{ c.periodo }}</td><td class="px-3 py-1 text-right tabular-nums">{{ simbolo() }} {{ c.monto | number: '1.2-2' }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          }
          </div>

          <div class="space-y-5">
          <!-- Datos del equipo que pide el formato y no están en su ficha -->
          <fieldset class="space-y-3 rounded-xl border p-3">
            <legend class="px-1 text-xs font-semibold text-muted-foreground">Datos del equipo en el formato</legend>
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="space-y-1.5">
                <label hlmLabel for="estadoEquipo">Estado</label>
                <input hlmInput id="estadoEquipo" name="estadoEquipo" maxlength="40" class="w-full" [(ngModel)]="estadoEquipo" />
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="capacidad">Capacidad</label>
                <input hlmInput id="capacidad" name="capacidad" maxlength="60" class="w-full" placeholder="La del modelo (SSD / HDD)" [(ngModel)]="capacidad" />
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="numeroVenta">Número (teléfono)</label>
                <input hlmInput id="numeroVenta" name="numero" maxlength="20" inputmode="tel" class="w-full" [(ngModel)]="numero" />
              </div>
              <div class="space-y-1.5">
                <label hlmLabel for="imei">IMEI (teléfono)</label>
                <input hlmInput id="imei" name="imei" maxlength="20" inputmode="numeric" class="w-full" [(ngModel)]="imei" />
              </div>
              <div class="space-y-1.5 sm:col-span-2">
                <label hlmLabel for="accesorios">Accesorios</label>
                <input hlmInput id="accesorios" name="accesorios" maxlength="200" class="w-full" placeholder="Ej.: Cargador" [(ngModel)]="accesorios" />
              </div>
            </div>
          </fieldset>

          <div class="space-y-1.5">
            <label hlmLabel for="observacionesVenta">Observaciones (opcional)</label>
            <textarea hlmTextarea id="observacionesVenta" name="observaciones" rows="2" maxlength="2000" class="w-full" [(ngModel)]="observaciones"></textarea>
          </div>
          </div>
          </div>
          @if (errores()['equipo']) { <p class="text-sm text-destructive">{{ errores()['equipo'] }}</p> }

          <hlm-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="abierto.set(false)">Cancelar</button>
            <button hlmBtn type="submit" [disabled]="guardando() || !comprador()">{{ guardando() ? 'Registrando...' : 'Registrar venta' }}</button>
          </hlm-dialog-footer>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class VenderEquipo {
  private readonly http = inject(ApiService);
  private readonly router = inject(Router);

  readonly abierto = model(false);
  readonly etiqueta = input.required<string>();

  protected readonly Number = Number;
  protected readonly nombreMes = nombreMes;
  protected readonly cierre = CIERRE_PLANILLA;
  protected readonly modalidades: { valor: Modalidad; titulo: string; detalle: string }[] = [
    { valor: 'PLANILLA', titulo: 'Descuento por planilla', detalle: 'En cuotas mensuales, con autorización de descuento (OSFC-TI-FT-06).' },
    { valor: 'ABONO', titulo: 'Abono en cuenta', detalle: 'El colaborador deposita y adjunta el voucher (OSF-TI-FT-06).' },
  ];
  protected readonly numerosDeCuotas = Array.from({ length: MAX_CUOTAS }, (_, i) => i + 1);
  protected readonly automatico = inicioAutomatico();
  /** Para elegir otro mes: desde el mes en curso, trece meses */
  protected readonly mesesPosibles = Array.from({ length: 13 }, (_, i) => {
    const hoy = new Date();
    const fecha = new Date(hoy.getFullYear(), hoy.getMonth() + i, 1);
    return aMes(fecha.getFullYear(), fecha.getMonth());
  });

  readonly modalidad = signal<Modalidad>('PLANILLA');
  readonly moneda = signal<Moneda>('USD');
  readonly comprador = signal<PersonaEncontrada | null>(null);
  readonly precio = signal<number | null>(null);
  readonly cuotas = signal(1);
  /** Vacío = automático por el cierre del 22 */
  readonly mesInicio = signal('');
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);
  cargo = '';
  ciudad = 'Lima';
  estadoEquipo = 'Usado';
  capacidad = '';
  numero = '';
  imei = '';
  accesorios = '';
  observaciones = '';

  readonly esPlanilla = computed(() => this.modalidad() === 'PLANILLA');
  readonly simbolo = computed(() => (this.moneda() === 'USD' ? 'US$' : 'S/'));
  readonly textoPrecio = computed(() => precioEnTexto(Number(this.precio()), this.moneda()));
  readonly cuotasCalculadas = computed(() => {
    const precio = Number(this.precio());
    return precio >= 1 ? cronograma(precio, Number(this.cuotas()), this.mesInicio() || this.automatico) : [];
  });

  constructor() {
    // El cargo de la autorización sale de la ficha del comprador (se puede corregir)
    effect(() => {
      this.cargo = this.comprador()?.cargo ?? '';
    });
  }

  async vender(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    const planilla = this.esPlanilla();
    try {
      const resultado = await this.http.post<{ actaId: number; codigo: string }>(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/vender`, {
        personaId: this.comprador()?.id,
        modalidad: this.modalidad(),
        moneda: this.moneda(),
        precio: this.precio(),
        cuotas: planilla ? this.cuotas() : null,
        mesInicio: planilla ? this.mesInicio() || null : null,
        ciudad: planilla ? this.ciudad : null,
        cargo: planilla ? this.cargo : null,
        estadoEquipo: this.estadoEquipo,
        capacidad: this.capacidad,
        numero: this.numero,
        imei: this.imei,
        accesorios: this.accesorios,
        observaciones: this.observaciones,
      });
      avisos.exito(`Venta registrada: ${this.etiqueta()} queda reservado hasta que el comprador firme el formato ${resultado.codigo}.`);
      this.abierto.set(false);
      this.router.navigate(['/inventario/actas', resultado.actaId]);
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
