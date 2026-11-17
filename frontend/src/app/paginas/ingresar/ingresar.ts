import { Component, OnInit, inject, input, signal } from '@angular/core';
import { ApiService } from '../../nucleo/api.service';
import { CONFIGURACION } from '../../nucleo/configuracion';
import { INICIAR_SESION } from '../../nucleo/guardias';
import { esloganApp, nombreApp } from '../../nucleo/marca';

/** La foto del muelle a 32 px y difuminada (unos 140 bytes): se ve al instante, aun con conexiones lentas */
const PREVIA_MUELLE = 'data:image/webp;base64,UklGRoIAAABXRUJQVlA4IHYAAACwBACdASogABIAPtlepE2oJaOiN/qoAQAbCWYAnTMl/gAyvLD6SKhmjTGdUO/gAP7rraz8/Q7vE011dVEiPMEeqWV9CkVJAO30sNGxRXAoYCTFCtDfwyMfJMYsVRL0f9g+4pvBF5QmHDU3MrE83EzJy1QeqXgA';

/** Una empresa del grupo con su logo (las que TI marcó en Inventario › Empresas; solo las que tienen logo) */
interface EmpresaDelInicio {
  nombre: string;
  logo: string;
}

/**
 * Portada de ingreso: la foto del muelle a pantalla completa, la marca del grupo y un solo botón,
 * "Ingresar con Microsoft" (en v2 no hay contraseñas propias).
 */
