import { toast } from 'sonner'
import { nombreApp } from '@/nucleo/marca'

/** Cada cuánto se revisa si se publicó otra versión con la aplicación abierta */
const REVISAR_CADA_MS = 30 * 60_000

/** El archivo principal de un index.html ("/assets/index-ABCD1234.js"): cambia con cada versión publicada */
export const scriptPrincipal = (html: string): string | null =>
  /<script[^>]*\ssrc="([^"]+\.js)"/.exec(html)?.[1] ?? null

let avisado = false

function avisarVersionNueva() {
  if (avisado) return
  avisado = true
  toast.info(`Hay una versión nueva de ${nombreApp()}`, {
    duration: Number.POSITIVE_INFINITY,
    action: { label: 'Actualizar', onClick: () => window.location.reload() },
  })
}

/**
 * La aplicación instalable: registra el service worker (public/sw.js: abre rápido, funciona sin red y muestra las
 * notificaciones) y avisa cuando se publicó otra versión con la pestaña abierta. En desarrollo no se registra, para
 * no guardar archivos que cambian a cada rato.
 */
export async function registrarServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const enUso = scriptPrincipal(document.documentElement.outerHTML)
  try {
    const habiaControlador = !!navigator.serviceWorker.controller
    const registro = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (habiaControlador) avisarVersionNueva()
    })
    const revisar = async () => {
      void registro.update().catch(() => undefined)
      const pagina = await fetch('/index.html', { cache: 'no-store' }).catch(() => null)
      const publicada = pagina?.ok ? scriptPrincipal(await pagina.text()) : null
      if (enUso && publicada && publicada !== enUso) avisarVersionNueva()
    }
    window.setInterval(() => void revisar(), REVISAR_CADA_MS)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void revisar()
    })
  } catch (error) {
    console.warn('No se pudo registrar el service worker', error)
  }
}
