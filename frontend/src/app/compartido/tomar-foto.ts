import { Component, ElementRef, OnDestroy, input, output, signal, viewChild } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCamera, lucideSwitchCamera } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';

/** Celulares y tablets (pantalla táctil): ahí la cámara nativa del sistema es mejor que la del navegador */
export function esTactil(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

/** Nombre de la foto tomada: foto-20261104-153012.jpg */
export function nombreDeFoto(fecha = new Date()): string {
  const dos = (n: number) => String(n).padStart(2, '0');

  return `foto-${fecha.getFullYear()}${dos(fecha.getMonth() + 1)}${dos(fecha.getDate())}-${dos(fecha.getHours())}${dos(fecha.getMinutes())}${dos(fecha.getSeconds())}.jpg`;
}

/**
 * Qué cámara se pide. La trasera va "exacta": si se pide solo como preferencia, varios celulares abren la frontal.
 * Una computadora no tiene trasera: ahí se reintenta sin exigirla (la cámara web).
 */
export function restriccionesDeCamara(frontal: boolean, exacta: boolean): MediaTrackConstraints {
  const tamano = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  if (frontal) {
    return { ...tamano, facingMode: 'user' };
  }

  return { ...tamano, facingMode: exacta ? { exact: 'environment' } : 'environment' };
}

/**
 * Botón "Tomar foto": abre una ventana con la cámara para encuadrar y capturar; en el celular, la trasera (la cámara
 * del sistema con capture="environment" es solo una sugerencia y varios Android abren la frontal). Desde la ventana se
 * puede cambiar de cámara o usar la del sistema. Entrega la foto como archivo JPG, igual que si se hubiera elegido.
 */
@Component({
  selector: 'nx-tomar-foto',
  imports: [NgIcon, HlmButtonImports, HlmDialogImports],
  providers: [provideIcons({ lucideCamera, lucideSwitchCamera })],
  host: { class: 'contents' },
  template: `
    <button
      hlmBtn
      type="button"
      variant="outline"
      size="sm"
      [disabled]="deshabilitado()"
      (click)="tomar()"
    >
      <ng-icon name="lucideCamera" />{{ texto() }}
    </button>
    <!-- Celular: la cámara del sistema -->
    <input
      #camaraNativa
      type="file"
      accept="image/*"
      capture="environment"
      class="hidden"
      (change)="desdeCamaraNativa(camaraNativa)"
    />

    <!-- Computadora: la cámara web en una ventana -->
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="flex flex-col gap-4 sm:w-[min(44rem,calc(100vw-4rem))] sm:max-w-2xl"
      >
        <h3 class="font-semibold">Tomar foto</h3>
        <div class="relative aspect-video overflow-hidden rounded-lg bg-black">
          <video #video autoplay playsinline muted class="h-full w-full object-contain"></video>
          @if (cargando()) {
            <p class="absolute inset-0 grid place-items-center text-sm text-white/80">
              Abriendo la cámara…
            </p>
          }
          @if (error(); as mensaje) {
            <div
              class="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white"
            >
              <div>
                <p>{{ mensaje }}</p>
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="sm"
                  class="mt-3 bg-transparent text-white"
                  (click)="elegirArchivo()"
                >
                  Elegir un archivo
                </button>
              </div>
            </div>
          }
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap gap-1">
            @if (camaras() > 1) {
              <button hlmBtn type="button" variant="ghost" size="sm" (click)="cambiarCamara()">
                <ng-icon name="lucideSwitchCamera" />Cambiar cámara
              </button>
            }
            @if (tactil) {
              <!-- En el celular, la cámara del sistema (mejor calidad, pero puede abrir la frontal) -->
              <button hlmBtn type="button" variant="ghost" size="sm" (click)="elegirArchivo()">
                Cámara del sistema
              </button>
            }
          </div>
          <div class="flex gap-2">
            <button hlmBtn type="button" variant="outline" (click)="cerrar()">Cancelar</button>
            <button hlmBtn type="button" [disabled]="cargando() || !!error()" (click)="capturar()">
              <ng-icon name="lucideCamera" />Capturar
            </button>
          </div>
        </div>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class TomarFoto implements OnDestroy {
  readonly texto = input('Tomar foto');
  readonly deshabilitado = input(false);
  /** La foto tomada (JPG) */
  readonly foto = output<File>();

  private readonly camaraNativa = viewChild.required<ElementRef<HTMLInputElement>>('camaraNativa');
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  readonly abierto = signal(false);
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly camaras = signal(0);
  /** Celular o tablet: se ofrece también la cámara del sistema */
  protected readonly tactil = esTactil();
  private flujo: MediaStream | null = null;
  private frontal = false;

  tomar(): void {
    // Sin acceso a la cámara desde el navegador, la del sistema
    if (!navigator.mediaDevices?.getUserMedia) {
      this.camaraNativa().nativeElement.click();
      return;
    }
    this.abierto.set(true);
    void this.encender();
  }

  desdeCamaraNativa(entrada: HTMLInputElement): void {
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (archivo) {
      this.foto.emit(archivo);
    }
  }

  elegirArchivo(): void {
    this.cerrar();
    this.camaraNativa().nativeElement.click();
  }

  async cambiarCamara(): Promise<void> {
    this.frontal = !this.frontal;
    await this.encender();
  }

  /** El cuadro actual del video, como JPG del tamaño real de la cámara */
  capturar(): void {
    const video = this.video()?.nativeElement;
    if (!video || !video.videoWidth) {
      return;
    }
    const lienzo = document.createElement('canvas');
    lienzo.width = video.videoWidth;
    lienzo.height = video.videoHeight;
    lienzo.getContext('2d')?.drawImage(video, 0, 0);
    lienzo.toBlob(
      (blob) => {
        if (blob) {
          this.foto.emit(new File([blob], nombreDeFoto(), { type: 'image/jpeg' }));
          this.cerrar();
        }
      },
      'image/jpeg',
      0.9,
    );
  }

  cerrar(): void {
    this.apagar();
    this.abierto.set(false);
  }

  ngOnDestroy(): void {
    this.apagar();
  }

  private async encender(): Promise<void> {
    this.apagar();
    this.cargando.set(true);
    this.error.set(null);
    try {
      try {
        this.flujo = await navigator.mediaDevices.getUserMedia({
          video: restriccionesDeCamara(this.frontal, true),
          audio: false,
        });
      } catch (sinTrasera) {
        // Una computadora no tiene cámara trasera: la que haya
        const nombre = (sinTrasera as DOMException)?.name;
        if (nombre !== 'OverconstrainedError' && nombre !== 'NotFoundError') {
          throw sinTrasera;
        }
        this.flujo = await navigator.mediaDevices.getUserMedia({
          video: restriccionesDeCamara(this.frontal, false),
          audio: false,
        });
      }
      const dispositivos = await navigator.mediaDevices.enumerateDevices();
      this.camaras.set(dispositivos.filter((d) => d.kind === 'videoinput').length);
      // El video aparece cuando la ventana termina de abrirse
      setTimeout(() => {
        const video = this.video()?.nativeElement;
        if (video && this.flujo) {
          video.srcObject = this.flujo;
        }
      });
    } catch (error) {
      const nombre = (error as DOMException)?.name;
      this.error.set(
        nombre === 'NotAllowedError'
          ? 'No se dio permiso para usar la cámara. Actívalo en el navegador (el ícono de la cámara en la barra de direcciones) o elige un archivo.'
          : 'No se encontró una cámara en este equipo.',
      );
    } finally {
      this.cargando.set(false);
    }
  }

  private apagar(): void {
    this.flujo?.getTracks().forEach((pista) => pista.stop());
    this.flujo = null;
  }
}
