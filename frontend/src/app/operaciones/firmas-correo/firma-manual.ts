import { HttpClient } from '@angular/common/http';
import {
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucideDownload } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { BuscarPersona, PersonaEncontrada } from '../../compartido/buscar-persona';
import { SelectorBuscable } from '../../compartido/selector-buscable';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { CONFIGURACION } from '../../nucleo/configuracion';
import {
  CampoFirma,
  DatosFirma,
  PlantillaFirma,
  UbicacionFirma,
  cargarRecursos,
  descargarPng,
  dibujarFirma,
  formatearCelular,
  nombreDelArchivo,
  precargarIconos,
} from './firma-correo';

const API = '/api/operaciones/firmas-correo';

interface EmpresaConPlantilla {
  empresaId: number;
  empresa: string;
  tieneFondo: boolean;
  campos: number;
}

/** Lo que se escribe a mano: los datos de la persona y la dirección, el teléfono y la web */
interface DatosManuales {
  nombre: string;
  cargo: string;
  correo: string;
  celular: string;
  direccion: string;
  telefono: string;
  web: string;
}

const VACIOS: DatosManuales = {
  nombre: '',
  cargo: '',
  correo: '',
  celular: '',
  direccion: '',
  telefono: '',
  web: '',
};

/**
 * Firma manual: se elige la empresa, se toma su plantilla y se escriben los datos a mano (o se llenan con una persona y
 * se corrigen). Sirve para quien aún no está en ORVEX o para un caso puntual. No se guarda: se descarga.
 */
@Component({
  selector: 'nx-firma-manual',
  imports: [
    FormsModule,
    RouterLink,
    NgIcon,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    BuscarPersona,
    SelectorBuscable,
  ],
  providers: [provideIcons({ lucideArrowLeft, lucideDownload })],
  template: `
    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <a
            routerLink="/operaciones/firmas-correo"
            class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ng-icon name="lucideArrowLeft" size="14" />Firmas de correo
          </a>
          <h1 class="text-2xl font-bold tracking-tight">Crear firma manual</h1>
          <p class="text-sm text-muted-foreground">
            Elige la empresa, escribe los datos y descárgala. No se guarda.
          </p>
        </div>
        <button hlmBtn type="button" [disabled]="!fondo()" (click)="descargar()">
          <ng-icon name="lucideDownload" />Descargar
        </button>
      </div>

      <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <form
          class="min-w-0 space-y-4 rounded-xl border bg-card p-4 shadow-xs"
          (submit)="$event.preventDefault()"
        >
          <div class="space-y-1.5">
            <label hlmLabel for="m-empresa">Empresa</label>
            <select
              id="m-empresa"
              name="empresa"
              data-buscador
              class="h-9 w-full rounded-md border bg-background px-2 text-sm"
              [ngModel]="empresaId()"
              (ngModelChange)="elegirEmpresa($event)"
            >
              <option [ngValue]="null" disabled>Elige la empresa</option>
              @for (e of empresas(); track e.empresaId) {
                <option [ngValue]="e.empresaId">{{ e.empresa }}</option>
              }
            </select>
            @if (!empresas().length) {
              <p class="text-xs text-muted-foreground">
                Ninguna empresa tiene su plantilla lista todavía.
              </p>
            }
          </div>

          @if (plantilla()) {
            <div class="space-y-1.5">
              <label hlmLabel for="m-persona">Llenar con una persona (opcional)</label>
              <nx-buscar-persona idEntrada="m-persona" [(elegida)]="persona" />
            </div>

            @if (plantilla()!.ubicaciones.length) {
              <div class="space-y-1.5">
                <label hlmLabel for="m-sede">Dirección de la plantilla</label>
                <select
                  id="m-sede"
                  name="ubicacion"
                  class="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  [ngModel]="null"
                  (ngModelChange)="usarUbicacion($event)"
                >
                  <option [ngValue]="null">Elegir para llenar dirección, teléfono y web…</option>
                  @for (u of plantilla()!.ubicaciones; track u.id) {
                    <option [ngValue]="u">{{ resumen(u) }}</option>
                  }
                </select>
              </div>
            }

            <div class="space-y-3 border-t pt-4">
              @for (c of camposPersona; track c.clave) {
                @if (usa(c.tipo)) {
                  <div class="space-y-1">
                    <label hlmLabel [for]="'m-' + c.clave">{{ c.nombre }}</label>
                    @if (c.clave === 'direccion') {
                      <textarea
                        hlmInput
                        rows="2"
                        class="w-full py-1.5"
                        [id]="'m-' + c.clave"
                        [name]="c.clave"
                        [ngModel]="datos()[c.clave]"
                        (ngModelChange)="cambiar(c.clave, $event)"
                      ></textarea>
                    } @else {
                      <input
                        hlmInput
                        class="w-full"
                        [id]="'m-' + c.clave"
                        [name]="c.clave"
                        [placeholder]="c.ejemplo"
                        [ngModel]="datos()[c.clave]"
                        (ngModelChange)="cambiar(c.clave, $event)"
                      />
                    }
                  </div>
                }
              }
              @for (t of textosFijos(); track t.id) {
                <div class="space-y-1">
                  <label hlmLabel [for]="'m-texto-' + t.id">Texto fijo</label>
                  <input
                    hlmInput
                    class="w-full"
                    [id]="'m-texto-' + t.id"
                    [name]="'texto-' + t.id"
                    [ngModel]="textos()[t.id] ?? t.texto ?? ''"
                    (ngModelChange)="cambiarTexto(t.id, $event)"
                  />
                </div>
              }
            </div>
          }
        </form>

        <section class="min-w-0 rounded-xl border bg-muted/40 p-4">
          @if (fondo()) {
            <canvas
              #canvas
              class="mx-auto block h-auto w-full bg-white shadow-sm"
              [style.max-width.px]="(plantilla()?.anchoFinal ?? 540) * 1.6"
            ></canvas>
            <p class="mt-2 text-xs text-muted-foreground">
              Se descarga de {{ plantilla()?.anchoFinal ?? ancho() }} px de ancho, como se ve en el
              correo.
            </p>
          } @else {
            <p class="py-16 text-center text-sm text-muted-foreground">
              {{
                cargando() ? 'Cargando la plantilla...' : 'Elige una empresa para ver su plantilla.'
              }}
            </p>
          }
        </section>
      </div>
    </div>
  `,
})
export class FirmaManual implements OnInit {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(CONFIGURACION).apiUrl;

