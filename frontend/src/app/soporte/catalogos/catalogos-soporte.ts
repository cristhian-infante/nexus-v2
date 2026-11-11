import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideAppWindow, lucideBlocks, lucideClock, lucideFolderTree, lucideHeadset, lucideListChecks, lucideMapPin, lucideMonitorSmartphone } from '@ng-icons/lucide';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { AplicacionesTab } from './aplicaciones-tab';
import { API_CATALOGOS, CatalogosDatos } from './catalogos-soporte.modelo';
import { CategoriasTab } from './categorias-tab';
import { HerramientasTab } from './herramientas-tab';
import { ModulosTab } from './modulos-tab';
import { OpcionesSolicitudTab } from './opciones-solicitud-tab';
import { TecnicosTab } from './tecnicos-tab';
import { TiemposTab } from './tiempos-tab';
import { ZonasTab } from './zonas-tab';

type Pestana = 'categorias' | 'modulos' | 'aplicaciones' | 'remoto' | 'zonas' | 'tecnicos' | 'tiempos' | 'solicitudes';

/**
 * Catálogos de la mesa de ayuda (soporte.catalogos.gestionar): qué elige el usuario al reportar,
 * cómo se reparten los tickets y en cuánto tiempo se atienden. Los cambios aplican al instante.
 */
@Component({
  selector: 'nx-catalogos-soporte',
  imports: [NgIcon, CategoriasTab, ModulosTab, AplicacionesTab, HerramientasTab, ZonasTab, TecnicosTab, TiemposTab, OpcionesSolicitudTab],
  providers: [provideIcons({ lucideAppWindow, lucideBlocks, lucideClock, lucideFolderTree, lucideHeadset, lucideListChecks, lucideMapPin, lucideMonitorSmartphone })],
  template: `
    <div class="flex flex-col gap-5">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Catálogos de soporte</h1>
        <p class="text-sm text-muted-foreground">Qué elige el usuario al reportar, cómo se reparten los tickets y en cuánto tiempo se atienden. Los cambios aplican al instante.</p>
      </div>

      <div class="flex gap-0.5 overflow-x-auto rounded-xl bg-muted p-1 [scrollbar-width:none] max-md:-mx-4 max-md:rounded-none max-md:px-4 md:w-fit md:max-w-full" role="tablist">
        @for (p of pestanas(); track p.valor) {
          <button
            type="button"
            role="tab"
            class="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors"
            [class]="pestana() === p.valor ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'"
            [attr.aria-selected]="pestana() === p.valor"
            [attr.title]="p.aviso || null"
            (click)="pestana.set(p.valor)"
          >
            <ng-icon [name]="p.icono" size="15" />
            <span>{{ p.titulo }}</span>
            @if (p.extra !== null) {
              <span
                class="rounded-full px-1.5 text-[11px] tabular-nums"
                [class]="p.alerta ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-background text-muted-foreground'"
              >
                {{ p.extra }}
              </span>
            }
          </button>
        }
      </div>

      @if (datos(); as d) {
        <div class="md:overflow-hidden md:rounded-xl md:border md:bg-card md:shadow-xs">
          @switch (pestana()) {
            @case ('categorias') {
              <nx-categorias-soporte [categorias]="d.categorias" [opciones]="d.opciones" (cambio)="cargar()" />
            }
            @case ('modulos') {
              <nx-modulos-siga [modulos]="d.modulos" [opciones]="d.opciones" (cambio)="cargar()" />
            }
            @case ('aplicaciones') {
              <nx-aplicaciones-internas [aplicaciones]="d.aplicaciones" [opciones]="d.opciones" (cambio)="cargar()" />
            }
            @case ('remoto') {
              <nx-herramientas-remotas [herramientas]="d.herramientas" (cambio)="cargar()" />
            }
            @case ('zonas') {
              <nx-zonas-soporte [zonas]="d.zonas" [sedes]="d.sedes" (cambio)="cargar()" />
            }
            @case ('tecnicos') {
              <nx-tecnicos-soporte [tecnicos]="d.tecnicos" [zonas]="d.zonas" [categorias]="d.categorias" (cambio)="cargar()" />
            }
            @case ('tiempos') {
              <nx-tiempos-soporte [slas]="d.slas" (cambio)="cargar()" />
            }
            @case ('solicitudes') {
              <nx-opciones-solicitud (cambio)="opcionesSolicitud.set($event)" />
            }
          }
        </div>
      } @else {
        <div class="h-64 animate-pulse rounded-xl bg-muted"></div>
      }
    </div>
  `,
})
export class CatalogosSoporte implements OnInit {
  private readonly http = inject(ApiService);

  readonly datos = signal<CatalogosDatos | null>(null);
  readonly pestana = signal<Pestana>('categorias');
  /** Cuántas opciones de solicitudes hay (las carga su pestaña) */
  readonly opcionesSolicitud = signal<number | null>(null);

  /** Pestañas con su contador; Técnicos avisa cuántos no tienen cobertura. */
  readonly pestanas = computed(() => {
    const d = this.datos();
    const sinCobertura = d ? d.tecnicos.filter((t) => !t.configurado).length : 0;

    return [
      { valor: 'categorias' as Pestana, titulo: 'Categorías', icono: 'lucideFolderTree', extra: d ? d.categorias.length : null, alerta: false, aviso: '' },
      { valor: 'modulos' as Pestana, titulo: 'Módulos SIGA', icono: 'lucideBlocks', extra: d ? d.modulos.length : null, alerta: false, aviso: '' },
      { valor: 'aplicaciones' as Pestana, titulo: 'Aplicaciones', icono: 'lucideAppWindow', extra: d ? d.aplicaciones.length : null, alerta: false, aviso: '' },
      { valor: 'remoto' as Pestana, titulo: 'Acceso remoto', icono: 'lucideMonitorSmartphone', extra: d ? d.herramientas.length : null, alerta: false, aviso: '' },
      { valor: 'zonas' as Pestana, titulo: 'Zonas y sedes', icono: 'lucideMapPin', extra: d ? d.zonas.length : null, alerta: false, aviso: '' },
      {
        valor: 'tecnicos' as Pestana,
        titulo: 'Técnicos',
        icono: 'lucideHeadset',
        extra: d ? (sinCobertura || d.tecnicos.length) : null,
        alerta: sinCobertura > 0,
        aviso: sinCobertura ? `${sinCobertura} ${sinCobertura === 1 ? 'técnico' : 'técnicos'} sin cobertura: no reciben tickets automáticos` : '',
      },
      { valor: 'tiempos' as Pestana, titulo: 'Tiempos', icono: 'lucideClock', extra: null, alerta: false, aviso: '' },
      { valor: 'solicitudes' as Pestana, titulo: 'Solicitudes', icono: 'lucideListChecks', extra: this.opcionesSolicitud(), alerta: false, aviso: '' },
    ];
  });

  ngOnInit(): void {
    this.cargar();
  }

  async cargar(): Promise<void> {
    try {
      this.datos.set(await this.http.get<CatalogosDatos>(API_CATALOGOS));
    } catch (error) {
      avisos.error(error);
    }
  }
}
