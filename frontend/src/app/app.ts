import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HlmToaster } from '@spartan-ng/helm/sonner';
import { Confirmacion } from './compartido/confirmacion';
import { aplicarApariencia } from './nucleo/apariencia';
import { AvisoMantenimiento, enMantenimiento } from './nucleo/mantenimiento';
import { ServiceWorkerNexus } from './nucleo/service-worker';

@Component({
  imports: [RouterOutlet, HlmToaster, Confirmacion, AvisoMantenimiento],
  selector: 'app-root',
  template: `<router-outlet /><hlm-toaster richColors [position]="posicionAvisos" /><nx-confirmacion />
    @if (enMantenimiento()) {
      <nx-mantenimiento />
    }`,
})
export class App {
  protected readonly enMantenimiento = enMantenimiento;

  /** En el celular los avisos salen arriba al centro, como en las apps; en la computadora, en la esquina */
  protected readonly posicionAvisos = window.matchMedia?.('(max-width: 767px)').matches ? 'top-center' : 'top-right';

  constructor() {
    aplicarApariencia();

    // Aplicación instalable: abre rápido, funciona sin red y recibe notificaciones push
    void inject(ServiceWorkerNexus).registrar();

    // Al volver con Atrás (por ejemplo, tras cerrar sesión) el navegador puede mostrar la página
    // guardada en memoria sin preguntar al servidor: se recarga para que la sesión se vuelva a revisar
    window.addEventListener('pageshow', (evento) => {
      if (evento.persisted) {
        window.location.reload();
      }
    });
  }
}
