import { toast } from '@spartan-ng/brain/sonner';
import { ErrorApi } from './api.service';

/** Mensajes emergentes (como los toast de v1). */
export const avisos = {
  exito: (mensaje: string) => toast.success(mensaje),
  info: (mensaje: string) => toast.info(mensaje),
  /** Éxito con un botón para seguir (se queda más tiempo para alcanzar a pulsarlo) */
  exitoConAccion: (mensaje: string, boton: string, alPulsar: () => void) =>
    toast.success(mensaje, {
      duration: 12000,
      action: { label: boton, onClick: () => alPulsar() },
    }),
  /** Un texto se muestra tal cual; un error del servidor, con su mensaje */
  error: (error: unknown) =>
    toast.error(typeof error === 'string' ? error : ErrorApi.desde(error).message),
};
