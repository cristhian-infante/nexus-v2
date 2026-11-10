import { toast } from '@spartan-ng/brain/sonner';
import { ErrorApi } from './api.service';

/** Mensajes emergentes (como los toast de v1). */
export const avisos = {
  exito: (mensaje: string) => toast.success(mensaje),
  info: (mensaje: string) => toast.info(mensaje),
  /** Un texto se muestra tal cual; un error del servidor, con su mensaje */
  error: (error: unknown) =>
    toast.error(typeof error === 'string' ? error : ErrorApi.desde(error).message),
};
