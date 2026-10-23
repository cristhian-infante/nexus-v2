import { AfterViewInit, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';

/**
 * Lienzo para firmar con mouse, lápiz o dedo (eventos de puntero). Emite la firma como PNG en base64
 * al terminar cada trazo, o null al limpiar.
 */
@Component({
  selector: 'nx-firma-canvas',
  imports: [HlmButtonImports],
  template: `
    <div class="space-y-2">
      <div class="relative">
        <canvas
          #lienzo
          width="600"
          height="200"
          class="w-full cursor-crosshair touch-none rounded-lg border-2 border-dashed border-muted-foreground/30 bg-white"
          (pointerdown)="empezar($event)"
          (pointermove)="trazar($event)"
          (pointerup)="terminar()"
          (pointercancel)="terminar()"
          (pointerleave)="terminar()"
        ></canvas>
        @if (!hayTrazo()) {
          <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p class="text-sm text-neutral-500">Dibuja tu firma aquí</p>
          </div>
        }
      </div>
      <div class="flex justify-end">
        <button hlmBtn type="button" variant="ghost" size="sm" [disabled]="deshabilitado() || !hayTrazo()" (click)="limpiar()">Limpiar</button>
      </div>
    </div>
  `,
})
export class FirmaCanvas implements AfterViewInit {
  readonly deshabilitado = input(false);
  readonly cambio = output<string | null>();

  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  readonly hayTrazo = signal(false);
  private dibujando = false;

  ngAfterViewInit(): void {
    this.pintarFondo();
  }

  empezar(evento: PointerEvent): void {
    const contexto = this.contexto();
    if (this.deshabilitado() || !contexto) {
      return;
    }
    evento.preventDefault();
    this.lienzo().nativeElement.setPointerCapture?.(evento.pointerId);

    const { x, y } = this.coordenadas(evento);
    contexto.beginPath();
    contexto.moveTo(x, y);
    // Un punto suelto también cuenta como trazo
    contexto.lineTo(x + 0.1, y + 0.1);
    contexto.stroke();
    this.dibujando = true;
    this.hayTrazo.set(true);
  }

  trazar(evento: PointerEvent): void {
    const contexto = this.contexto();
    if (!this.dibujando || this.deshabilitado() || !contexto) {
      return;
    }
    evento.preventDefault();

    const { x, y } = this.coordenadas(evento);
    contexto.lineTo(x, y);
    contexto.stroke();
  }

  terminar(): void {
    if (!this.dibujando) {
      return;
    }
    this.dibujando = false;
    this.cambio.emit(this.lienzo().nativeElement.toDataURL('image/png'));
  }

  limpiar(): void {
    this.pintarFondo();
    this.hayTrazo.set(false);
    this.cambio.emit(null);
  }

  /** Fondo blanco (para que la firma se vea en el PDF) y estilo del trazo */
  private pintarFondo(): void {
    const contexto = this.contexto();
    if (!contexto) {
      return;
    }
    const { width, height } = this.lienzo().nativeElement;
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, width, height);
    contexto.strokeStyle = '#000000';
    contexto.lineWidth = 2;
    contexto.lineCap = 'round';
    contexto.lineJoin = 'round';
  }

  private contexto(): CanvasRenderingContext2D | null {
    return this.lienzo().nativeElement.getContext('2d');
  }

  /** Del punto en pantalla al punto en el lienzo (el lienzo se muestra escalado al ancho del diálogo) */
  private coordenadas(evento: PointerEvent): { x: number; y: number } {
    const lienzo = this.lienzo().nativeElement;
    const rectangulo = lienzo.getBoundingClientRect();

    return {
      x: ((evento.clientX - rectangulo.left) * lienzo.width) / rectangulo.width,
      y: ((evento.clientY - rectangulo.top) * lienzo.height) / rectangulo.height,
    };
  }
}
