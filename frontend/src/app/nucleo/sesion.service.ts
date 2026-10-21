import { HttpClient } from '@angular/common/http';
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

/** Usuario que entró y sus permisos (Spatie, los mismos de v1): arma el menú y los botones. */
@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly http = inject(HttpClient);
  private readonly configuracion = inject(CONFIGURACION);

  private readonly usuarioActual = signal<UsuarioAutenticado | null>(null);

  readonly usuario = this.usuarioActual.asReadonly();
  private readonly permisos = computed(() => new Set(this.usuarioActual()?.permisos ?? []));

  async cargar(): Promise<UsuarioAutenticado> {
    const usuario = await firstValueFrom(this.http.get<UsuarioAutenticado>(`${this.configuracion.apiUrl}/api/yo`));
    this.usuarioActual.set(usuario);

    return usuario;
  }

  /** Igual que can() de v1: sin permiso indicado, cualquiera con sesión puede. */
  puede(permiso?: string | null): boolean {
    return !permiso || this.permisos().has(permiso);
  }
}
