import { Component, input } from '@angular/core';
import { INICIAR_SESION } from '../../nucleo/guardias';

/** Empresas del grupo (las del ingreso de v1) */
const EMPRESAS = [
  { nombre: 'Oceano Seafood', logo: '/images/logos/osf.svg' },
  { nombre: 'Pesquera Altair', logo: '/images/logos/pesquera_altair.png' },
  { nombre: 'Colinas del Chipe', logo: '/images/logos/colinas_del_chipe.png' },
  { nombre: 'Oceano Fishing', logo: '/images/logos/oceanofishing.png' },
  { nombre: 'Port Logistics', logo: '/images/logos/plx.png' },
  { nombre: 'Bluefish Perú', logo: '/images/logos/BLUEFISH-logo.png' },
];

/**
 * Portada de ingreso: la marca del grupo y un solo botón, "Ingresar con Microsoft" (en v2 no hay
 * contraseñas propias). Reemplaza el salto directo a Microsoft y la imagen externa del login de v1.
 */
@Component({
  selector: 'nx-ingresar',
  template: `
    <div class="grid min-h-svh lg:grid-cols-[1.1fr_1fr]">
      <!-- Marca: océano dibujado en SVG (sin imágenes externas) -->
      <div class="relative hidden overflow-hidden bg-[oklch(0.22_0.05_255)] text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <svg class="absolute inset-0 h-full w-full" viewBox="0 0 800 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="oklch(0.24 0.06 255)" />
              <stop offset="1" stop-color="oklch(0.34 0.09 235)" />
            </linearGradient>
          </defs>
          <rect width="800" height="900" fill="url(#cielo)" />
          <path d="M0 560 C 160 520 280 610 420 570 S 680 520 800 560 V 900 H 0 Z" fill="oklch(0.42 0.1 225)" opacity="0.55" />
          <path d="M0 640 C 140 600 300 690 460 650 S 700 610 800 640 V 900 H 0 Z" fill="oklch(0.55 0.11 210)" opacity="0.45" />
          <path d="M0 730 C 180 690 320 770 500 735 S 720 700 800 725 V 900 H 0 Z" fill="oklch(0.7 0.12 200)" opacity="0.35" />
          <circle cx="640" cy="170" r="110" fill="oklch(0.75 0.12 205)" opacity="0.12" />
        </svg>
        <img src="/images/logos/oceanocorp.png" alt="Oceano Corp" class="relative h-11 w-auto self-start object-contain brightness-0 invert" />
        <div class="relative max-w-md">
          <p class="mb-3 text-sm font-medium tracking-[0.2em] text-[oklch(0.8_0.1_205)] uppercase">Tecnología de la información</p>
          <h1 class="text-5xl leading-tight font-bold">Nexus</h1>
          <p class="mt-4 text-lg text-white/75">Equipos, actas, mesa de ayuda y solicitudes de TI del grupo Oceano, en un solo lugar.</p>
        </div>
        <div class="relative flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-white/10 pt-6">
          @for (empresa of empresas; track empresa.nombre) {
            <img [src]="empresa.logo" [alt]="empresa.nombre" class="h-6 w-auto object-contain opacity-60 brightness-0 invert transition-opacity hover:opacity-100" />
          }
        </div>
      </div>

      <!-- Ingreso -->
      <div class="flex flex-col items-center justify-center bg-background px-6 py-12">
        <div class="w-full max-w-sm">
          <img src="/images/logos/oceanocorp.png" alt="Oceano Corp" class="mb-10 h-10 w-auto object-contain lg:hidden dark:brightness-0 dark:invert" />
          <h2 class="text-2xl font-bold tracking-tight">Bienvenido</h2>
          <p class="mt-1 text-muted-foreground">Ingresa con tu cuenta corporativa de Microsoft.</p>

          @if (motivo()) {
            <p class="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{{ motivo() }}</p>
          }

          <a
            [href]="iniciar"
            class="mt-8 flex h-12 w-full items-center justify-center gap-3 rounded-lg border bg-card px-4 font-medium shadow-sm transition hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <svg viewBox="0 0 21 21" class="size-5" aria-hidden="true">
              <rect x="1" y="1" width="9" height="9" fill="#f25022" />
              <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
              <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
              <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
            </svg>
            Ingresar con Microsoft
          </a>

          <p class="mt-6 text-xs leading-relaxed text-muted-foreground">
            Solo pueden ingresar las cuentas registradas en Nexus. Si no tienes acceso, pídelo a TI.
          </p>
        </div>
      </div>
    </div>
  `,
})
export class Ingresar {
  /** Por qué falló el ingreso (?motivo=), si volvió de Microsoft con error */
  readonly motivo = input<string>();

  protected readonly empresas = EMPRESAS;
  protected readonly iniciar = INICIAR_SESION;
}
