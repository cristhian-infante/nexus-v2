import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { ChevronDown, CircleCheck } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { usePantallaAncha } from '@/compartido/pantalla'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import {
  API_CALIDAD,
  REVISIONES,
  type BusquedaCalidad,
  type ClaveRevision,
  type ResumenCalidad,
  type SugerenciasUbicacion,
} from './modelo'
import { CLAVE_CALIDAD } from './guardar'
import { FilasDeRevision } from './revisiones'
import { SinActaFirmada } from './sin-acta'
import { FijosSinUbicacion } from './ubicaciones'

const ruta = getRouteApi('/con-sesion/inventario/calidad-datos')

const PUNTOS = { Urgente: 'bg-destructive', Corregir: 'bg-amber-500', Completar: 'bg-sky-500' }

/** Inventario › Calidad de datos: las revisiones por urgencia y, al lado, lo que falta de la elegida para corregirlo */
export function CalidadDeDatos() {
  useTituloDePantalla('Calidad de datos')
  const busqueda = ruta.useSearch() as BusquedaCalidad
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const buscador = useRef<HTMLInputElement>(null)
  const [conAlDia, setConAlDia] = useState(false)

  const resumen = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'resumen'],
    queryFn: () => api.get<ResumenCalidad>(API_CALIDAD, { completo: true }),
  })
  const ubicaciones = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'ubicaciones'],
    queryFn: () => api.get<SugerenciasUbicacion>('/api/inventario/ubicaciones/sugerencias'),
  })

  const r = resumen.data
  const totales = REVISIONES.map((x) => ({ ...x, n: r ? x.total(r, ubicaciones.data) : 0 }))
  const pendientes = totales.filter((x) => x.n > 0)
  // Mientras cargan las ubicaciones (o si fallan) no se puede decir que estén al día
  const alDia = totales.filter((x) => x.n === 0 && (x.id !== 'ubicaciones' || ubicaciones.data))
  // En pantalla ancha se abre la primera pendiente; en el celular, primero la lista
  const elegida = totales.find((x) => x.id === (busqueda.r ?? (ancha ? pendientes[0]?.id : null)))

  const abrir = (id: ClaveRevision | undefined) =>
    navigate({ search: (p) => ({ ver: (p as { ver?: string }).ver, r: id }), resetScroll: false })
  const cambiar = (cambios: Partial<BusquedaCalidad>, reemplazar = false) =>
    navigate({ search: (p) => ({ ...p, ...cambios }), replace: reemplazar, resetScroll: false })

  const boton = (x: (typeof totales)[number]) => (
    <li key={x.id}>
      <button
        type="button"
        aria-current={elegida?.id === x.id ? 'page' : undefined}
        onClick={() => void abrir(x.id)}
        className={cn(
          'flex min-h-10 w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors',
          elegida?.id === x.id ? 'bg-accent font-medium' : 'hover:bg-muted/60',
        )}
      >
        <span className="min-w-0 flex-1">{x.titulo}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {x.n > 0 ? x.n : <CircleCheck className="size-4 text-emerald-600" aria-label="Al día" />}
        </span>
      </button>
    </li>
  )

  const detalle = r && elegida && (
    <div key={elegida.id} className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b p-4 pr-12 lg:pr-4">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-semibold">
            {elegida.titulo}{' '}
            <span className="font-normal text-muted-foreground tabular-nums">{elegida.n}</span>
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">{elegida.detalle}</p>
        </div>
        {elegida.n > 0 && (
          <Buscador
            ref={buscador}
            etiqueta={`Buscar en ${elegida.titulo}`}
            ejemplo="Buscar"
            valor={busqueda.q ?? ''}
            alCambiar={(q) => void cambiar({ q: q || undefined, pagina: undefined }, true)}
          />
        )}
      </header>
      {/* relative: los campos ocultos de cada fila quedan dentro y no alargan la página */}
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        {elegida.id === 'actas' ? (
          <SinActaFirmada
            buscado={busqueda.q}
            pagina={busqueda.pagina ?? 1}
            irAPagina={(p) => void cambiar({ pagina: p > 1 ? p : undefined })}
          />
        ) : elegida.id === 'ubicaciones' ? (
          ubicaciones.data ? (
            <FijosSinUbicacion datos={ubicaciones.data} buscado={busqueda.q} />
          ) : (
            <p className="p-6 text-sm text-muted-foreground">
              {ubicaciones.isError ? ErrorApi.desde(ubicaciones.error).message : 'Cargando…'}
            </p>
          )
        ) : (
          <FilasDeRevision revision={elegida.id} r={r} buscado={busqueda.q} />
        )}
      </div>
    </div>
  )

  return (
    <div className="grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))] lg:grid-cols-[17rem_minmax(0,1fr)]">
      <section
        aria-label="Revisiones"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <header className="border-b p-4">
          <h1 className="text-lg font-semibold tracking-tight">Calidad de datos</h1>
          <p className="text-xs text-pretty text-muted-foreground tabular-nums">
            {r
              ? `${pendientes.length} revisiones con pendientes · ${alDia.length} al día`
              : 'Revisando el inventario…'}
          </p>
        </header>
        <nav aria-label="Revisiones" className="min-h-0 flex-1 overflow-y-auto p-2">
          {resumen.isError ? (
            <p role="alert" className="p-2 text-sm text-muted-foreground">
              {ErrorApi.desde(resumen.error).message}
            </p>
          ) : !r ? (
            <div className="flex flex-col gap-2 p-2">
              {Array.from({ length: 9 }, (_, i) => (
                <Skeleton key={i} className="h-7 w-full" />
              ))}
            </div>
          ) : (
            <>
              {(['Urgente', 'Corregir', 'Completar'] as const).map((grupo) => {
                const suyas = pendientes.filter((x) => x.grupo === grupo)
                return (
                  suyas.length > 0 && (
                    <section key={grupo} className="mb-3">
                      <h2 className="flex items-center gap-2 px-2 pb-1 text-xs font-medium text-muted-foreground">
                        <span className={cn('size-2 rounded-full', PUNTOS[grupo])} aria-hidden />
                        {grupo}
                      </h2>
                      <ul>{suyas.map(boton)}</ul>
                    </section>
                  )
                )
              })}
              {alDia.length > 0 && (
                <>
                  <button
                    type="button"
                    aria-expanded={conAlDia}
                    onClick={() => setConAlDia(!conAlDia)}
                    className="flex min-h-10 w-full items-center gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <ChevronDown
                      className={cn('size-3.5 transition-transform', conAlDia && 'rotate-180')}
                      aria-hidden
                    />
                    {conAlDia ? 'Ocultar' : 'Ver'} {alDia.length} al día
                  </button>
                  {conAlDia && <ul>{alDia.map(boton)}</ul>}
                </>
              )}
            </>
          )}
        </nav>
      </section>

      {ancha ? (
        <section
          aria-label={elegida?.titulo ?? 'Revisión'}
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {detalle ||
            (r && (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                <CircleCheck className="size-8 text-emerald-600" aria-hidden />
                <p className="text-sm font-medium">Todo está al día</p>
              </div>
            ))}
        </section>
      ) : (
        <Sheet open={!!detalle} onOpenChange={(a) => !a && void abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">{elegida?.titulo ?? 'Revisión'}</SheetTitle>
            <SheetDescription className="sr-only">Lo que falta corregir.</SheetDescription>
            {detalle}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
