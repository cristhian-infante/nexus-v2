import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideHistory } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { ACCIONES, MovimientoAuditoria } from '../../seguridad/auditoria/auditoria.modelo';
import { ListaCambios } from '../../seguridad/auditoria/lista-cambios';

/**
 * Cambios en los datos del equipo (auditoría): quién cambió qué y cuándo, con el valor anterior y el
 * nuevo; también los de su software, su configuración de seguridad y su compra. "Ver más" trae la
 * página siguiente.
 */
@Component({
  selector: 'nx-cambios-equipo',
  imports: [DatePipe, NgIcon, HlmButtonImports, ListaCambios],
  providers: [provideIcons({ lucideHistory })],
  template: `
    <section class="rounded-xl border bg-card p-5 shadow-xs">
      <h2 class="mb-4 flex items-center gap-2 font-semibold"><ng-icon name="lucideHistory" size="16" class="text-muted-foreground" />Cambios en los datos</h2>
      @if (movimientos(); as lista) {
        <ol class="relative ml-2 border-l">
          @for (m of lista; track m.id) {
            <li class="mb-5 ml-5 last:mb-0">
              <span class="absolute -left-[5px] mt-1.5 size-2.5 rounded-full ring-4 ring-card" [class]="acciones[m.accion].punto"></span>
              <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" [class]="acciones[m.accion].clase">{{ acciones[m.accion].nombre }}</span>
                <span class="font-medium">{{ m.tabla === 'equipos' ? 'Equipo' : m.tablaNombre + ': ' + m.registro }}</span>
              </p>
              <p class="mt-0.5 text-xs text-muted-foreground">{{ m.fecha | date: 'd MMM yyyy, HH:mm' }} · {{ m.usuario }}</p>
              @if (m.cambios.length) {
                <nx-lista-cambios class="mt-2 block rounded-lg bg-muted/40 p-3" [cambios]="m.cambios" />
              }
            </li>
          } @empty {
            <li class="ml-5 text-sm text-muted-foreground">Aún no hay cambios registrados.</li>
          }
        </ol>
        @if (pagina() < ultimaPagina()) {
          <div class="mt-4 text-center">
            <button hlmBtn variant="outline" size="sm" [disabled]="cargando()" (click)="verMas()">{{ cargando() ? 'Cargando...' : 'Ver más' }}</button>
          </div>
        }
      } @else {
        <div class="space-y-3">
          <div class="h-14 animate-pulse rounded-lg bg-muted"></div>
          <div class="h-14 animate-pulse rounded-lg bg-muted"></div>
        </div>
      }
    </section>
  `,
})
export class CambiosEquipo implements OnInit {
  readonly etiqueta = input.required<string>();

  private readonly http = inject(ApiService);
  protected readonly acciones = ACCIONES;
  readonly movimientos = signal<MovimientoAuditoria[] | null>(null);
  readonly pagina = signal(0);
  readonly ultimaPagina = signal(1);
  readonly cargando = signal(false);

  ngOnInit(): void {
    void this.cargar(1);
  }

  verMas(): void {
    void this.cargar(this.pagina() + 1);
  }

  private async cargar(pagina: number): Promise<void> {
    this.cargando.set(true);
    try {
      const resultado = await this.http.get<Pagina<MovimientoAuditoria>>(`/api/inventario/equipos/${encodeURIComponent(this.etiqueta())}/cambios`, { pagina });
      this.movimientos.set([...(pagina === 1 ? [] : (this.movimientos() ?? [])), ...resultado.datos]);
      this.pagina.set(resultado.pagina);
      this.ultimaPagina.set(resultado.ultimaPagina);
    } catch (error) {
      this.movimientos.set(this.movimientos() ?? []);
      avisos.error(error);
    } finally {
      this.cargando.set(false);
    }
  }
}
