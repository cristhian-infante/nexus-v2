import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBriefcase,
  lucideBuilding,
  lucideCalendarDays,
  lucideIdCard,
  lucideMail,
  lucideMapPin,
  lucideNetwork,
  lucideTriangleAlert,
} from '@ng-icons/lucide';
import { CONFIGURACION } from '../nucleo/configuracion';
import { nombreApp } from '../nucleo/marca';
import { iniciales } from './iniciales';

/** La ficha de una persona (FichasDePersona.Ficha del backend): lo de RR.HH. primero y nada sensible */
export interface FichaPersona {
  /** Como se muestra: el nombre del usuario o, si no tiene, el de la persona */
  nombre: string | null;
  /** Nombres y apellidos como los tiene RR.HH. */
  nombreCompleto: string | null;
  correo: string | null;
  area: string | null;
  /** Supervisor de RR.HH. (o el jefe de Microsoft si RR.HH. no lo tiene) */
  jefe: string | null;
  /** El correo de ese jefe */
  jefeCorreo: string | null;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  cargo: string | null;
  empresa: string | null;
  /** El logo de su empresa: la portada */
  empresaLogo: string | null;
  sede: string | null;
  /** Gerente de RR.HH.: aprueba sus solicitudes */
  gerente: string | null;
  /** El correo de ese gerente */
  gerenteCorreo: string | null;
  gerenteEnNexus: boolean;
  fechaIngreso: string | null;
  /** Cuándo se actualizaron sus datos de RR.HH. */
  datosRrhhAl: string | null;
  personaId: number | null;
  usuarioId: number | null;
  usuarioActivo: boolean | null;
}

/** Siglas que se quedan en mayúsculas y conectores que van en minúscula (salvo al inicio) */
const SIGLAS = new Set([
  'TI',
  'RRHH',
  'RR.HH.',
  'SAP',
  'SIGA',
  'SST',
  'SSOMA',
  'QA',
  'SAC',
  'S.A.',
  'S.A.C.',
  'EIRL',
]);
const CONECTORES = new Set([
  'de',
  'del',
  'la',
  'las',
  'los',
  'el',
  'y',
  'e',
  'en',
  'para',
  'por',
  'a',
]);

/**
 * "MUÑOZ ALEMAN JONATHAN" → "Muñoz Aleman Jonathan"; "ASISTENTE DE INFRAESTRUCTURA TI" → "Asistente de Infraestructura TI"
 * (RR.HH. escribe nombres y cargos en mayúsculas)
 */
