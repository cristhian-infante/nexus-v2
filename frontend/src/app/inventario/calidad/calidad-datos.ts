import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight, lucideCircleCheck, lucideTriangleAlert } from '@ng-icons/lucide';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ListadoServidor } from '../../compartido/listado';
import { Indicador } from '../../compartido/indicador';
import { OrdenColumna } from '../../compartido/orden-columna';
import { Paginacion } from '../../compartido/paginacion';
import { ApiService, Pagina } from '../../nucleo/api.service';
import { avisos } from '../../nucleo/avisos';

interface EquipoResumido {
  id: number;
  etiqueta: string;
  estado: string;
}

interface ResumenCalidad {
  macs: number;
  series: { serie: string; equipos: EquipoResumido[] }[];
  licencias: { id: number; nombre: string; tipo: string; instalaciones: number; puestos: number; exceso: number }[];
  totalSinActa: number;
  software: { tipo: string; registros: { id: number; nombre: string; version: string | null }[] }[];
  diasParaFirmar: number;
}

interface SinActaFirmada {
  id: number;
  equipo: string;
  persona: string | null;
  fechaAsignacion: string;
  acta: string | null;
  codigoActa: string | null;
}

const ESTADO_ACTA: Record<string, string> = {
  PENDIENTE: 'Acta pendiente de firma',
  RECHAZADO: 'Acta rechazada',
};

/** Datos del inventario mal cargados (como v1): cada caso enlaza a donde se corrige. */
@Component({
  selector: 'nx-calidad-datos',
  imports: [RouterLink, DatePipe, NgTemplateOutlet, NgIcon, HlmInputImports, HlmTableImports, Indicador, Paginacion, OrdenColumna],
  providers: [provideIcons({ lucideChevronRight, lucideCircleCheck, lucideTriangleAlert })],
  templateUrl: './calidad-datos.html',
})
export class CalidadDatos implements OnInit {
  private readonly http = inject(ApiService);

  readonly datos = signal<ResumenCalidad | null>(null);
  readonly sinActa = new ListadoServidor<SinActaFirmada>((busqueda, pagina, orden) =>
    this.http.get<Pagina<SinActaFirmada>>('/api/inventario/calidad-datos/sin-acta', { busqueda, pagina, orden }),
  );

  readonly resumen = computed(() => {
    const datos = this.datos();
    if (!datos) {
      return [];
    }

    return [
      { id: 'macs', titulo: 'MAC', total: datos.macs },
      { id: 'series', titulo: 'Series repetidas', total: datos.series.length },
      { id: 'licencias', titulo: 'Licencias excedidas', total: datos.licencias.length },
      { id: 'actas', titulo: 'Sin acta firmada', total: datos.totalSinActa },
      { id: 'software', titulo: 'Software duplicado', total: datos.software.length },
    ];
  });

  async ngOnInit(): Promise<void> {
    try {
      this.datos.set(await this.http.get<ResumenCalidad>('/api/inventario/calidad-datos'));
      await this.sinActa.cargar(1);
    } catch (error) {
      avisos.error(error);
    }
  }

  textoActa(fila: SinActaFirmada): string {
    return fila.acta ? `${ESTADO_ACTA[fila.acta] ?? fila.acta} · ${fila.codigoActa}` : 'Sin acta';
  }

  irA(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  }
}