  /** Los datos de la persona que se pueden escribir, según los que use la plantilla */
  protected readonly camposPersona: {
    clave: keyof DatosManuales;
    tipo: CampoFirma['tipo'];
    nombre: string;
    ejemplo: string;
  }[] = [
    { clave: 'nombre', tipo: 'nombre', nombre: 'Nombre', ejemplo: 'Nombre Apellido' },
    { clave: 'cargo', tipo: 'cargo', nombre: 'Cargo', ejemplo: 'Asistente Comercial' },
    { clave: 'correo', tipo: 'correo', nombre: 'Correo', ejemplo: 'nombre.apellido@empresa.pe' },
    { clave: 'celular', tipo: 'celular', nombre: 'Celular', ejemplo: '959 745 039' },
    { clave: 'telefono', tipo: 'telefono', nombre: 'Teléfono', ejemplo: '+51 716 6601' },
    { clave: 'web', tipo: 'web', nombre: 'Web', ejemplo: 'www.empresa.pe' },
    { clave: 'direccion', tipo: 'direccion', nombre: 'Dirección', ejemplo: '' },
  ];

  readonly empresas = signal<EmpresaConPlantilla[]>([]);
  readonly empresaId = signal<number | null>(null);
  readonly plantilla = signal<PlantillaFirma | null>(null);
  readonly fondo = signal<HTMLImageElement | null>(null);
  readonly persona = signal<PersonaEncontrada | null>(null);
  readonly datos = signal<DatosManuales>({ ...VACIOS });
  /** Los textos fijos de la plantilla, cambiados para esta firma (por id del campo) */
  readonly textos = signal<Record<string, string>>({});
  readonly cargando = signal(false);
  private readonly iconosListos = signal(0);

  readonly ancho = computed(() => this.fondo()?.naturalWidth ?? 0);
  readonly textosFijos = computed(() =>
    (this.plantilla()?.campos ?? []).filter((c) => c.tipo === 'texto'),
  );
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    // Se vuelve a dibujar con cada dato que se escribe
    effect(() => {
      const canvas = this.canvas()?.nativeElement;
      const fondo = this.fondo();
      const plantilla = this.plantilla();
      this.iconosListos();
      if (canvas && fondo && plantilla) {
        dibujarFirma(
          canvas,
          fondo,
          this.camposConTextos(),
          this.datosDeLaFirma(),
          this.ubicacionManual(),
          plantilla.limiteTexto,
        );
      }
    });
    // Al elegir una persona se llenan sus datos (luego se corrigen a mano)
    effect(() => {
      const persona = this.persona();
      if (persona) {
        void this.llenarCon(persona.id);
      }
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const todas = await this.api.get<EmpresaConPlantilla[]>(`${API}/plantillas`);
      this.empresas.set(todas.filter((e) => e.tieneFondo && e.campos > 0));
    } catch (error) {
      avisos.error(error);
    }
  }

