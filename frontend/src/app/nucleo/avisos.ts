import { toast } from '@spartan-ng/brain/sonner';
import { ErrorApi } from './api.service';

/** Mensajes emergentes (como los toast de v1). */
export const avisos = {
  exito: (mensaje: string) => toast.success(mensaje),
  info: (mensaje: string) => toast.info(mensaje),
  error: (error: unknown) => toast.error(ErrorApi.desde(error).message),
};
