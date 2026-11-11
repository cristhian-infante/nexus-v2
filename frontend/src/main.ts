import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { crearConfiguracionApp } from './app/app.config';
import { cargarConfiguracion } from './app/nucleo/configuracion';
import { cargarNombreApp } from './app/nucleo/marca';

/** Antes de arrancar se lee config.json (lo necesitan los providers) y el nombre del sistema (APP_NOMBRE). */
async function iniciar(): Promise<void> {
  const configuracion = await cargarConfiguracion();
  await cargarNombreApp(configuracion.apiUrl);
  await bootstrapApplication(App, crearConfiguracionApp(configuracion));
}

iniciar().catch((error) => console.error(error));