@Component({
  selector: 'nx-ingresar',
  template: `
    <div class="relative isolate flex min-h-svh overflow-hidden bg-[oklch(0.2_0.05_250)] text-white">
      <!-- Fondo: el muelle visto desde arriba, oscurecido hacia la izquierda para que se lea el texto -->
      <!-- Mientras llega la foto se ve una versión diminuta y difuminada incrustada en la página -->
      <div class="absolute inset-0 -z-30 scale-110 bg-cover bg-center blur-2xl" [style.background-image]="'url(' + previa + ')'"></div>
      <picture>
        <source
          type="image/webp"
          srcset="/images/fondos/muelle-960.webp 960w, /images/fondos/muelle-1366.webp 1366w, /images/fondos/muelle-1824.webp 1824w"
          sizes="100vw"
        />
        <img
          src="/images/fondos/muelle.jpg"
          alt=""
          class="absolute inset-0 -z-20 h-full w-full object-cover object-[60%_50%] transition-opacity duration-700"
          [class.opacity-0]="!fotoLista()"
          fetchpriority="high"
          decoding="async"
          (load)="fotoLista.set(true)"
        />
      </picture>
      <div
        class="absolute inset-0 -z-10 bg-[linear-gradient(100deg,oklch(0.17_0.05_250/0.96)_0%,oklch(0.19_0.05_250/0.88)_42%,oklch(0.22_0.05_240/0.4)_72%,oklch(0.22_0.05_240/0.55)_100%)]"
      ></div>
      <div class="absolute inset-x-0 bottom-0 -z-10 h-1/3 bg-gradient-to-t from-[oklch(0.16_0.05_250/0.85)] to-transparent"></div>

      <div class="mx-auto grid w-full max-w-7xl gap-10 px-6 py-8 sm:px-10 lg:grid-cols-[1.15fr_minmax(0,26rem)] lg:items-center lg:px-14 lg:py-12">
        <!-- Marca -->
        <div class="flex flex-col justify-between gap-12 lg:min-h-[calc(100svh-6rem)]">
          <img src="/images/logos/oceanocorp.png" alt="Oceano Corp" class="h-10 w-auto self-start object-contain brightness-0 invert lg:h-12" />

          <div class="hidden max-w-xl lg:block">
            <p
              class="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold tracking-[0.18em] text-[oklch(0.85_0.1_200)] uppercase backdrop-blur"
            >
              <span class="size-1.5 rounded-full bg-[oklch(0.8_0.13_190)]"></span>
              Tecnología de la información
            </p>
            <h1>
              <img src="/images/marca/logo-horizontal-blanco.png" [alt]="app" class="h-16 w-auto" height="64" />
            </h1>
            <p class="mt-5 text-lg leading-relaxed text-white/80">{{ eslogan }}</p>
          </div>

          <!-- Las empresas marcadas en Inventario › Empresas; si ninguna tiene logo, no se muestra el bloque -->
          @if (empresas().length > 0) {
            <div class="hidden lg:block">
              <p class="mb-4 text-xs font-medium tracking-wider text-white/50 uppercase">Empresas del grupo</p>
              <div class="flex flex-wrap items-center gap-x-9 gap-y-4">
                @for (empresa of empresas(); track empresa.nombre) {
                  <img
                    [src]="direccion(empresa.logo)"
                    [alt]="empresa.nombre"
                    [title]="empresa.nombre"
                    class="h-7 w-auto object-contain opacity-70 brightness-0 invert transition-opacity hover:opacity-100"
                    (error)="quitar(empresa)"
                  />
                }
              </div>
            </div>
          }
        </div>

        <!-- Ingreso -->
        <div class="flex items-center justify-center lg:justify-end">
          <div class="w-full max-w-md rounded-3xl border border-white/15 bg-white/10 p-8 shadow-2xl ring-1 ring-black/5 backdrop-blur-xl sm:p-10">
            <div class="mb-8 lg:hidden">
              <p class="text-xs font-semibold tracking-[0.18em] text-[oklch(0.85_0.1_200)] uppercase">Tecnología de la información</p>
              <p class="mt-1 text-3xl font-bold tracking-tight">{{ app }}</p>
            </div>

            <h2 class="text-2xl font-bold tracking-tight">Bienvenido</h2>
            <p class="mt-1.5 text-sm text-white/75">Ingresa con tu cuenta corporativa de Microsoft.</p>

            @if (motivo()) {
              <p class="mt-6 rounded-xl border border-amber-300/40 bg-amber-400/15 px-3.5 py-2.5 text-sm text-amber-50">{{ motivo() }}</p>
            }

            <a
              [href]="iniciar"
              class="mt-8 flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 font-semibold text-[oklch(0.25_0.04_250)] shadow-lg transition hover:bg-white/90 focus-visible:ring-4 focus-visible:ring-white/40 focus-visible:outline-none active:scale-[0.99]"
            >
              <svg viewBox="0 0 21 21" class="size-5" aria-hidden="true">
                <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
              </svg>
              <span class="whitespace-nowrap">Ingresar con Microsoft</span>
            </a>

            <div class="mt-8 flex items-start gap-2.5 border-t border-white/10 pt-6 text-xs leading-relaxed text-white/65">
              <svg
                class="mt-0.5 size-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path
                  d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
                />
              </svg>
              <span>Ingresa con tu correo corporativo de la organización. La primera vez se crea tu usuario con tus datos de Microsoft.</span>
            </div>
          </div>
        </div>
      </div>

      <p class="absolute right-6 bottom-4 hidden text-xs text-white/45 lg:block">© {{ anio }} Oceano Corp · TI</p>
    </div>
  `,
})
export class Ingresar implements OnInit {
  private readonly http = inject(ApiService);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;
  /** El nombre del sistema (APP_NOMBRE) */
  protected readonly app = nombreApp();
  protected readonly eslogan = esloganApp();
  /** Por qué falló el ingreso o se cerró la sesión (?motivo=) */
  readonly motivo = input<string>();

  protected readonly empresas = signal<EmpresaDelInicio[]>([]);
  protected readonly iniciar = INICIAR_SESION;
  protected readonly anio = new Date().getFullYear();
  protected readonly previa = PREVIA_MUELLE;
  /** La foto aparece con un fundido cuando termina de llegar */
  protected readonly fotoLista = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.empresas.set(await this.http.get<EmpresaDelInicio[]>('/api/publico/empresas'));
    } catch {
      // Sin la lista se ingresa igual: el bloque de logos no aparece
      this.empresas.set([]);
    }
  }

  /** El logo registrado viene de la API (lleva su base); el que viene con el sistema es un archivo del frontend */
  direccion(logo: string): string {
    return logo.startsWith('/api/') ? `${this.apiUrl}${logo}` : logo;
  }

  /** Un logo que no carga no deja un hueco: se quita de la fila */
  quitar(empresa: EmpresaDelInicio): void {
    this.empresas.update((lista) => lista.filter((e) => e !== empresa));
  }
}
