import { getRouteApi } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { urlApi } from '@/nucleo/api'
import { INICIAR_SESION } from '@/nucleo/sesion'
import { nombreApp } from '@/nucleo/marca'

const ruta = getRouteApi('/ingresar')

/** Portada de ingreso: el login es con Microsoft, en el servidor. */
export function Ingresar() {
  const { motivo } = ruta.useSearch()

  return (
    <main className="grid min-h-dvh place-items-center bg-muted/40 p-6">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-8 text-center shadow-xs">
        <h1 className="text-2xl font-bold tracking-tight text-balance">{nombreApp()}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Nueva versión en construcción</p>
        {motivo && (
          <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-pretty text-destructive">
            {motivo}
          </p>
        )}
        <Button asChild className="mt-6 w-full">
          <a href={urlApi(INICIAR_SESION)}>Ingresar con Microsoft</a>
        </Button>
      </div>
    </main>
  )
}