export function nombrePropio(texto: string | null | undefined): string | null {
  if (!texto) {
    return null;
  }

  return texto
    .trim()
    .split(/\s+/)
    .map((palabra, i) => {
      if (SIGLAS.has(palabra.toLocaleUpperCase('es-PE'))) {
        return palabra.toLocaleUpperCase('es-PE');
      }
      const minuscula = palabra.toLocaleLowerCase('es-PE');
      if (i > 0 && CONECTORES.has(minuscula)) {
        return minuscula;
      }
      return minuscula.replace(
        /(^|['-])(\p{L})/gu,
        (_, separador: string, letra: string) => separador + letra.toLocaleUpperCase('es-PE'),
      );
    })
    .join(' ');
}

/** "2 años y 3 meses" desde la fecha de ingreso; null si es de este mes o no hay fecha */
export function antiguedad(fechaIngreso: string | null, hoy = new Date()): string | null {
  if (!fechaIngreso) {
    return null;
  }
  const [anio, mes, dia] = fechaIngreso.split('-').map(Number);
  let meses =
    (hoy.getFullYear() - anio) * 12 + (hoy.getMonth() + 1 - mes) - (hoy.getDate() < dia ? 1 : 0);
  if (meses < 1) {
    return null;
  }
  const anios = Math.floor(meses / 12);
  meses %= 12;
  const partes = [
    anios ? `${anios} ${anios === 1 ? 'año' : 'años'}` : '',
    meses ? `${meses} ${meses === 1 ? 'mes' : 'meses'}` : '',
  ];

  return partes.filter(Boolean).join(' y ');
}

/** Un dato de una tarjeta: título, valor, su ícono y (opcional) una nota debajo */
interface Dato {
  titulo: string;
  valor: string;
  icono: string;
  nota?: string;
}

/**
 * La ficha de una persona como en Mi perfil, en el detalle de un usuario y en el de una persona: la portada con el
 * logo de su empresa (nítido arriba y difuminado hacia abajo, como la portada de TikTok), sus iniciales, su trabajo y
 * a quién reporta. Lo que va junto al nombre (estado, botones) se pone con un elemento que lleve el atributo
 * {@code acciones}; debajo de las tarjetas, el contenido sin atributo.
 */
@Component({
  selector: 'nx-ficha-persona',
  imports: [NgIcon],
  providers: [
    provideIcons({
      lucideBriefcase,
      lucideBuilding,
      lucideCalendarDays,
      lucideIdCard,
      lucideMail,
      lucideMapPin,
      lucideNetwork,
      lucideTriangleAlert,
    }),
  ],
  host: { class: 'flex flex-col gap-5' },
  template: `
    <section class="overflow-hidden rounded-2xl border bg-card shadow-xs">
      <!-- Portada: el logo de su empresa, enfocado arriba y difuminado abajo hasta fundirse con la tarjeta -->
      <div class="relative h-44 overflow-hidden bg-white md:h-60">
        @if (logo(); as url) {
          <!-- El mismo logo, ampliado y borroso, llena el fondo con sus colores -->
          <img
            [src]="url"
            alt=""
            aria-hidden="true"
            class="absolute inset-0 h-full w-full scale-150 object-cover opacity-25 blur-2xl"
          />
          <img
            [src]="url"
            [alt]="'Logo de ' + (ficha()?.empresa ?? 'la empresa')"
            class="absolute inset-x-0 top-6 mx-auto h-24 w-auto max-w-[75%] object-contain md:top-8 md:h-36"
          />
        } @else if (ficha()?.empresa; as empresa) {
          <div class="absolute inset-0 bg-gradient-to-br from-sidebar to-sidebar-primary"></div>
          <span
            class="absolute inset-x-0 top-10 mx-auto max-w-[85%] truncate text-center text-3xl font-black tracking-tight text-white/80 uppercase md:top-14 md:text-5xl"
            >{{ empresa }}</span
          >
        } @else {
          <div class="absolute inset-0 bg-gradient-to-br from-sidebar to-sidebar-primary"></div>
        }
        <div
          class="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-b from-transparent via-card/70 to-card"
        ></div>
      </div>

      <div
        class="relative -mt-16 flex flex-col items-center gap-3 px-5 pb-6 text-center md:-mt-14 md:flex-row md:items-end md:gap-5 md:px-8 md:text-left"
      >
        <span
          class="relative grid size-28 shrink-0 place-items-center rounded-full border-4 border-card bg-primary text-4xl font-bold text-primary-foreground shadow-lg"
        >
          {{ iniciales(ficha()?.nombre) }}
          @if (foto(); as url) {
            <img
              [src]="url"
              alt=""
              class="absolute inset-0 size-full rounded-full object-cover"
              (error)="fotoFallida.set(url)"
            />
          }
          @if (ficha()?.usuarioActivo !== null && ficha()?.usuarioActivo !== undefined) {
            <span
              class="absolute right-1.5 bottom-1.5 size-5 rounded-full border-[3px] border-card"
              [class]="ficha()?.usuarioActivo ? 'bg-emerald-500' : 'bg-zinc-400'"
              [title]="ficha()?.usuarioActivo ? 'Usuario activo' : 'Usuario inactivo'"
            ></span>
          }
        </span>
        <div class="min-w-0 flex-1">
          <h1 class="text-2xl leading-tight font-bold tracking-tight text-balance md:text-3xl">
            {{ ficha()?.nombre ?? '…' }}
          </h1>
          <p class="text-sm text-muted-foreground">
            {{ nombrePropio(ficha()?.cargo) ?? 'Sin cargo registrado'
            }}{{ ficha()?.area ? ' · ' + ficha()?.area : '' }}
          </p>
          <div
            class="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground md:justify-start"
          >
            @if (ficha()?.correo; as correo) {
              <span class="inline-flex items-center gap-1.5"
                ><ng-icon name="lucideMail" size="13" />{{ correo }}</span
              >
            }
            @if (ficha()?.empresa; as empresa) {
              <span class="inline-flex items-center gap-1.5"
                ><ng-icon name="lucideBuilding" size="13" />{{ empresa }}</span
              >
            }
            @if (ficha()?.sede; as sede) {
              <span class="inline-flex items-center gap-1.5"
                ><ng-icon name="lucideMapPin" size="13" />{{ sede }}</span
              >
            }
          </div>
        </div>
        <div class="flex flex-col items-center gap-2 md:items-end">
          <ng-content select="[acciones]" />
        </div>
      </div>
    </section>

    <div class="grid gap-5 md:grid-cols-2">
      <section class="rounded-xl border bg-card shadow-xs">
        <h2 class="border-b px-5 py-3 font-semibold">Trabajo</h2>
        <dl class="divide-y">
          @for (dato of trabajo(); track dato.titulo) {
            <div class="flex items-center gap-3 px-5 py-3 text-sm">
              <span
                class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
                ><ng-icon [name]="dato.icono" size="16"
              /></span>
              <div class="min-w-0 flex-1">
                <dt class="text-xs text-muted-foreground">{{ dato.titulo }}</dt>
                <dd class="font-medium">{{ ficha() ? dato.valor : '…' }}</dd>
                @if (dato.nota) {
                  <dd class="text-xs text-muted-foreground">{{ dato.nota }}</dd>
                }
              </div>
            </div>
          }
        </dl>
      </section>

      <div class="flex flex-col gap-5">
        <section class="rounded-xl border bg-card shadow-xs">
          <h2 class="border-b px-5 py-3 font-semibold">A quién reporta</h2>
          <div class="divide-y">
            <div class="flex items-center gap-3 px-5 py-4 text-sm">
              <span
                class="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold"
                >{{ iniciales(jefe()) }}</span
              >
              <div class="min-w-0 flex-1">
                <p class="text-xs text-muted-foreground">Jefe inmediato</p>
                <p class="font-medium">{{ ficha() ? (jefe() ?? 'Sin jefe registrado') : '…' }}</p>
                @if (ficha()?.jefeCorreo; as correo) {
                  <p class="truncate text-xs text-muted-foreground">{{ correo }}</p>
                }
              </div>
            </div>
            <div class="flex items-center gap-3 px-5 py-4 text-sm">
              <span
                class="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                >{{ iniciales(gerente()) }}</span
              >
              <div class="min-w-0 flex-1">
                <p class="text-xs text-muted-foreground">Gerente</p>
                <p class="font-medium">
                  {{ ficha() ? (gerente() ?? 'Sin gerente registrado') : '…' }}
                </p>
                @if (ficha()?.gerenteCorreo; as correo) {
                  <p class="truncate text-xs text-muted-foreground">{{ correo }}</p>
                }
                @if (gerente()) {
                  @if (ficha()?.gerenteEnNexus) {
                    <p class="text-xs text-muted-foreground">Aprueba sus solicitudes</p>
                  } @else {
                    <p
                      class="mt-0.5 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400"
                    >
                      <ng-icon name="lucideTriangleAlert" size="12" />Aún no tiene usuario en
                      {{ app }}: no podría aprobar solicitudes
                    </p>
                  }
                }
              </div>
            </div>
          </div>
        </section>

        <section class="rounded-xl border bg-card shadow-xs">
          <h2 class="border-b px-5 py-3 font-semibold">Identificación</h2>
          <dl class="divide-y">
            @for (dato of identificacion(); track dato.titulo) {
              <div class="flex items-center gap-3 px-5 py-3 text-sm">
                <span
                  class="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
                  ><ng-icon [name]="dato.icono" size="16"
                /></span>
                <div class="min-w-0 flex-1">
                  <dt class="text-xs text-muted-foreground">{{ dato.titulo }}</dt>
                  <dd class="truncate font-medium">{{ ficha() ? dato.valor : '…' }}</dd>
                </div>
              </div>
            }
          </dl>
        </section>
      </div>
    </div>

    <ng-content />

   
  `,
})
export class FichaPersonaComponente {
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  private readonly fecha = new DatePipe('es-PE');
  protected readonly iniciales = iniciales;
  protected readonly nombrePropio = nombrePropio;

  /** null mientras carga */
  readonly ficha = input<FichaPersona | null>(null);
  /** Debajo, de dónde vienen los datos (en Mi perfil, para que sepa dónde corregirlos) */
  readonly mostrarOrigen = input(false);

  /** La foto de su cuenta de Microsoft; si no tiene (o falla) quedan las iniciales */
  protected readonly fotoFallida = signal<string | null>(null);
  readonly foto = computed(() => {
    const ficha = this.ficha();
    const ruta = ficha?.usuarioId
      ? `/api/usuarios/${ficha.usuarioId}/foto`
      : ficha?.personaId
        ? `/api/personas/${ficha.personaId}/foto`
        : null;
    const url = ruta ? this.apiUrl + ruta : null;
    return url && url !== this.fotoFallida() ? url : null;
  });

  /** El registrado viene de la API (lleva su base); el que viene con Nexus es del frontend */
  readonly logo = computed(() => {
    const url = this.ficha()?.empresaLogo;
    return url?.startsWith('/api/') ? this.apiUrl + url : (url ?? null);
  });
  readonly jefe = computed(() => nombrePropio(this.ficha()?.jefe));
  readonly gerente = computed(() => nombrePropio(this.ficha()?.gerente));

  readonly trabajo = computed<Dato[]>(() => {
    const f = this.ficha();
    const ingreso = f?.fechaIngreso
      ? (this.fecha.transform(f.fechaIngreso + 'T00:00:00', 'd MMM yyyy') ?? '—')
      : '—';
    return [
      { titulo: 'Empresa', valor: f?.empresa ?? '—', icono: 'lucideBuilding' },
      { titulo: 'Sede', valor: f?.sede ?? '—', icono: 'lucideMapPin' },
      { titulo: 'Área', valor: f?.area ?? '—', icono: 'lucideNetwork' },
      { titulo: 'Cargo', valor: nombrePropio(f?.cargo) ?? '—', icono: 'lucideBriefcase' },
      {
        titulo: 'Fecha de ingreso',
        valor: ingreso,
        icono: 'lucideCalendarDays',
        nota: antiguedad(f?.fechaIngreso ?? null) ?? undefined,
      },
    ];
  });

  readonly identificacion = computed<Dato[]>(() => {
    const f = this.ficha();
    return [
      {
        titulo: 'Nombre completo',
        valor: nombrePropio(f?.nombreCompleto) ?? f?.nombre ?? '—',
        icono: 'lucideIdCard',
      },
      {
        titulo: 'Documento',
        valor: f?.numeroDocumento ? `${f.tipoDocumento ?? 'DNI'} ${f.numeroDocumento}` : '—',
        icono: 'lucideIdCard',
      },
    ];
  });

  fechaCorta(valor: string): string {
    return this.fecha.transform(valor, 'dd/MM/yyyy') ?? '';
  }
}
