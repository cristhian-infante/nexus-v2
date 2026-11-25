import { Component, Injectable, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCirclePlay } from '@ng-icons/lucide';
import { conMarca } from '../nucleo/marca';

/** Un paso: el elemento que se resalta (un selector; sin él, una burbuja al centro) y qué decir */
export interface PasoRecorrido {
  elemento?: string;
  titulo: string;
  texto: string;
  lado?: 'top' | 'bottom' | 'left' | 'right';
}

/** Un recorrido guiado ("Muéstrame cómo") por una pantalla real de Nexus */
export interface Recorrido {
  titulo: string;
  /** Pantalla donde se hace: si el usuario está en otra, se lo lleva primero */
  ruta: string;
  pasos: PasoRecorrido[];
}

/**
 * Los recorridos guiados. Los elementos se marcan en las pantallas con data-recorrido="..." (o se usa su id); si un paso
 * no aplica a quien lo ve (el elemento no está, p. ej. por permisos), se salta.
 */
export const RECORRIDOS: Record<string, Recorrido> = {
  'crear-ticket': {
    titulo: 'Crear un ticket',
    ruta: '/soporte/tickets/nuevo',
    pasos: [
      {
        titulo: 'Reporta un problema a TI',
        texto:
          'Te mostramos cómo llenar el ticket en 6 pasos. Puedes salir cuando quieras con la X o la tecla Esc.',
      },
      {
        elemento: '[data-recorrido="ticket-que"]',
        titulo: '1. ¿Con qué necesitas ayuda?',
        texto:
          'Elige el tipo (Soporte técnico, o SIGA y Apps) y luego la categoría que mejor describe tu problema.',
        lado: 'bottom',
      },
      {
        elemento: '#titulo',
        titulo: '2. Título',
        texto:
          'Una frase corta: qué falla y dónde. Ej.: "La impresora del segundo piso no imprime".',
      },
      {
        elemento: '#descripcion',
        titulo: '3. Descripción',
        texto:
          'Cuéntanos qué pasa, desde cuándo y si sale algún mensaje de error. Puedes pegar capturas con Ctrl+V.',
      },
      {
        elemento: '[data-recorrido="ticket-sede"]',
        titulo: '4. Tu sede',
        texto: 'Dónde estás: así le llega al técnico de tu zona.',
      },
      {
        elemento: '[data-recorrido="ticket-adjuntos"]',
        titulo: '5. Adjuntos (opcional)',
        texto: 'Fotos o capturas del problema ayudan a resolverlo más rápido.',
      },
      {
        elemento: '[data-recorrido="ticket-enviar"]',
        titulo: '6. Enviar',
        texto:
          'Listo: TI lo recibe al instante y te avisaremos por la campana, el correo y Teams cuando te respondan.',
        lado: 'top',
      },
    ],
  },
  'bandeja-tickets': {
    titulo: 'Seguir mis tickets',
    ruta: '/soporte/tickets',
    pasos: [
      {
        elemento: '[data-recorrido="tickets-tarjetas"]',
        titulo: 'Tus tickets, por estado',
        texto:
          'Cada tarjeta filtra la lista: los que están en atención, los que esperan tu confirmación y los cerrados. Haz clic en una para verlos.',
        lado: 'bottom',
      },
      {
        elemento: '[data-recorrido="tickets-info"]',
        titulo: '¿Qué muestra cada tarjeta?',
        texto: 'Toca la "i" de cualquier tarjeta y te explica qué tickets cuenta.',
        lado: 'left',
      },
      {
        elemento: '[data-recorrido="tickets-buscar"]',
        titulo: 'Buscar',
        texto: 'Escribe el código (TIC-12) o parte del título para encontrar un ticket.',
      },
      {
        elemento: '[data-recorrido="tickets-lista"]',
        titulo: 'Tus tickets',
        texto:
          'Abre un ticket para conversar con TI. Si TI te escribe, el ticket queda esperando tu respuesta: respóndele ahí mismo.',
        lado: 'top',
      },
      {
        elemento: '[data-recorrido="tickets-nuevo"]',
        titulo: 'Nuevo ticket',
        texto: 'Cuando tengas un problema nuevo, repórtalo desde aquí.',
        lado: 'left',
      },
    ],
  },
  'nueva-solicitud': {
    titulo: 'Pedir accesos o equipos',
    ruta: '/soporte/solicitudes/nueva',
    pasos: [
      {
        elemento: '[data-recorrido="solicitud-pasos"]',
        titulo: 'En tres pasos',
        texto:
          'Para quién es, qué necesita y revisar antes de enviar. Lo que escribes queda guardado en este dispositivo: puedes seguir después.',
        lado: 'bottom',
      },
      {
        elemento: '[data-recorrido="solicitud-para-quien"]',
        titulo: '1. ¿Para quién es?',
        texto:
          'Para ti, o para alguien que ingresa (con su nombre, fecha de ingreso, cargo y área).',
        lado: 'bottom',
      },
      {
        elemento: '[data-recorrido="solicitud-area"]',
        titulo: 'El área',
        texto:
          'Aprueba tu gerente según RR.HH. (y antes el primer filtro del área, si tiene). Debajo verás sus nombres.',
      },
      {
        elemento: '[data-recorrido="solicitud-siguiente"]',
        titulo: 'Siguiente',
        texto:
          'Pasa a "¿Qué necesita?": activa solo lo que pides (correo, SIGA, SAP, IA o equipos). Al final revisas todo y pulsas "Enviar solicitud".',
        lado: 'top',
      },
    ],
  },
  'asignar-equipo': {
    titulo: 'Asignar un equipo',
    ruta: '/inventario/asignaciones/nueva',
    pasos: [
      {
        elemento: '[data-recorrido="asignar-pasos"]',
        titulo: 'En tres pasos',
        texto:
          'El equipo y la persona, los datos de la entrega y revisar antes de asignar. Lo escrito queda como borrador en este dispositivo.',
        lado: 'bottom',
      },
      {
        elemento: '[data-recorrido="asignar-equipo"]',
        titulo: '1. El equipo',
        texto: 'Busca el equipo por su etiqueta o número de serie, o escanea su QR.',
        lado: 'bottom',
      },
      {
        elemento: '[data-recorrido="asignar-persona"]',
        titulo: 'La persona',
        texto: 'Búscala por DNI o nombre. Solo salen las personas activas.',
        lado: 'bottom',
      },
      {
        elemento: '[data-recorrido="asignar-siguiente"]',
        titulo: 'Siguiente',
        texto:
          'Pasa a los datos de la entrega (condición, fecha, tipo, accesorios, checklist y fotos). Al final revisas todo y pulsas "Asignar equipo": se genera el acta para que la persona la firme.',
        lado: 'top',
      },
    ],
  },
};

