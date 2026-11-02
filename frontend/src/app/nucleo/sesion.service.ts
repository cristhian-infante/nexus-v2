import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CONFIGURACION } from './configuracion';

/** Lo que responde GET /api/yo: el usuario de Nexus que corresponde a la cuenta de Microsoft. */
export interface UsuarioAutenticado {
  id: number;
  nombre: string;
  correo: string | null;
  roles: string[];
  permisos: string[];
}

/** Copia del último usuario, para abrir la aplicación sin conexión (el técnico en campo) */
const USUARIO_SIN_CONEXION = 'nexus.usuario';

/**
 * Usuario que entró y sus permisos (Spatie, los mismos de v1): arma el menú y los botones. Sin conexión se usa
 * la copia del último usuario que entró en este dispositivo (solo para mostrar la aplicación: los datos los
 * sigue cuidando el servidor) hasta que se cierre la sesión.
 */
@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly http = inject(HttpClient);
  private readonly configuracion = inject(CONFIGURACION);

  private readonly usuarioActual = signal<UsuarioAutenticado | null>(null);

  readonly usuario = this.usuarioActual.asReadonly();
  private readonly permisos = computed(() => new Set(this.usuarioActual()?.permisos ?? []));

  async cargar(): Promise<UsuarioAutenticado> {
    let usuario: UsuarioAutenticado;
    try {
      usuario = await firstValueFrom(this.http.get<UsuarioAutenticado>(`${this.configuracion.apiUrl}/api/yo`));
      guardar(usuario);
    } catch (error) {
      const copia = error instanceof HttpErrorResponse && error.status === 0 ? leer() : null;
      if (!copia) {
        throw error;
      }
      usuario = copia;
    }
    this.usuarioActual.set(usuario);

    return usuario;
  }

  /** Al cerrar sesión: no queda la copia para abrir la aplicación sin conexión */
  olvidar(): void {
    try {
      localStorage.removeItem(USUARIO_SIN_CONEXION);
    } catch {
      // Sin almacenamiento: no hay copia
    }
  }

  /** Igual que can() de v1: sin permiso indicado, cualquiera con sesión puede. */
  puede(permiso?: string | null): boolean {
    return !permiso || this.permisos().has(permiso);
  }
}

function guardar(usuario: UsuarioAutenticado): void {
  try {
    localStorage.setItem(USUARIO_SIN_CONEXION, JSON.stringify(usuario));
  } catch {
    // Sin almacenamiento: sin conexión no se podrá abrir
  }
}

function leer(): UsuarioAutenticado | null {
  try {
    const copia = JSON.parse(localStorage.getItem(USUARIO_SIN_CONEXION) ?? 'null') as UsuarioAutenticado | null;
    return copia && typeof copia.id === 'number' ? copia : null;
  } catch {
    return null;
  }
}
