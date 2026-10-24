import { Component, ElementRef, OnDestroy, effect, model, output, signal, viewChild } from '@angular/core';
import { BrowserQRCodeReader } from '@zxing/library';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';

/**
 * Escáner de la etiqueta QR de un equipo con la cámara (ScannerModal de v1): usa la cámara trasera
 * si la hay y devuelve el texto leído. Necesita https (o localhost) para que el navegador dé la cámara.
 */
@Component({
  selector: 'nx-escaner-qr',
  imports: [HlmButtonImports, HlmDialogImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="overflow-hidden p-0 sm:max-w-lg">
        <div class="relative aspect-square w-full bg-black">
          <video #video class="h-full w-full object-cover" playsinline muted></video>
          <div class="pointer-events-none absolute inset-[20%] rounded-lg border-2 border-emerald-500"></div>
          <p class="absolute top-3 left-3 text-sm font-medium text-white drop-shadow">Escanear código</p>
          @if (cargando()) {
            <p class="absolute inset-x-0 bottom-4 text-center text-sm text-white">Abriendo la cámara...</p>
          }
          @if (error(); as e) {
            <div class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center text-white">
              <p>{{ e }}</p>
              <button hlmBtn variant="outline" (click)="iniciar()">Reintentar</button>
            </div>
          }
        </div>
        <div class="flex justify-end p-3">
          <button hlmBtn variant="outline" (click)="cerrar()">Cerrar</button>
        </div>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class EscanerQr implements OnDestroy {
  readonly abierto = model(false);
  readonly leido = output<string>();

  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private lector?: BrowserQRCodeReader;

  constructor() {
    // El video existe recién cuando el diálogo se abre
    effect(() => {
      if (this.abierto() && this.video()) {
        this.iniciar();
      }
    });
  }

  async iniciar(): Promise<void> {
    this.detener();
    this.error.set(null);
    this.cargando.set(true);
    const video = this.video()?.nativeElement;
    if (!video) {
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.cargando.set(false);
      this.error.set('Este navegador no permite usar la cámara (se necesita https).');
      return;
    }

    this.lector = new BrowserQRCodeReader();
    try {
      await this.lector.decodeFromConstraints({ video: { facingMode: 'environment' } }, video, (resultado) => {
        const texto = resultado?.getText().trim();
        if (texto) {
          this.leido.emit(texto);
          this.cerrar();
        }
      });
      this.cargando.set(false);
    } catch (e) {
      this.cargando.set(false);
      this.error.set(e instanceof Error && e.name === 'NotAllowedError' ? 'No diste permiso para usar la cámara.' : 'No se pudo abrir la cámara.');
    }
  }

  cerrar(): void {
    this.detener();
    this.abierto.set(false);
  }

  ngOnDestroy(): void {
    this.detener();
  }

  private detener(): void {
    this.lector?.reset();
    this.lector = undefined;
  }
}