/** Lanza un recorrido guiado (driver.js, cargado solo cuando se usa) */
@Injectable({ providedIn: 'root' })
export class RecorridosService {
  private readonly router = inject(Router);

  existe(id: string | undefined): boolean {
    return !!id && id in RECORRIDOS;
  }

  async iniciar(id: string): Promise<void> {
    const recorrido = RECORRIDOS[id];
    if (!recorrido) {
      return;
    }
    if (this.router.url.split('?')[0] !== recorrido.ruta) {
      await this.router.navigateByUrl(recorrido.ruta);
    }
    // La pantalla carga sus datos: se espera a que aparezca el primer elemento (hasta 4 s)
    const primero = recorrido.pasos.find((p) => p.elemento)?.elemento;
    for (let i = 0; primero && i < 40 && !document.querySelector(primero); i++) {
      await new Promise((listo) => setTimeout(listo, 100));
    }

    const { driver } = await import('driver.js');
    // El elemento visible (la bandeja tiene una lista para el celular y una tabla para la computadora); el que no está, se salta
    const visible = (selector: string): Element | undefined =>
      Array.from(document.querySelectorAll(selector)).find(
        (e) => (e as HTMLElement).offsetParent !== null || e.getClientRects().length > 0,
      );
    const pasos = recorrido.pasos
      .map((p) => ({ ...p, nodo: p.elemento ? visible(p.elemento) : undefined }))
      .filter((p) => !p.elemento || p.nodo);
    driver({
      showProgress: true,
      progressText: '{{current}} de {{total}}',
      nextBtnText: 'Siguiente',
      prevBtnText: 'Atrás',
      doneBtnText: 'Entendido',
      popoverClass: 'nx-recorrido',
      stagePadding: 6,
      stageRadius: 10,
      steps: pasos.map((p) => ({
        element: p.nodo,
        popover: {
          title: conMarca(p.titulo),
          description: conMarca(p.texto),
          side: p.lado ?? 'bottom',
          align: 'start' as const,
        },
      })),
    }).drive();
  }
}

/** Botón "Muéstrame cómo": lanza el recorrido guiado de la pantalla */
@Component({
  selector: 'nx-boton-recorrido',
  imports: [NgIcon],
  providers: [provideIcons({ lucideCirclePlay })],
  template: `
    <button
      type="button"
      class="inline-flex w-fit items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-3 py-1.5 text-sm font-medium text-primary transition hover:bg-primary/10"
      (click)="recorridos.iniciar(recorrido())"
    >
      <ng-icon name="lucideCirclePlay" size="16" /> {{ texto() }}
    </button>
  `,
})
export class BotonRecorrido {
  protected readonly recorridos = inject(RecorridosService);
  readonly recorrido = input.required<string>();
  readonly texto = input('Muéstrame cómo');
}
