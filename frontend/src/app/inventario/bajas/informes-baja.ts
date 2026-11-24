import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ApiService } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';
import { ESTADOS_INFORME_BAJA, EstadoInformeBaja, ResumenInformeBaja } from './bajas.modelo';

/**
 * Informes técnicos de baja: TI ve todos; el gerente de área, los que le tocó firmar (los pendientes, primero y
 * destacados).
 */
@Component({
  selector: 'nx-informes-baja',
  imports: [DatePipe, RouterLink, HlmTableImports],
  template: `
    <div class="flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Informes de baja</h1>
        <p class="text-sm text-muted-foreground">Los informes técnicos de baja de equipos (OSFC-TI-FT-03) y su firma por el gerente del área.</p>
      </div>

      @if (porFirmar() > 0) {
        <p class="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>{{ porFirmar() === 1 ? 'Hay un informe por firmar.' : 'Hay ' + porFirmar() + ' informes por firmar.' }}</strong>
        </p>
      }

      <div class="flex flex-wrap gap-2" role="tablist">
        @for (opcion of filtros; track opcion.valor) {
          <button type="button" role="tab" [attr.aria-selected]="filtro() === opcion.valor"
                  class="rounded-full border px-3 py-1 text-sm transition-colors"
                  [class]="filtro() === opcion.valor ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'"
                  (click)="filtro.set(opcion.valor)">{{ opcion.nombre }}</button>
        }
      </div>

      <div hlmTableContainer class="rounded-xl border">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh>Nº</th>
              <th hlmTh>Equipo</th>
              <th hlmTh>Fecha</th>
              <th hlmTh>Gerente de área</th>
              <th hlmTh>Estado</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (i of visibles(); track i.id) {
              <tr hlmTr>
                <td hlmTd class="font-medium"><a class="hover:underline" [routerLink]="['/inventario/bajas', i.id]">{{ i.codigo }}</a></td>
                <td hlmTd>
                  <span class="font-mono">{{ i.etiqueta }}</span>
                  <span class="block text-xs text-muted-foreground">{{ i.equipo ?? '' }}</span>
                </td>
                <td hlmTd class="tabular-nums">{{ i.fechaInforme | date: 'dd/MM/yyyy' }}</td>
                <td hlmTd>{{ i.firmante ?? 'Sin firma' }}</td>
                <td hlmTd>
                  <span class="rounded px-1.5 py-0.5 text-xs font-medium" [class]="estados[i.estado].clase">{{ estados[i.estado].nombre }}</span>
                </td>
              </tr>
            } @empty {
              <tr hlmTr>
                <td hlmTd colspan="5" class="py-8 text-center text-muted-foreground">{{ informes() ? 'No hay informes de baja.' : 'Cargando...' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class InformesBaja implements OnInit {
  private readonly http = inject(ApiService);

  protected readonly estados = ESTADOS_INFORME_BAJA;
  protected readonly filtros: { valor: EstadoInformeBaja | ''; nombre: string }[] = [
    { valor: '', nombre: 'Todos' },
    { valor: 'POR_FIRMAR', nombre: 'Por firmar' },
    { valor: 'FIRMADO', nombre: 'Firmados' },
    { valor: 'RECHAZADO', nombre: 'Rechazados' },
    { valor: 'REGISTRADO', nombre: 'Sin firma' },
  ];
  readonly informes = signal<ResumenInformeBaja[] | null>(null);
  readonly filtro = signal<EstadoInformeBaja | ''>('');
  readonly porFirmar = computed(() => (this.informes() ?? []).filter((i) => i.estado === 'POR_FIRMAR').length);
  /** Los pendientes de firma primero */
  readonly visibles = computed(() =>
    (this.informes() ?? [])
      .filter((i) => !this.filtro() || i.estado === this.filtro())
      .sort((a, b) => Number(b.estado === 'POR_FIRMAR') - Number(a.estado === 'POR_FIRMAR')),
  );

  async ngOnInit(): Promise<void> {
    try {
      this.informes.set(await this.http.get<ResumenInformeBaja[]>('/api/inventario/bajas'));
    } catch (error) {
      avisos.error(error);
    }
  }
}
