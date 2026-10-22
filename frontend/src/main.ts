import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { crearConfiguracionApp } from './app/app.config';
import { cargarConfiguracion } from './app/nucleo/configuracion';

/** Antes de arrancar se lee config.json (lo necesitan los providers). */
async function iniciar(): Promise<void> {
  await bootstrapApplication(App, crearConfiguracionApp(await cargarConfiguracion()));
}

iniciar().catch((error) => console.error(error));
