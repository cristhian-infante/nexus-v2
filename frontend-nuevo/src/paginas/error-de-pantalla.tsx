import { useEffect, useState } from 'react'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorApi, urlApi } from '@/nucleo/api'
import { nombreApp } from '@/nucleo/marca'
import { DibujoRobot } from './dibujo-robot'

/** Sin conexión, o el servidor se está reiniciando (lo dice el proxy que está delante) */
const SIN_SERVIDOR = [0, 502, 503, 504]
const CADA_SEGUNDOS = 5

/** Cuando una pantalla no se puede mostrar: si es el servidor, espera a que vuelva; si no, lo dice ahí mismo */
export function ErrorDePantalla({ error }: { error: unknown }) {
  if (error instanceof ErrorApi && SIN_SERVIDOR.includes(error.estado)) {
    return <SinServidor estado={error.estado} />
  }
  return (
    <div role="alert" className="grid min-h-[70dvh] place-items-center p-6">
      <div className="flex max-w-md flex-col items-center text-center">
        <TriangleAlert className="size-8 text-destructive" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold text-balance">Esta pantalla no se pudo abrir</h1>
        <p className="mt-2 text-sm text-pretty text-muted-foreground">
          {error instanceof ErrorApi
            ? error.message
            : 'Vuelve a cargarla. Si sigue igual, avisa a TI y cuéntale qué estabas haciendo.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={() => location.reload()}>Volver a cargar</Button>
          <Button variant="outline" asChild>
            <a href="/">Ir al inicio</a>
          </Button>
        </div>
      </div>
    </div>
  )
}

/** El servidor no responde: pregunta cada pocos segundos y, cuando vuelve, abre la misma página */
export function SinServidor({
  estado,
  recargar = () => location.reload(),
}: {
  estado: number
  recargar?: () => void
}) {
  const [segundos, setSegundos] = useState(CADA_SEGUNDOS)
  const [probando, setProbando] = useState(false)

  useEffect(() => {
    if (probando) return
    const reloj = setTimeout(
      () => (segundos > 1 ? setSegundos(segundos - 1) : setProbando(true)),
      1000,
    )
    return () => clearTimeout(reloj)
  }, [segundos, probando])

  useEffect(() => {
    if (!probando) return
    let vigente = true
    fetch(urlApi('/api/publico/marca'), { cache: 'no-store' })
      .then((r) => r.ok)
      .catch(() => false)
      .then((volvio) => {
        if (!vigente) return
        if (volvio) return recargar()
        setSegundos(CADA_SEGUNDOS)
        setProbando(false)
      })
    return () => {
      vigente = false
    }
  }, [probando, recargar])

  const sinConexion = estado === 0
  useEffect(() => {
    document.title = sinConexion ? 'Sin conexión' : 'Volvemos en un momento'
  }, [sinConexion])

  return (
    // Siempre oscura, como la portada de ingreso: el dibujo está hecho para este fondo
    <main className="grid min-h-dvh place-items-center bg-[#0A1628] px-6 py-8 text-[#EAF3FA] sm:px-10">
      <div className="grid w-full max-w-5xl items-center gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="mx-auto w-full max-w-md text-center lg:mx-0 lg:text-left">
          <img
            src="/images/marca/logo-horizontal-blanco.png"
            alt={nombreApp()}
            className="mx-auto h-9 w-auto lg:mx-0"
          />
          <h1 className="mt-8 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {sinConexion ? 'No hay conexión con el servidor' : 'Volvemos en un momento'}
          </h1>
          <p className="mt-4 text-pretty text-[#A9BED0]">
            {sinConexion
              ? 'Revisa tu internet o la red de la empresa. Esta página se abrirá sola cuando vuelva la conexión.'
              : `${nombreApp()} se está actualizando. No tienes que hacer nada: esta página se abrirá sola cuando esté listo.`}
          </p>
          <button
            type="button"
            disabled={probando}
            onClick={() => setProbando(true)}
            className="mt-8 inline-flex h-12 items-center justify-center gap-3 rounded-lg bg-white px-6 font-medium text-[#0A1628] transition-[background-color,scale] hover:bg-[#DDF1F7] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5FD0E3] active:scale-[0.98] disabled:opacity-80"
          >
            <RefreshCw
              className={probando ? 'size-4 motion-safe:animate-spin' : 'size-4'}
              aria-hidden
            />
            {probando ? 'Probando…' : 'Probar ahora'}
          </button>
          <p className="mt-4 text-sm text-[#A9BED0] tabular-nums">
            {probando ? 'Buscando el servidor' : `Se vuelve a probar en ${segundos} s`}
            {estado > 0 && ` · código ${estado}`}
          </p>
        </div>
        <DibujoRobot className="-order-1 mx-auto h-auto max-h-[38dvh] w-full lg:order-none lg:max-h-[70dvh]" />
      </div>
    </main>
  )
}
