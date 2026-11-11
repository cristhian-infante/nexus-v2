import { Injectable, Pipe, PipeTransform, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

/**
 * El nombre del sistema que ve el usuario. Sale de APP_NOMBRE en el backend (GET /api/publico/marca) y se
 * fija al arrancar, antes de mostrar nada: renombrar es solo cambiar esa variable y reiniciar.
 */
let nombre = 'Nexus';
const ESLOGAN = 'Equipos, actas, mesa de ayuda y solicitudes de TI del grupo Oceano, en un solo lugar.';
let eslogan = ESLOGAN;

export function nombreApp(): string {
  return nombre;
}

/** La frase que acompaña al nombre (APP_ESLOGAN): pantalla de ingreso y descripción de la página */
export function esloganApp(): string {
  return eslogan;
}

export function fijarEsloganApp(valor: string | null | undefined): void {
  eslogan = valor?.trim() || ESLOGAN;
  document.querySelector('meta[name="description"]')?.setAttribute('content', eslogan);
}

export function fijarNombreApp(valor: string | null | undefined): void {
  nombre = valor?.trim() || 'Nexus';
  document.title = nombre;
  document
    .querySelector('meta[name="apple-mobile-web-app-title"]')
    ?.setAttribute('content', nombre);
}

/** Pide el nombre al backend; si no responde, sigue con "Nexus" (no impide entrar) */
export async function cargarNombreApp(apiUrl: string): Promise<void> {
  try {
    const respuesta = await fetch(`${apiUrl}/api/publico/marca`, { cache: 'no-store' });
    if (respuesta.ok) {
      const marca = (await respuesta.json()) as { nombre?: string; eslogan?: string };
      fijarNombreApp(marca.nombre);
      fijarEsloganApp(marca.eslogan);
    }
  } catch {
    fijarNombreApp(null);
  }
}

/** Los textos fijos (ayuda, novedades, títulos de pantalla) dicen "Nexus": se muestran con el nombre configurado */
export function conMarca(texto: string): string {
  return nombre === 'Nexus' ? texto : texto.replace(/\bNexus\b/g, nombre);
}

/** {{ texto | marca }}: el texto con el nombre configurado en vez de "Nexus" */
@Pipe({ name: 'marca' })
export class MarcaPipe implements PipeTransform {
  transform(texto: string | null | undefined): string {
    return texto ? conMarca(texto) : '';
  }
}

/** El título de cada pantalla ("Equipos · Nexus") con el nombre configurado */
@Injectable()
export class TituloConMarca extends TitleStrategy {
  private readonly titulo = inject(Title);

  override updateTitle(estado: RouterStateSnapshot): void {
    this.titulo.setTitle(conMarca(this.buildTitle(estado) ?? nombreApp()));
  }
}
