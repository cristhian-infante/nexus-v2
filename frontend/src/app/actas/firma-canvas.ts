import { AfterViewInit, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';

/** Largo mínimo del trazo y ancho mínimo, en píxeles del lienzo (600×200) */
const MINIMO_RECORRIDO = 80;
const MINIMO_ANCHO = 50;

/**
 * Lienzo para firmar con mouse, lápiz o dedo (eventos de puntero). Emite la firma como PNG en base64
 * al terminar cada trazo (solo si ya parece una firma: un toque o un punto emiten null), o null al limpiar.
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
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs text-amber-700 dark:text-amber-400" aria-live="polite">
          @if (hayTrazo() && !suficiente()) {
            Sigue: tu firma está muy corta. Dibújala completa.
          }
        </p>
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
  /** Si ya hay trazo suficiente para ser una firma (un toque o un punto no lo es) */
  readonly suficiente = signal(false);
  private dibujando = false;
  /** Largo del trazo y su ancho, en píxeles del lienzo */
  private recorrido = 0;
  private izquierda = Infinity;
  private derecha = -Infinity;
  private ultimo: { x: number; y: number } | null = null;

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
    // El punto se dibuja, pero no alcanza como firma (ver suficiente)
    contexto.lineTo(x + 0.1, y + 0.1);
    contexto.stroke();
    this.medir(x, y);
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
    this.medir(x, y);
  }

  terminar(): void {
    if (!this.dibujando) {
      return;
    }
    this.dibujando = false;
    this.ultimo = null;
    // Mismo criterio que el servidor: con un toque o un garabato mínimo no se habilita firmar
    const suficiente = this.recorrido >= MINIMO_RECORRIDO && this.derecha - this.izquierda >= MINIMO_ANCHO;
    this.suficiente.set(suficiente);
    this.cambio.emit(suficiente ? this.lienzo().nativeElement.toDataURL('image/png') : null);
  }

  private medir(x: number, y: number): void {
    if (this.ultimo) {
      this.recorrido += Math.hypot(x - this.ultimo.x, y - this.ultimo.y);
    }
    this.ultimo = { x, y };
    this.izquierda = Math.min(this.izquierda, x);
    this.derecha = Math.max(this.derecha, x);
  }

  limpiar(): void {
    this.pintarFondo();
    this.hayTrazo.set(false);
    this.suficiente.set(false);
    this.recorrido = 0;
    this.izquierda = Infinity;
    this.derecha = -Infinity;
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
