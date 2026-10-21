import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { crearConfiguracionApp } from './app/app.config';
import { crearMsal } from './app/nucleo/autenticacion';
import { cargarConfiguracion } from './app/nucleo/configuracion';

/** Antes de arrancar: se lee config.json y se inicializa MSAL (lo necesitan los providers). */
async function iniciar(): Promise<void> {
  const configuracion = await cargarConfiguracion();
  const msal = await crearMsal(configuracion);

  await bootstrapApplication(App, crearConfiguracionApp(configuracion, msal));
}

iniciar().catch((error) => console.error(error));
