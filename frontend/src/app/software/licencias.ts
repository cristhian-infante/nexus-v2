import { DatePipe } from '@angular/common';
import { Component, OnInit, WritableSignal, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ConfirmacionService } from '../compartido/confirmacion';
import { FiltroMultiple } from '../compartido/filtro-multiple';
import { ListadoServidor } from '../compartido/listado';
import { OrdenColumna } from '../compartido/orden-columna';
import { Paginacion } from '../compartido/paginacion';
import { ApiService, ErrorApi, Pagina } from '../nucleo/api.service';
import { avisos } from '../nucleo/avisos';
import { SesionService } from '../nucleo/sesion.service';
import { LicenciaDetalle } from './licencia-detalle';
import { LicenciaFormulario } from './licencia-formulario';
import {
  API_LICENCIAS,
  DIAS_POR_VENCER,
  FilaLicencia,
  OPCIONES_VIGENCIA,
  TIPOS_LICENCIA,
  TIPOS_SOFTWARE_FILTRO,
  VIGENCIAS,
  Vigencia,
  etiquetaTipoLicencia,
  textoCosto,
  textoVencimiento,
  valoresConocidos,
} from './software.modelo';
import { Indicador, TonoIndicador } from '../compartido/indicador';

/** Tarjetas de arriba: licencias activas por vigencia */
const RESUMEN: { vigencia: Vigencia; etiqueta: string; icono: string; tono: TonoIndicador }[] = [
  { vigencia: 'vigente', etiqueta: 'Vigentes', icono: 'lucideCircleCheck', tono: 'exito' },
  { vigencia: 'por_vencer', etiqueta: 'Por vencer', icono: 'lucideClock', tono: 'aviso' },
  { vigencia: 'vencida', etiqueta: 'Vencidas', icono: 'lucideCalendarX', tono: 'peligro' },
  { vigencia: 'sin_vencimiento', etiqueta: 'Perpetuas', icono: 'lucideInfinity', tono: 'neutro' },
];

/**
 * Licencias de software: tarjetas por vigencia, filtros (tipo, vigencia, tipo de software) y
 * búsqueda por proveedor, documento o software. Acepta ?vigencia=vencida,por_vencer y ?busqueda=
 * (enlaces del panel y de Calidad de datos). La clave se pide aparte con ver-clave.
 */
