import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CONFIGURACION } from './configuracion';

/** Una página de un listado (Pagina de la API). */
export interface Pagina<T> {
  datos: T[];
  pagina: number;
  porPagina: number;
  total: number;
  ultimaPagina: number;
}

/**
 * Error de la API. En validaciones (422) trae el mensaje de cada campo, con el mismo formato que
 * usaba Laravel: {message, errors: {campo: [mensajes]}}.
 */
export class ErrorApi extends Error {
  constructor(
    readonly estado: number,
    mensaje: string,
    readonly errores: Record<string, string> = {},
    /** El cuerpo completo de la respuesta, por si trae datos además del mensaje */
    readonly cuerpo: Record<string, unknown> = {},
  ) {
    super(mensaje);
  }

  /** El aviso cuando el servidor no explica el error: con el código, para saber qué pasó */
  static sinExplicacion(estado: number): string {
    switch (estado) {
      case 0:
        return 'No se pudo conectar con el servidor.';
      case 403:
        return 'No tienes permiso para esta acción.';
      case 404:
        return 'El servidor no reconoce esta acción (404). Si se acaba de publicar una versión, falta actualizar el backend.';
      case 413:
        return 'El archivo es demasiado grande para el servidor (413).';
      case 502:
      case 503:
        return `Nexus se está actualizando (${estado}). Espera unos segundos y vuelve a intentarlo.`;
      default:
        return estado >= 500
          ? `Ocurrió un error en el servidor (${estado}). Inténtalo de nuevo; si sigue, avisa a TI.`
          : `Ocurrió un error inesperado (${estado}).`;
    }
  }

  static desde(error: unknown): ErrorApi {
    if (error instanceof ErrorApi) {
      return error;
    }

    if (error instanceof HttpErrorResponse) {
      const cuerpo = error.error ?? {};
      const errores: Record<string, string> = {};
      for (const [campo, mensajes] of Object.entries((cuerpo.errors ?? {}) as Record<string, string[]>)) {
        errores[campo] = mensajes[0];
      }

      const mensaje = cuerpo.message ?? ErrorApi.sinExplicacion(error.status);

      return new ErrorApi(error.status, mensaje, errores, typeof cuerpo === 'object' ? cuerpo : {});
    }

    return new ErrorApi(0, 'Ocurrió un error inesperado.');
  }
}

type Parametros = Record<string, string | number | boolean | null | undefined>;

/** Pedidos a la API de Nexus (el token de Microsoft lo agrega el interceptor de MSAL). */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(CONFIGURACION).apiUrl;

  get<T>(ruta: string, parametros: Parametros = {}): Promise<T> {
    return this.pedir(this.http.get<T>(this.base + ruta, { params: this.params(parametros) }));
  }

  post<T>(ruta: string, cuerpo: unknown = {}): Promise<T> {
    return this.pedir(this.http.post<T>(this.base + ruta, cuerpo));
  }

  put<T>(ruta: string, cuerpo: unknown): Promise<T> {
    return this.pedir(this.http.put<T>(this.base + ruta, cuerpo));
  }

  patch<T>(ruta: string, cuerpo: unknown = {}): Promise<T> {
    return this.pedir(this.http.patch<T>(this.base + ruta, cuerpo));
  }

  delete<T = void>(ruta: string): Promise<T> {
    return this.pedir(this.http.delete<T>(this.base + ruta));
  }

  private async pedir<T>(pedido: import('rxjs').Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(pedido);
    } catch (error) {
      throw ErrorApi.desde(error);
    }
  }

  private params(parametros: Parametros): HttpParams {
    let params = new HttpParams();
    for (const [clave, valor] of Object.entries(parametros)) {
      if (valor !== null && valor !== undefined && valor !== '') {
        params = params.set(clave, String(valor));
      }
    }

    return params;
  }
}
