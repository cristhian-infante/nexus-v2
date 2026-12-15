import { Component, effect, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService, ErrorApi } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { parteJson } from './asignaciones.modelo';

/**
 * Informe técnico de una devolución por avería (formato OSFC-TI-FT-01): se redacta o se sube su PDF. Al devolver también
 * puede quedar para después (NINGUNO: el acta lo espera) o no hacerse (SIN: el acta se firma sin él).
 */
export type ModoInforme = 'NINGUNO' | 'SIN' | 'REDACTAR' | 'SUBIR';

export interface DatosInforme {
  fecha: string;
  caracteristicas: string;
  resumen: string;
  descripcion: string;
  actividades: string[];
  actividadesOtro: string;
  programas: string[];
  programasOtro: string;
  softwareReciente: string;
  ultimoUsoFecha: string;
  ultimoUsoHora: string;
}

export interface CabeceraInforme {
  usuarioNombre: string | null;
  usuarioDocumento: string | null;
  tipo: string | null;
  marca: string | null;
  modelo: string | null;
  serie: string | null;
  caracteristicas: string | null;
}

/** El redactado lo valida y firma el usuario desde su acta de devolución; el subido no (validacion null) */
export type ValidacionInforme = 'PENDIENTE' | 'VALIDADO' | 'RECHAZADO';

export interface InformeGuardado {
  id: number;
  origen: 'REDACTADO' | 'SUBIDO';
  fecha: string;
  encargado: string | null;
  actualizado: string | null;
  datos: Partial<Record<keyof DatosInforme, unknown>> | null;
  validacion: ValidacionInforme | null;
  motivoRechazo: string | null;
  rechazadoEn: string | null;
  validadoEn: string | null;
}

export interface VistaInforme {
  cabecera: CabeceraInforme;
  informe: InformeGuardado | null;
  puedeAgregar: boolean;
}