@Component({
  selector: 'nx-licencias',
  imports: [
    Indicador,
    DatePipe,
    HlmBadgeImports,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmTableImports,
    FiltroMultiple,
    Paginacion,
    OrdenColumna,
    LicenciaFormulario,
    LicenciaDetalle,
  ],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">{{ verPapelera() ? 'Papelera de licencias' : 'Licencias' }}</h1>
          <p class="text-muted-foreground">Compras y contratos de software, sus puestos y vencimientos.</p>
        </div>
        <div class="flex gap-2">
          @if (puede('ver-papelera') && (enPapelera() > 0 || verPapelera())) {
            <button hlmBtn variant="outline" (click)="alternarPapelera()">{{ verPapelera() ? 'Volver al listado' : 'Papelera (' + enPapelera() + ')' }}</button>
          }
          @if (puede('crear') && !verPapelera()) {
            <button hlmBtn class="nx-fab" (click)="abrirFormulario(null)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Nueva licencia</span></button>
          }
        </div>
      </div>

      @if (!verPapelera()) {
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
          @for (r of resumenTarjetas; track r.vigencia) {
            <button type="button" class="rounded-xl text-left" (click)="filtrarVigencia(r.vigencia)">
              <nx-indicador
                [valor]="resumen()[r.vigencia] ?? 0"
                [etiqueta]="r.etiqueta + (r.vigencia === 'por_vencer' ? ' (≤ ' + diasPorVencer + ' días)' : '')"
                [icono]="r.icono"
                [tono]="r.tono"
                [activo]="vigencias().length === 1 && vigencias()[0] === r.vigencia"
              />
            </button>
          }
        </div>
      }

      <div class="flex flex-wrap items-center gap-2">
        <input hlmInput class="w-full max-w-sm" placeholder="Buscar por proveedor, documento o software..." [value]="actual().busqueda()" (input)="actual().buscar($any($event.target).value)" />
        @if (!verPapelera()) {
          <nx-filtro-multiple titulo="Tipo" [opciones]="opcionesTipo" [seleccion]="tiposLicencia()" (seleccionChange)="filtrar(tiposLicencia, $event)" />
          <nx-filtro-multiple titulo="Vigencia" [opciones]="opcionesVigencia" [seleccion]="vigencias()" (seleccionChange)="filtrar(vigencias, $event)" />
          <nx-filtro-multiple titulo="Software" [opciones]="opcionesTipoSoftware" [seleccion]="tiposSoftware()" (seleccionChange)="filtrar(tiposSoftware, $event)" />
        }
      </div>

      <div hlmTableContainer class="rounded-xl border">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              @if (verPapelera()) {
                <th hlmTh>Software</th>
                <th hlmTh>Puestos</th>
                <th hlmTh>Vigencia</th>
                <th hlmTh>Adquisición</th>
                <th hlmTh>Eliminada</th>
              } @else {
                <th hlmTh nxOrden="software" [listado]="listado">Software</th>
                <th hlmTh nxOrden="puestos" [listado]="listado">Puestos</th>
                <th hlmTh nxOrden="vigencia" [listado]="listado">Vigencia</th>
                <th hlmTh nxOrden="proveedor" [listado]="listado">Adquisición</th>
                <th hlmTh nxOrden="estado" [listado]="listado">Estado</th>
              }
              <th hlmTh class="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (l of actual().filas(); track l.id) {
              <tr hlmTr>
                <td hlmTd class="max-w-64">
                  <div class="truncate font-medium" [title]="l.software">{{ l.software }}</div>
                  <div class="text-xs text-muted-foreground">{{ tipoLicencia(l.tipoLicencia) }}{{ l.tieneClave ? ' · con clave' : '' }}</div>
                </td>
                <td hlmTd>
                  <div class="w-24">
                    <div class="text-xs font-medium tabular-nums">{{ l.enUso }} / {{ l.cantidadPuestos }}</div>
                    <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div class="h-full rounded-full" [class]="l.enUso >= l.cantidadPuestos ? 'bg-red-500' : 'bg-primary'" [style.width.%]="ocupacion(l)"></div>
                    </div>
                  </div>
                  @if (l.sinLicencia > 0) {
                    <div class="mt-1 text-xs text-amber-600" title="Equipos con este software instalado y sin licencia">{{ l.sinLicencia }} sin licencia</div>
                  }
                </td>
                <td hlmTd>
                  <span class="rounded-md px-1.5 py-0.5 text-xs font-medium" [class]="estiloVigencia[l.vigencia].clase">{{ estiloVigencia[l.vigencia].etiqueta }}</span>
                  @if (l.fechaVencimiento) {
                    <div class="mt-1 text-xs text-muted-foreground" [title]="l.fechaVencimiento | date: 'dd/MM/yyyy'">{{ vencimiento(l.diasParaVencer) }}</div>
                  }
                </td>
                <td hlmTd class="max-w-48 text-xs">
                  <div class="truncate font-medium">{{ l.proveedor ?? 'Sin proveedor' }}</div>
                  <div class="truncate text-muted-foreground">{{ adquisicion(l) }}</div>
                </td>
                <td hlmTd>
                  @if (verPapelera()) {
                    <div class="text-xs">{{ l.eliminadoEn | date: 'dd/MM/yyyy HH:mm' }}</div>
                    <div class="text-xs text-muted-foreground">{{ l.eliminadoPor ?? '—' }}</div>
                  } @else {
                    <span hlmBadge [variant]="l.estado ? 'default' : 'destructive'">{{ l.estado ? 'Activa' : 'Inactiva' }}</span>
                  }
                </td>
                <td hlmTd class="space-x-1 text-right whitespace-nowrap">
                  @if (verPapelera()) {
                    @if (puede('restaurar')) {
                      <button hlmBtn (click)="restaurar(l)" title="Restaurar" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg><span class="sr-only">Restaurar</span></button>
                    }
                    @if (puede('eliminar-definitivo')) {
                      <button hlmBtn (click)="eliminarDefinitivo(l)" class="text-destructive hover:text-destructive" title="Eliminar para siempre" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="sr-only">Eliminar para siempre</span></button>
                    }
                  } @else {
                    <button hlmBtn size="icon-sm" variant="ghost" title="Ver" (click)="detalle.set(l)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg><span class="sr-only">Ver</span></button>
                    @if (l.tieneClave && puede('ver-clave')) {
                      <button hlmBtn (click)="verClave(l)" title="Ver clave" size="icon-sm" variant="ghost"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/></svg><span class="sr-only">Ver clave</span></button>
                    }
                    @if (puede('editar')) {
                      <button hlmBtn size="icon-sm" variant="ghost" title="Editar" (click)="abrirFormulario(l)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/></svg><span class="sr-only">Editar</span></button>
                    }
                    @if (puede('cambiar-estado')) {
                      <button hlmBtn (click)="cambiarEstado(l)" size="icon-sm" variant="ghost" [title]="l.estado ? 'Desactivar' : 'Activar'"><span class="contents" [class]="l.estado ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg></span><span class="sr-only">{{ l.estado ? 'Desactivar' : 'Activar' }}</span></button>
                    }
                    @if (puede('eliminar')) {
                      <button hlmBtn size="icon-sm" variant="ghost" title="Eliminar" class="text-destructive hover:text-destructive" (click)="eliminar(l)"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="sr-only">Eliminar</span></button>
                    }
                  }
                </td>
              </tr>
            } @empty {
              <tr hlmTr>
                <td hlmTd colspan="6" class="py-8 text-center text-muted-foreground" [attr.aria-busy]="actual().cargando()">
                  {{ actual().cargando() ? 'Cargando...' : verPapelera() ? 'La papelera está vacía.' : 'No se encontraron licencias.' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <nx-paginacion [pagina]="actual().pagina()" [ultimaPagina]="actual().ultimaPagina()" [total]="actual().total()" (cambiar)="actual().irA($event)" />
    </div>

    <nx-licencia-formulario [abierto]="formularioAbierto()" [licencia]="editando()" (guardado)="alGuardar()" (cerrado)="formularioAbierto.set(false)" />
    <nx-licencia-detalle [licencia]="detalle()" (cerrado)="detalle.set(null)" (cambio)="alCambiarEquipos()" />

    <hlm-dialog [state]="clave() ? 'open' : 'closed'" (closed)="clave.set(null)">
      <hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
        @if (clave(); as c) {
          <hlm-dialog-header>
            <h3 hlmDialogTitle>Clave de la licencia</h3>
            <p hlmDialogDescription>{{ c.software }}. La consulta queda registrada.</p>
          </hlm-dialog-header>
          @if (c.cargando) {
            <p class="text-sm text-muted-foreground">Cargando...</p>
          } @else if (c.error) {
            <p class="text-sm text-destructive">{{ c.error }}</p>
          } @else {
            <div class="flex items-center gap-2">
              <code class="flex-1 rounded-md border bg-muted px-3 py-2 font-mono text-sm break-all">{{ c.valor ?? 'Sin clave' }}</code>
              @if (c.valor) {
                <button hlmBtn size="sm" variant="outline" (click)="copiar(c.valor)">{{ copiada() ? 'Copiada' : 'Copiar' }}</button>
              }
            </div>
          }
          <hlm-dialog-footer>
            <button hlmBtn variant="outline" (click)="clave.set(null)">Cerrar</button>
          </hlm-dialog-footer>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class Licencias implements OnInit {
  private readonly ruta = inject(ActivatedRoute);
  private readonly http = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly confirmacion = inject(ConfirmacionService);

  readonly resumenTarjetas = RESUMEN;
  readonly diasPorVencer = DIAS_POR_VENCER;
  readonly opcionesTipo = TIPOS_LICENCIA;
  readonly opcionesVigencia = OPCIONES_VIGENCIA;
  readonly opcionesTipoSoftware = TIPOS_SOFTWARE_FILTRO;
  readonly estiloVigencia = VIGENCIAS;
  readonly tipoLicencia = etiquetaTipoLicencia;
  readonly vencimiento = textoVencimiento;

  readonly tiposLicencia = signal<string[]>([]);
  readonly vigencias = signal<string[]>([]);
  readonly tiposSoftware = signal<string[]>([]);
  readonly resumen = signal<Partial<Record<Vigencia, number>>>({});

  readonly listado = new ListadoServidor<FilaLicencia>((busqueda, pagina, orden) =>
    this.http.get<Pagina<FilaLicencia>>(API_LICENCIAS, {
      busqueda,
      pagina,
      orden,
      tipoLicencia: this.tiposLicencia().join(','),
      vigencia: this.vigencias().join(','),
      tipoSoftware: this.tiposSoftware().join(','),
    }),
  );
  readonly papelera = new ListadoServidor<FilaLicencia>((busqueda, pagina) => this.http.get<Pagina<FilaLicencia>>(`${API_LICENCIAS}/papelera`, { busqueda, pagina }));
  readonly verPapelera = signal(false);
  readonly enPapelera = signal(0);

  readonly formularioAbierto = signal(false);
  readonly editando = signal<FilaLicencia | null>(null);
  readonly detalle = signal<FilaLicencia | null>(null);
  readonly clave = signal<{ software: string; cargando: boolean; valor: string | null; error: string | null } | null>(null);
  readonly copiada = signal(false);

  ngOnInit(): void {
    const parametros = this.ruta.snapshot.queryParamMap;
    this.listado.busqueda.set(parametros.get('busqueda') ?? '');
    this.vigencias.set(valoresConocidos(parametros.get('vigencia'), OPCIONES_VIGENCIA));
    this.tiposLicencia.set(valoresConocidos(parametros.get('tipoLicencia'), TIPOS_LICENCIA));
    this.tiposSoftware.set(valoresConocidos(parametros.get('tipoSoftware'), TIPOS_SOFTWARE_FILTRO));
    this.listado.cargar(1);
    this.cargarResumen();
    this.contarPapelera();
  }

  puede(accion: string): boolean {
    return this.sesion.puede(`inventario.licencias.${accion}`);
  }

  actual(): ListadoServidor<FilaLicencia> {
    return this.verPapelera() ? this.papelera : this.listado;
  }

  alternarPapelera(): void {
    this.verPapelera.update((ver) => !ver);
    this.actual().cargar(1);
  }

  filtrar(filtro: WritableSignal<string[]>, valores: string[]): void {
    filtro.set(valores);
    this.listado.cargar(1);
  }

  /** Clic en una tarjeta: filtra solo esa vigencia (otro clic lo quita) */
  filtrarVigencia(vigencia: Vigencia): void {
    const actual = this.vigencias();
    this.filtrar(this.vigencias, actual.length === 1 && actual[0] === vigencia ? [] : [vigencia]);
  }

  ocupacion(l: FilaLicencia): number {
    return l.cantidadPuestos > 0 ? Math.min(100, Math.round((l.enUso / l.cantidadPuestos) * 100)) : 0;
  }

  adquisicion(l: FilaLicencia): string {
    return [l.numeroDocumento, textoCosto(l.costo, l.moneda)].filter(Boolean).join(' · ') || '—';
  }

  abrirFormulario(licencia: FilaLicencia | null): void {
    this.editando.set(licencia);
    this.formularioAbierto.set(true);
  }

  async alGuardar(): Promise<void> {
    this.formularioAbierto.set(false);
    await Promise.all([this.listado.cargar(), this.cargarResumen()]);
  }

  /** Se asignaron o liberaron equipos: la fila del detalle y el listado se actualizan */
  async alCambiarEquipos(): Promise<void> {
    await this.listado.cargar();
  }

  async verClave(l: FilaLicencia): Promise<void> {
    this.copiada.set(false);
    this.clave.set({ software: l.software, cargando: true, valor: null, error: null });
    try {
      const { clave } = await this.http.get<{ clave: string | null }>(`${API_LICENCIAS}/${l.id}/clave`);
      this.clave.set({ software: l.software, cargando: false, valor: clave, error: null });
    } catch (error) {
      this.clave.set({ software: l.software, cargando: false, valor: null, error: ErrorApi.desde(error).message });
    }
  }

  async copiar(valor: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(valor);
      this.copiada.set(true);
      setTimeout(() => this.copiada.set(false), 2000);
    } catch {
      avisos.info('No se pudo copiar; selecciona la clave y cópiala a mano.');
    }
  }

  async cambiarEstado(l: FilaLicencia): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${API_LICENCIAS}/${l.id}/estado`), l.estado ? 'Licencia desactivada.' : 'Licencia activada.');
  }

  async eliminar(l: FilaLicencia): Promise<void> {
    if (await this.confirmacion.pedir({ titulo: 'Eliminar licencia', mensaje: `La licencia de "${l.software}" irá a la papelera.`, textoConfirmar: 'Eliminar', peligroso: true })) {
      await this.ejecutar(() => this.http.delete(`${API_LICENCIAS}/${l.id}`), 'Licencia enviada a la papelera.');
    }
  }

  async restaurar(l: FilaLicencia): Promise<void> {
    await this.ejecutar(() => this.http.patch(`${API_LICENCIAS}/${l.id}/restaurar`), 'Licencia restaurada correctamente.');
  }

  async eliminarDefinitivo(l: FilaLicencia): Promise<void> {
    if (
      await this.confirmacion.pedir({
        titulo: 'Eliminar para siempre',
        mensaje: `La licencia de "${l.software}" se borrará definitivamente. No se puede deshacer.`,
        textoConfirmar: 'Eliminar para siempre',
        peligroso: true,
      })
    ) {
      await this.ejecutar(() => this.http.delete(`${API_LICENCIAS}/${l.id}/definitivo`), 'Licencia eliminada permanentemente.');
    }
  }

  private async ejecutar(accion: () => Promise<unknown>, mensaje: string): Promise<void> {
    try {
      await accion();
      avisos.exito(mensaje);
      await Promise.all([this.actual().cargar(), this.contarPapelera(), this.cargarResumen()]);
    } catch (error) {
      avisos.error(error);
    }
  }

  private async cargarResumen(): Promise<void> {
    this.resumen.set(await this.http.get<Partial<Record<Vigencia, number>>>(`${API_LICENCIAS}/resumen`));
  }

  private async contarPapelera(): Promise<void> {
    if (this.puede('ver-papelera')) {
      this.enPapelera.set((await this.http.get<{ total: number }>(`${API_LICENCIAS}/papelera/total`)).total);
    }
  }
}
