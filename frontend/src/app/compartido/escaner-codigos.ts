import {
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { BarcodeFormat, BrowserMultiFormatReader, DecodeHintType } from '@zxing/library';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';

/** Los códigos que traen las cajas y etiquetas de los equipos: series (Code 128/39), IMEI, EAN/UPC y QR */
const FORMATOS_ZXING = [
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
];
const FORMATOS_NATIVOS = [
  'code_128',
  'code_39',
  'code_93',
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'itf',
  'codabar',
  'qr_code',
  'data_matrix',
];

/** El mismo código leído otra vez dentro de este tiempo es la misma caja frente a la cámara: no se repite */
const MS_ENTRE_IGUALES = 4000;
/** Sin leer nada en este tiempo, el recuadro se pone rojo con un consejo */
const MS_SIN_LECTURA = 2500;
/** Cada cuánto se busca un código en la imagen (lector nativo) */
const MS_ENTRE_BUSQUEDAS = 120;

/** El lector nativo de Chrome/Edge/Android (BarcodeDetector): no está en los tipos de TypeScript */
interface CodigoDetectado {
  rawValue: string;
  format: string;
}
interface LectorNativo {
  detect(fuente: HTMLVideoElement): Promise<CodigoDetectado[]>;
}
type ConstructorLectorNativo = (new (opciones: { formats: string[] }) => LectorNativo) & {
  getSupportedFormats(): Promise<string[]>;
};

type Estado = 'abriendo' | 'buscando' | 'leido' | 'rechazado' | 'sin_lectura';

/** Si lo leído no sirve para el dato que toca (no es una MAC, ya está en otro equipo…), el porqué; null si sirve */
export type ValidarLectura = (texto: string) => string | null;

/** La cámara elegida la última vez, en este navegador */
const CLAVE_CAMARA = 'nx-escaner-camara';

function leerCamaraGuardada(): string | null {
  try {
    return localStorage.getItem(CLAVE_CAMARA) || null;
  } catch {
    return null;
  }
}

/**
 * Escanea códigos de barras y QR con la cámara, solo y sin parar: para leer las series de muchos equipos seguidos.
 * Usa el lector nativo del navegador (Chrome, Edge, Android), que lee varios códigos a la vez y las etiquetas densas;
 * si no lo hay, zxing. El recuadro dice siempre qué pasa: blanco buscando, verde al leer (con pitido y vibración) y
 * rojo si no encuentra nada, con un consejo. Necesita https (o localhost) para que el navegador dé la cámara.
 */
@Component({
  selector: 'nx-escaner-codigos',
  imports: [HlmButtonImports, HlmDialogImports],
  template: `
    <hlm-dialog [state]="abierto() ? 'open' : 'closed'" (closed)="cerrar()">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="overflow-hidden p-0 sm:max-w-2xl">
        <div class="relative aspect-[4/3] w-full bg-black">
          <video #video class="h-full w-full object-cover" playsinline muted autoplay></video>
          <!-- El recuadro: blanco buscando, verde al leer, rojo si no encuentra nada -->
          <div
            class="pointer-events-none absolute inset-x-[6%] top-[22%] bottom-[22%] rounded-xl border-4 transition-colors duration-150"
            [class]="claseRecuadro()"
          ></div>
          @if (instruccion(); as paso) {
            <!-- Lo que toca escanear ahora, en grande: no hay que adivinar el orden -->
            <div class="absolute inset-x-3 top-3 rounded-xl bg-black/70 px-3 py-2 text-white" aria-live="polite">
              @if (paso.antes) {
                <p class="text-xs font-medium tracking-wide text-white/70 uppercase">{{ paso.antes }}</p>
              }
              <p class="text-lg leading-tight font-semibold">{{ paso.texto }}</p>
            </div>
          } @else {
            <p
              class="absolute top-3 left-3 rounded bg-black/50 px-2 py-0.5 text-sm font-medium text-white"
            >
              {{ titulo() }}
            </p>
          }
          <div class="absolute right-3 flex items-center gap-2" [class]="instruccion() ? 'top-24' : 'top-3'">
            <!-- Con varias cámaras (la de la laptop, DroidCam, una USB…) se elige cuál; queda recordada -->
            @if (camaras().length > 1) {
              <select
                class="max-w-52 rounded-full border-0 bg-black/60 px-3 py-1 text-xs font-medium text-white"
                aria-label="Cámara"
                [value]="camaraId() ?? ''"
                (change)="elegirCamara($any($event.target).value)"
              >
                @for (c of camaras(); track c.id) {
                  <option class="text-black" [value]="c.id" [selected]="c.id === camaraId()">
                    {{ c.nombre }}
                  </option>
                }
              </select>
            }
            @if (linterna() !== null) {
              <button
                type="button"
                class="rounded-full bg-black/50 px-3 py-1 text-xs font-medium text-white hover:bg-black/70"
                (click)="alternarLinterna()"
              >
                {{ linterna() ? 'Apagar luz' : 'Encender luz' }}
              </button>
            }
          </div>
          <!-- Qué está pasando, en grande -->
          <div class="absolute inset-x-0 bottom-0 p-3">
            @switch (estado()) {
              @case ('abriendo') {
                <p class="rounded-lg bg-black/60 px-3 py-2 text-center text-sm text-white">
                  Abriendo la cámara...
                </p>
              }
              @case ('buscando') {
                <p class="rounded-lg bg-black/60 px-3 py-2 text-center text-sm text-white">
                  Buscando códigos… acerca la etiqueta
                </p>
              }
              @case ('leido') {
                <p
                  class="rounded-lg bg-emerald-600/90 px-3 py-2 text-center text-sm font-semibold text-white"
                >
                  ✓ Leído: <span class="font-mono">{{ ultimo() }}</span>
                </p>
              }
              @case ('rechazado') {
                <p
                  class="rounded-lg bg-red-600/90 px-3 py-2 text-center text-sm font-semibold text-white"
                >
                  ✕ {{ rechazo() }}
                </p>
              }
              @case ('sin_lectura') {
                <p
                  class="rounded-lg bg-red-600/90 px-3 py-2 text-center text-sm font-medium text-white"
                >
                  No se lee ningún código: acércalo hasta que se vea nítido, con buena luz y sin
                  reflejos
                </p>
              }
            }
          </div>
          @if (error(); as e) {
            <div
              class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 p-6 text-center text-white"
            >
              <p>{{ e }}</p>
              <button hlmBtn variant="outline" (click)="iniciar()">Reintentar</button>
            </div>
          }
        </div>
        <div class="flex items-center gap-3 p-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium">
              {{ leidos().length === 1 ? '1 código leído' : leidos().length + ' códigos leídos' }}
            </p>
            @if (leidos().length) {
              <p class="truncate font-mono text-xs text-muted-foreground">
                {{ leidos().slice(-4).reverse().join(' · ') }}
              </p>
            } @else {
              <p class="text-xs text-muted-foreground">
                Se leen solos y pasan a la tabla; cierra cuando termines.
              </p>
            }
          </div>
          @if (puedeDeshacer()) {
            <button hlmBtn variant="ghost" size="sm" (click)="deshacer.emit()" title="Borra lo último que se leyó">Deshacer</button>
          }
          @if (puedeSaltar()) {
            <button hlmBtn variant="ghost" size="sm" (click)="saltar.emit()" title="Este equipo no tiene este dato: pasa al siguiente">Saltar</button>
          }
          <button hlmBtn variant="outline" (click)="cerrar()">Terminar</button>
        </div>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class EscanerCodigos implements OnDestroy {
  readonly abierto = model(false);
  readonly titulo = input('Escanear códigos');
  /** Lo que toca leer ahora ("Equipo 3" · "Escanea la MAC WiFi"): reemplaza al título */
  readonly instruccion = input<{ antes?: string; texto: string } | null>(null);
  /** Revisa cada lectura antes de pasarla: si no sirve, se avisa en rojo y no se emite */
  readonly validar = input<ValidarLectura | null>(null);
  readonly puedeDeshacer = input(false);
  readonly puedeSaltar = input(false);
  readonly leido = output<string>();
  readonly deshacer = output<void>();
  readonly saltar = output<void>();
  /** Por qué no se tomó la última lectura */
  readonly rechazo = signal<string | null>(null);

  readonly error = signal<string | null>(null);
  readonly estado = signal<Estado>('abriendo');
  readonly ultimo = signal<string | null>(null);
  readonly leidos = signal<string[]>([]);
  /** null = la cámara no tiene linterna; si la tiene, si está prendida */
  readonly linterna = signal<boolean | null>(null);
  /** Las cámaras del equipo y la elegida (recordada en este navegador) */
  readonly camaras = signal<{ id: string; nombre: string }[]>([]);
  readonly camaraId = signal<string | null>(leerCamaraGuardada());

  elegirCamara(id: string): void {
    this.camaraId.set(id || null);
    try {
      localStorage.setItem(CLAVE_CAMARA, id);
    } catch {
      // Sin almacenamiento: se elige cada vez
    }
    void this.iniciar();
  }

  /** Los nombres de las cámaras solo se conocen después de dar el permiso */
  private async listarCamaras(): Promise<void> {
    try {
      const dispositivos = await navigator.mediaDevices.enumerateDevices();
      this.camaras.set(
        dispositivos
          .filter((d) => d.kind === 'videoinput')
          .map((d, i) => ({ id: d.deviceId, nombre: d.label || `Cámara ${i + 1}` })),
      );
      // La que se está usando queda marcada aunque no se haya elegido a mano
      const enUso = this.flujo?.getVideoTracks()[0]?.getSettings().deviceId;
      if (enUso) {
        this.camaraId.set(enUso);
      }
    } catch {
      this.camaras.set([]);
    }
  }

  readonly claseRecuadro = computed(() => {
    switch (this.estado()) {
      case 'leido':
        return 'border-emerald-400 bg-emerald-400/15';
      case 'rechazado':
      case 'sin_lectura':
        return 'border-red-500 bg-red-500/10';
      default:
        return 'border-white/80';
    }
  });

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private flujo?: MediaStream;
  private lectorZxing?: BrowserMultiFormatReader;
  private temporizador?: ReturnType<typeof setTimeout>;
  private ultimaLecturaEn = 0;
  private vistos = new Map<string, number>();
  private audio?: AudioContext;
  private activo = false;

  constructor() {
    // El video existe recién cuando el diálogo se abre
    effect(() => {
      if (this.abierto() && this.video()) {
        this.leidos.set([]);
        this.ultimo.set(null);
        this.vistos.clear();
        this.iniciar();
      }
    });
  }

  async iniciar(): Promise<void> {
    this.detener();
    this.error.set(null);
    this.estado.set('abriendo');
    const video = this.video()?.nativeElement;
    if (!video) {
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.error.set('Este navegador no permite usar la cámara (se necesita https).');
      return;
    }

    try {
      // Alta resolución: las etiquetas de las cajas traen códigos finos y juntos
      const elegida = this.camaraId();
      const tamano = { width: { ideal: 1920 }, height: { ideal: 1080 } };
      try {
        this.flujo = await navigator.mediaDevices.getUserMedia({
          video: elegida
            ? { deviceId: { exact: elegida }, ...tamano }
            : { facingMode: { ideal: 'environment' }, ...tamano },
          audio: false,
        });
      } catch (e) {
        // La cámara recordada ya no está (se desconectó DroidCam, otra PC): con la que haya
        if (
          !elegida ||
          !(e instanceof Error) ||
          !['OverconstrainedError', 'NotFoundError', 'NotReadableError'].includes(e.name)
        ) {
          throw e;
        }
        this.camaraId.set(null);
        this.flujo = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, ...tamano },
          audio: false,
        });
      }
      void this.listarCamaras();
    } catch (e) {
      void this.listarCamaras();
      const nombre = e instanceof Error ? e.name : '';
      this.error.set(
        nombre === 'NotAllowedError'
          ? 'El navegador no dio permiso para la cámara. Pulsa el candado de la barra de direcciones › Cámara › Permitir, y Reintentar.'
          : nombre === 'NotFoundError'
            ? 'No se encontró ninguna cámara.'
            : 'No se pudo abrir la cámara (¿la está usando otra aplicación?).',
      );
      return;
    }

    const pista = this.flujo.getVideoTracks()[0];
    this.prepararCamara(pista);
    video.srcObject = this.flujo;
    await video.play().catch(() => undefined);
    this.activo = true;
    this.ultimaLecturaEn = Date.now();
    this.estado.set('buscando');

    const Nativo = (window as unknown as { BarcodeDetector?: ConstructorLectorNativo })
      .BarcodeDetector;
    const soportados = Nativo ? await Nativo.getSupportedFormats().catch(() => [] as string[]) : [];
    const formatos = FORMATOS_NATIVOS.filter((f) => soportados.includes(f));
    if (Nativo && formatos.length) {
      this.buscarConNativo(new Nativo({ formats: formatos }), video);
    } else {
      this.buscarConZxing(video);
    }
  }

  /** Enfoque continuo y linterna, si la cámara los tiene */
  private prepararCamara(pista: MediaStreamTrack | undefined): void {
    if (!pista) {
      return;
    }
    const capacidades = (pista.getCapabilities?.() ?? {}) as MediaTrackCapabilities & {
      focusMode?: string[];
      torch?: boolean;
    };
    if (capacidades.focusMode?.includes('continuous')) {
      void pista
        .applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
        .catch(() => undefined);
    }
    this.linterna.set(capacidades.torch ? false : null);
  }

  async alternarLinterna(): Promise<void> {
    const pista = this.flujo?.getVideoTracks()[0];
    const prender = !this.linterna();
    try {
      await pista?.applyConstraints({ advanced: [{ torch: prender } as MediaTrackConstraintSet] });
      this.linterna.set(prender);
    } catch {
      this.linterna.set(null);
    }
  }

  /** El lector del navegador: varios códigos por cuadro, cada MS_ENTRE_BUSQUEDAS */
  private buscarConNativo(lector: LectorNativo, video: HTMLVideoElement): void {
    const buscar = async (): Promise<void> => {
      if (!this.activo) {
        return;
      }
      try {
        if (video.readyState >= 2) {
          for (const codigo of await lector.detect(video)) {
            this.alLeer(codigo.rawValue);
          }
        }
      } catch {
        // Un cuadro que no se pudo analizar: se sigue con el próximo
      }
      this.revisarSinLectura();
      this.temporizador = setTimeout(buscar, MS_ENTRE_BUSQUEDAS);
    };
    void buscar();
  }

  /** Respaldo para navegadores sin lector nativo */
  private buscarConZxing(video: HTMLVideoElement): void {
    const pistas = new Map<DecodeHintType, unknown>([
      [DecodeHintType.POSSIBLE_FORMATS, FORMATOS_ZXING],
      [DecodeHintType.TRY_HARDER, true],
    ]);
    this.lectorZxing = new BrowserMultiFormatReader(pistas, 100);
    void this.lectorZxing
      .decodeFromStream(this.flujo!, video, (resultado) => {
        const texto = resultado?.getText();
        if (texto) {
          this.alLeer(texto);
        }
        this.revisarSinLectura();
      })
      .catch(() => this.error.set('No se pudo leer de la cámara.'));
  }

  private revisarSinLectura(): void {
    if (!this.activo) {
      return;
    }
    const pasado = Date.now() - this.ultimaLecturaEn;
    if (this.estado() === 'rechazado' && pasado > 2500) {
      this.estado.set('buscando');
    } else if (this.estado() === 'leido' && pasado > 1200) {
      this.estado.set('buscando');
    } else if (this.estado() === 'buscando' && pasado > MS_SIN_LECTURA) {
      this.estado.set('sin_lectura');
    }
  }

  private alLeer(crudo: string): void {
    const texto = crudo.trim();
    if (!texto) {
      return;
    }
    const ahora = Date.now();
    const visto = this.vistos.get(texto);
    this.vistos.set(texto, ahora);
    // El mismo código sigue frente a la cámara: no se vuelve a pasar a la tabla (ni se repite el aviso)
    if (visto !== undefined && ahora - visto < MS_ENTRE_IGUALES) {
      if (this.estado() !== 'rechazado') {
        this.ultimaLecturaEn = ahora;
        this.estado.set('leido');
      }
      return;
    }
    this.ultimaLecturaEn = ahora;
    const problema = this.validar()?.(texto) ?? null;
    if (problema) {
      this.rechazo.set(problema);
      this.estado.set('rechazado');
      this.pitido(320, 0.25);
      navigator.vibrate?.([80, 60, 80]);
      return;
    }
    this.estado.set('leido');
    this.ultimo.set(texto);
    this.leidos.update((lista) => [...lista, texto]);
    this.pitido();
    navigator.vibrate?.(60);
    this.leido.emit(texto);
  }

  /** Un pitido corto, como el de un lector */
  private pitido(frecuencia = 1800, duracion = 0.08): void {
    try {
      this.audio ??= new AudioContext();
      const oscilador = this.audio.createOscillator();
      const volumen = this.audio.createGain();
      oscilador.frequency.value = frecuencia;
      volumen.gain.value = 0.08;
      oscilador.connect(volumen).connect(this.audio.destination);
      oscilador.start();
      oscilador.stop(this.audio.currentTime + duracion);
    } catch {
      // Sin sonido: no pasa nada
    }
  }

  cerrar(): void {
    this.detener();
    this.abierto.set(false);
  }

  ngOnDestroy(): void {
    this.detener();
    void this.audio?.close();
  }

  private detener(): void {
    this.activo = false;
    clearTimeout(this.temporizador);
    this.lectorZxing?.reset();
    this.lectorZxing = undefined;
    this.flujo?.getTracks().forEach((pista) => pista.stop());
    this.flujo = undefined;
    this.linterna.set(null);
    const video = this.video()?.nativeElement;
    if (video) {
      video.srcObject = null;
    }
  }
}