/** Cómo se muestra la validación del usuario */
export const VALIDACIONES_INFORME: Record<ValidacionInforme, { nombre: string; clase: string }> = {
  PENDIENTE: {
    nombre: 'Por validar del usuario',
    clase: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  VALIDADO: {
    nombre: 'Validado por el usuario',
    clase: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  },
  RECHAZADO: {
    nombre: 'Rechazado por el usuario',
    clase: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  },
};

export const ACTIVIDADES_INFORME = [
  { codigo: 'TRABAJO', nombre: 'Trabajo/Oficina' },
  { codigo: 'NAVEGACION', nombre: 'Navegación web' },
  { codigo: 'CORREO', nombre: 'Correo electrónico' },
  { codigo: 'JUEGOS', nombre: 'Juegos' },
];
export const PROGRAMAS_INFORME = [
  { codigo: 'OFFICE', nombre: 'Microsoft Office' },
  { codigo: 'CHROME', nombre: 'Google Chrome' },
  { codigo: 'FIREFOX', nombre: 'Mozilla Firefox' },
];

function hoy(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
}

/** Un informe en blanco: el resumen ejecutivo ya propuesto y las características del modelo del equipo */
export function informeVacio(cabecera?: CabeceraInforme | null): DatosInforme {
  return {
    fecha: hoy(),
    caracteristicas: cabecera?.caracteristicas ?? '',
    resumen: 'Este informe técnico examina el equipo mencionado anteriormente.',
    descripcion: '',
    actividades: [],
    actividadesOtro: '',
    programas: [],
    programasOtro: '',
    softwareReciente: '',
    ultimoUsoFecha: '',
    ultimoUsoHora: '',
  };
}

/** El informe guardado (redactado) para seguir editándolo */
export function informeDesde(vista: VistaInforme): DatosInforme {
  const vacio = informeVacio(vista.cabecera);
  const d = vista.informe?.datos;
  if (!d) {
    return vacio;
  }
  const texto = (valor: unknown): string => (typeof valor === 'string' ? valor : '');

  return {
    fecha: texto(d.fecha) || vacio.fecha,
    caracteristicas: texto(d.caracteristicas) || vacio.caracteristicas,
    resumen: texto(d.resumen),
    descripcion: texto(d.descripcion),
    actividades: Array.isArray(d.actividades) ? (d.actividades as string[]) : [],
    actividadesOtro: texto(d.actividadesOtro),
    programas: Array.isArray(d.programas) ? (d.programas as string[]) : [],
    programasOtro: texto(d.programasOtro),
    softwareReciente: texto(d.softwareReciente),
    ultimoUsoFecha: texto(d.ultimoUsoFecha),
    ultimoUsoHora: texto(d.ultimoUsoHora).slice(0, 5),
  };
}

/** Pone el informe en el envío: "informe" (JSON) si se redactó o "informePdf" si se sube */
export function agregarInforme(
  envio: FormData,
  modo: ModoInforme,
  datos: DatosInforme,
  archivo: File | null,
): void {
  if (modo === 'SUBIR' && archivo) {
    envio.append('informePdf', archivo);
  } else if (modo === 'REDACTAR') {
    const vacioANulo = (texto: string): string | null => (texto.trim() ? texto.trim() : null);
    envio.append(
      'informe',
      parteJson({
        fecha: datos.fecha || null,
        caracteristicas: vacioANulo(datos.caracteristicas),
        resumen: vacioANulo(datos.resumen),
        descripcion: datos.descripcion,
        actividades: datos.actividades,
        actividadesOtro: vacioANulo(datos.actividadesOtro),
        programas: datos.programas,
        programasOtro: vacioANulo(datos.programasOtro),
        softwareReciente: vacioANulo(datos.softwareReciente),
        ultimoUsoFecha: datos.ultimoUsoFecha || null,
        ultimoUsoHora: datos.ultimoUsoHora || null,
      }),
    );
  }
}

/**
 * Los campos del informe técnico con el orden del formato: redactarlo (encabezado con el usuario y el equipo,
 * resumen, descripción del problema, uso de la PC, software reciente y último día de uso) o subir su PDF.
 */
@Component({
  selector: 'nx-informe-tecnico-campos',
  imports: [FormsModule, HlmInputImports, HlmLabelImports, HlmTextareaImports],
  template: `
    <div class="space-y-3">
      <div
        class="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm"
        role="radiogroup"
        aria-label="Informe técnico"
      >
        @for (opcion of opciones(); track opcion.valor) {
          <button
            type="button"
            role="radio"
            [attr.aria-checked]="modo() === opcion.valor"
            class="flex-1 rounded-md px-3 py-1.5 font-medium transition"
            [class]="
              modo() === opcion.valor
                ? 'bg-background shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            (click)="modo.set(opcion.valor)"
          >
            {{ opcion.nombre }}
          </button>
        }
      </div>
      @if (error('informe')) {
        <p class="text-sm text-destructive">{{ error('informe') }}</p>
      }
      @if (modo() === 'NINGUNO') {
        <p class="text-xs text-muted-foreground">
          El acta de devolución se podrá firmar cuando agregues el informe desde la asignación.
        </p>
      }
      @if (modo() === 'SIN') {
        <p class="text-xs text-muted-foreground">
          El acta de devolución se firma sin informe técnico. Si luego hace falta, se agrega desde la asignación.
        </p>
      }

      @if (modo() === 'SUBIR') {
        <div class="space-y-1.5">
          <label hlmLabel for="informe-pdf">PDF del informe técnico (hasta 10 MB)</label>
          <input
            hlmInput
            id="informe-pdf"
            type="file"
            accept="application/pdf"
            class="w-full"
            (change)="archivo.set($any($event.target).files?.[0] ?? null)"
          />
          @if (error('informePdf')) {
            <p class="text-sm text-destructive">{{ error('informePdf') }}</p>
          }
        </div>
      }

      @if (modo() === 'REDACTAR') {
        @if (cabecera(); as c) {
          <dl class="grid gap-x-4 gap-y-1 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
            <div class="sm:col-span-2">
              <dt class="inline text-muted-foreground">Usuario:</dt>
              <dd class="inline font-medium">{{ c.usuarioNombre ?? '—' }}</dd>
            </div>
            <div>
              <dt class="inline text-muted-foreground">DNI:</dt>
              <dd class="inline font-medium">{{ c.usuarioDocumento ?? '—' }}</dd>
            </div>
            <div>
              <dt class="inline text-muted-foreground">Marca:</dt>
              <dd class="inline font-medium">{{ c.marca ?? '—' }}</dd>
            </div>
            <div>
              <dt class="inline text-muted-foreground">Modelo:</dt>
              <dd class="inline font-medium">{{ c.modelo ?? '—' }}</dd>
            </div>
            <div>
              <dt class="inline text-muted-foreground">Serie:</dt>
              <dd class="inline font-medium">{{ c.serie ?? '—' }}</dd>
            </div>
          </dl>
        }
        <div class="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <div class="space-y-1.5">
            <label hlmLabel for="informe-fecha">Fecha del informe</label>
            <input
              hlmInput
              id="informe-fecha"
              name="informeFecha"
              type="date"
              class="w-full"
              [(ngModel)]="datos().fecha"
            />
          </div>
          <div class="space-y-1.5">
            <label hlmLabel for="informe-caracteristicas">Características</label>
            <input
              hlmInput
              id="informe-caracteristicas"
              name="informeCaracteristicas"
              class="w-full"
              maxlength="500"
              placeholder="Procesador / RAM y disco / sistema operativo"
              [(ngModel)]="datos().caracteristicas"
            />
          </div>
        </div>
        <div class="space-y-1.5">
          <label hlmLabel for="informe-resumen">Resumen ejecutivo</label>
          <textarea
            hlmTextarea
            id="informe-resumen"
            name="informeResumen"
            rows="2"
            maxlength="2000"
            class="w-full"
            [(ngModel)]="datos().resumen"
          ></textarea>
        </div>
        <div class="space-y-1.5">
          <label hlmLabel for="informe-descripcion"
            >Descripción del problema y diagnóstico de TI</label
          >
          <textarea
            hlmTextarea
            id="informe-descripcion"
            name="informeDescripcion"
            rows="5"
            maxlength="5000"
            class="w-full"
            placeholder="Qué le pasó al equipo, qué se revisó y la conclusión"
            [(ngModel)]="datos().descripcion"
          ></textarea>
          @if (error('informeDescripcion')) {
            <p class="text-sm text-destructive">{{ error('informeDescripcion') }}</p>
          }
        </div>

        <fieldset class="space-y-1.5">
          <legend class="text-sm font-medium">
            ¿Qué actividades realizaba cuando se produjo el problema?
          </legend>
          <div class="flex flex-wrap gap-2">
            @for (a of actividades; track a.codigo) {
              <label
                class="flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-sm hover:bg-muted"
              >
                <input
                  type="checkbox"
                  class="accent-primary"
                  [checked]="datos().actividades.includes(a.codigo)"
                  (change)="alternar('actividades', a.codigo)"
                />
                {{ a.nombre }}
              </label>
            }
          </div>
          <input
            hlmInput
            name="informeActividadesOtro"
            class="w-full"
            maxlength="500"
            placeholder="Otro (especifique)"
            [(ngModel)]="datos().actividadesOtro"
          />
        </fieldset>

        <fieldset class="space-y-1.5">
          <legend class="text-sm font-medium">
            ¿Qué programas o aplicaciones estaba utilizando?
          </legend>
          <div class="flex flex-wrap gap-2">
            @for (p of programas; track p.codigo) {
              <label
                class="flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-sm hover:bg-muted"
              >
                <input
                  type="checkbox"
                  class="accent-primary"
                  [checked]="datos().programas.includes(p.codigo)"
                  (change)="alternar('programas', p.codigo)"
                />
                {{ p.nombre }}
              </label>
            }
          </div>
          <input
            hlmInput
            name="informeProgramasOtro"
            class="w-full"
            maxlength="500"
            placeholder="Otro (especifique)"
            [(ngModel)]="datos().programasOtro"
          />
        </fieldset>

        <div class="space-y-1.5">
          <label hlmLabel for="informe-software"
            >¿Realizó alguna actualización o instalación de software recientemente?</label
          >
          <textarea
            hlmTextarea
            id="informe-software"
            name="informeSoftware"
            rows="2"
            maxlength="1000"
            class="w-full"
            [(ngModel)]="datos().softwareReciente"
          ></textarea>
        </div>
        <div class="space-y-1.5">
          <span hlmLabel>Último día en que usó el equipo sin problemas</span>
          <div class="flex flex-wrap gap-2">
            <input
              hlmInput
              name="informeUltimoUsoFecha"
              type="date"
              aria-label="Fecha"
              class="w-44"
              [max]="hoy"
              [(ngModel)]="datos().ultimoUsoFecha"
            />
            <input
              hlmInput
              name="informeUltimoUsoHora"
              type="time"
              aria-label="Hora"
              class="w-32"
              [(ngModel)]="datos().ultimoUsoHora"
            />
          </div>
          @if (error('informeUltimoUso')) {
            <p class="text-sm text-destructive">{{ error('informeUltimoUso') }}</p>
          }
        </div>
        <p class="text-xs text-muted-foreground">
          El PDF sale con el formato OSFC-TI-FT-01, tu firma registrada como encargado del
          diagnóstico y la del usuario cuando firme el acta de devolución.
        </p>
      }
    </div>
  `,
})
export class InformeTecnicoCampos {
  readonly modo = model<ModoInforme>('NINGUNO');
  readonly datos = model.required<DatosInforme>();
  readonly archivo = model<File | null>(null);
  readonly cabecera = input<CabeceraInforme | null>(null);
  readonly errores = input<Record<string, string>>({});
  /** "Después" y "Sin informe" solo al devolver (se agrega luego desde la asignación) */
  readonly conNinguno = input(true);

  protected readonly actividades = ACTIVIDADES_INFORME;
  protected readonly programas = PROGRAMAS_INFORME;
  protected readonly hoy = hoy();

  opciones(): { valor: ModoInforme; nombre: string }[] {
    const todas: { valor: ModoInforme; nombre: string }[] = [
      { valor: 'NINGUNO', nombre: 'Después' },
      { valor: 'REDACTAR', nombre: 'Redactar' },
      { valor: 'SUBIR', nombre: 'Subir PDF' },
      { valor: 'SIN', nombre: 'Sin informe' },
    ];
    return this.conNinguno() ? todas : todas.filter((o) => o.valor === 'REDACTAR' || o.valor === 'SUBIR');
  }

  error(campo: string): string | undefined {
    return this.errores()[campo];
  }

  alternar(lista: 'actividades' | 'programas', codigo: string): void {
    const d = this.datos();
    d[lista] = d[lista].includes(codigo)
      ? d[lista].filter((c) => c !== codigo)
      : [...d[lista], codigo];
  }
}

/** Agregar o reemplazar el informe técnico de una devolución por avería ya registrada */
@Component({
  selector: 'nx-informe-tecnico-dialogo',
  imports: [InformeTecnicoCampos, HlmDialogImports, HlmButtonImports],
  template: `
    <hlm-dialog [state]="abierta() ? 'open' : 'closed'" (closed)="abierta.set(false)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[92vh] overflow-y-auto sm:max-w-2xl"
      >
        <hlm-dialog-header>
          <h3 hlmDialogTitle>
            {{ vista()?.informe ? 'Reemplazar' : 'Agregar' }} informe técnico{{
              etiqueta() ? ' de ' + etiqueta() : ''
            }}
          </h3>
          <p hlmDialogDescription>
            Redáctalo con el formato OSFC-TI-FT-01 o sube el PDF que ya tienes.
          </p>
        </hlm-dialog-header>
        @if (vista(); as v) {
          @if (v.informe?.validacion === 'RECHAZADO') {
            <p
              class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
            >
              <span class="font-medium">El usuario lo rechazó:</span> {{ v.informe?.motivoRechazo }}
            </p>
          }
          <nx-informe-tecnico-campos
            [(modo)]="modo"
            [(datos)]="datos"
            [(archivo)]="archivo"
            [cabecera]="v.cabecera"
            [errores]="errores()"
            [conNinguno]="false"
          />
        } @else {
          <p class="py-10 text-center text-sm text-muted-foreground">Cargando...</p>
        }
        <hlm-dialog-footer>
          <button hlmBtn type="button" variant="outline" (click)="abierta.set(false)">
            Cancelar
          </button>
          <button
            hlmBtn
            type="button"
            [disabled]="guardando() || !vista() || (modo() === 'SUBIR' && !archivo())"
            (click)="guardar()"
          >
            {{ guardando() ? 'Guardando...' : 'Guardar informe' }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class InformeTecnicoDialogo {
  readonly abierta = model(false);
  readonly asignacionId = input.required<number>();
  readonly etiqueta = input<string | null>(null);
  readonly hecho = output<void>();

  private readonly http = inject(ApiService);
  readonly vista = signal<VistaInforme | null>(null);
  readonly modo = signal<ModoInforme>('REDACTAR');
  readonly datos = signal<DatosInforme>(informeVacio());
  readonly archivo = signal<File | null>(null);
  readonly errores = signal<Record<string, string>>({});
  readonly guardando = signal(false);

  constructor() {
    effect(() => {
      if (this.abierta()) {
        void this.cargar();
      }
    });
  }

  private async cargar(): Promise<void> {
    this.vista.set(null);
    this.errores.set({});
    this.archivo.set(null);
    try {
      const vista = await this.http.get<VistaInforme>(
        `/api/inventario/asignaciones/${this.asignacionId()}/informe-tecnico`,
      );
      this.datos.set(informeDesde(vista));
      this.modo.set(vista.informe?.origen === 'SUBIDO' ? 'SUBIR' : 'REDACTAR');
      this.vista.set(vista);
    } catch (error) {
      avisos.error(error);
    }
  }

  async guardar(): Promise<void> {
    this.guardando.set(true);
    this.errores.set({});
    const envio = new FormData();
    agregarInforme(envio, this.modo(), this.datos(), this.archivo());
    try {
      await this.http.post(
        `/api/inventario/asignaciones/${this.asignacionId()}/informe-tecnico`,
        envio,
      );
      avisos.exito('Informe técnico guardado.');
      this.abierta.set(false);
      this.hecho.emit();
    } catch (error) {
      const errorApi = ErrorApi.desde(error);
      errorApi.estado === 422 ? this.errores.set(errorApi.errores) : avisos.error(errorApi);
    } finally {
      this.guardando.set(false);
    }
  }
}