  usa(tipo: CampoFirma['tipo']): boolean {
    return (this.plantilla()?.campos ?? []).some((c) => c.tipo === tipo);
  }

  resumen(u: UbicacionFirma): string {
    return (u.direccion || u.telefono || u.web || '').split('\n')[0];
  }

  cambiar(clave: keyof DatosManuales, valor: string): void {
    this.datos.update((d) => ({ ...d, [clave]: valor ?? '' }));
  }

  cambiarTexto(id: string, valor: string): void {
    this.textos.update((t) => ({ ...t, [id]: valor ?? '' }));
  }

  usarUbicacion(u: UbicacionFirma | null): void {
    if (u) {
      this.datos.update((d) => ({
        ...d,
        direccion: u.direccion ?? '',
        telefono: u.telefono ?? '',
        web: u.web ?? '',
      }));
    }
  }

  async elegirEmpresa(empresaId: number | null): Promise<void> {
    this.empresaId.set(empresaId);
    this.plantilla.set(null);
    this.fondo.set(null);
    this.textos.set({});
    if (!empresaId) {
      return;
    }
    this.cargando.set(true);
    try {
      const plantilla = await this.api.get<PlantillaFirma>(`${API}/plantillas/${empresaId}`);
      await precargarIconos(plantilla.campos);
      const fondo = await cargarRecursos(this.http, this.apiUrl, plantilla);
      this.plantilla.set(plantilla);
      this.fondo.set(fondo);
      this.iconosListos.update((n) => n + 1);
    } catch (error) {
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }

  async descargar(): Promise<void> {
    const canvas = this.canvas()?.nativeElement;
    if (!canvas) {
      return;
    }
    try {
      await descargarPng(
        canvas,
        nombreDelArchivo(this.datosDeLaFirma()),
        this.plantilla()?.anchoFinal,
      );
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Con la persona elegida: su nombre, cargo, correo, celular y lo de su sede (todo se puede corregir) */
  private async llenarCon(personaId: number): Promise<void> {
    try {
      const d = await this.api.get<DatosFirma>(`${API}/datos/${personaId}`);
      const ubicacion = this.plantilla()?.ubicaciones.find(
        (u) => d.sedeId != null && u.sedeIds.includes(d.sedeId),
      );
      this.datos.set({
        nombre: d.nombreFirma || `${d.nombres ?? ''} ${d.apellidos ?? ''}`.trim(),
        cargo: d.cargo ?? '',
        correo: d.correo ?? '',
        celular: d.celular ? formatearCelular(d.celular) : '',
        direccion: ubicacion?.direccion || d.direccion || '',
        telefono: ubicacion?.telefono ?? '',
        web: ubicacion?.web ?? '',
      });
    } catch (error) {
      avisos.error(error);
    }
  }

  /** Lo escrito, como los datos de una persona: el nombre va tal cual (con el formato de la plantilla) */
  private datosDeLaFirma(): DatosFirma {
    const d = this.datos();
    return {
      personaId: 0,
      nombres: d.nombre,
      apellidos: '',
      cargo: d.cargo,
      correo: d.correo,
      direccion: d.direccion,
      sede: null,
      empresa: this.plantilla()?.empresa ?? null,
      empresaId: this.plantilla()?.empresaId ?? null,
      nombreFirma: d.nombre || null,
      sedeId: -1,
      celular: d.celular,
    };
  }

  /** La dirección, el teléfono y la web escritos, como la "sede" de esta firma */
  private ubicacionManual(): UbicacionFirma[] {
    const d = this.datos();
    return [
      { id: 'manual', direccion: d.direccion, telefono: d.telefono, web: d.web, sedeIds: [-1] },
    ];
  }

  private camposConTextos(): CampoFirma[] {
    const textos = this.textos();
    return (this.plantilla()?.campos ?? []).map((c) =>
      c.tipo === 'texto' && textos[c.id] !== undefined ? { ...c, texto: textos[c.id] } : c,
    );
  }
}
