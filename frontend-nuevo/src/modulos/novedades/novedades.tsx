import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { cn } from '@/lib/utils'
import { normalizar } from '@/modulos/inventario/calidad/modelo'
import { ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import {
  conNombre,
  puedeAbrir,
  TIPOS,
  useNovedades,
  useVersiones,
  type Cambio,
  type TipoCambio,
  type VersionPublicada,
} from './modelo'

const dia = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })

/** Novedades, en un panel al lado: qué cambió en cada versión, solo lo que le toca a quien mira */
export function Novedades({ alCerrar }: { alCerrar: () => void }) {
  const { puede } = useSesion()
  const { version, marcarVista } = useNovedades()
  const { data: versiones, error } = useVersiones()
  const buscador = useRef<HTMLInputElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const [q, setQ] = useState('')
  const [tipo, setTipo] = useState<TipoCambio | null>(null)
  const [abiertas, setAbiertas] = useState<Record<string, boolean>>({})

  // Se viene a leer: si el foco cayera en el buscador, el celular abriría el teclado
  useLayoutEffect(() => titulo.current?.focus(), [])

  useEffect(() => {
    // Si no se pudo guardar, el puntito sigue y se intenta la próxima vez que lo abra
    void marcarVista().catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez por versión, no en cada pintada
  }, [version])

  const buscado = normalizar(q.trim())
  const filtra = !!buscado || !!tipo
  const lista = (versiones ?? [])
    .map((v) => ({
      ...v,
      cambios: v.cambios.filter(
        (c) =>
          puede(c.permiso) &&
          (!tipo || c.tipo === tipo) &&
          normalizar(conNombre(c.texto)).includes(buscado),
      ),
    }))
    .filter((v) => v.cambios.length > 0)

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle ref={titulo} tabIndex={-1} className="outline-none">
          Novedades
        </SheetTitle>
        <SheetDescription>
          {version ? `Usas la versión ${version}` : 'Lo que cambió en cada versión'}
        </SheetDescription>
      </SheetHeader>
      <div className="-my-4 flex flex-col gap-2 border-b p-3">
        <div className="flex">
          <Buscador
            ref={buscador}
            conAtajo={false}
            className="sm:w-full"
            etiqueta="Buscar un cambio"
            ejemplo="Firma, garantía, celular…"
            valor={q}
            alCambiar={setQ}
          />
        </div>
        <div role="group" aria-label="Tipo de cambio" className="flex flex-wrap gap-1">
          {[{ id: null, titulo: 'Todo' }, ...TIPOS].map((t) => (
            <button
              key={t.titulo}
              type="button"
              aria-pressed={tipo === t.id}
              onClick={() => setTipo(t.id)}
              className="min-h-8 rounded-md px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-accent-foreground"
            >
              {t.titulo}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <p className="p-4 text-sm text-muted-foreground">{ErrorApi.desde(error).message}</p>
        ) : !versiones ? (
          <Skeleton className="m-4 h-40" />
        ) : lista.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Ningún cambio coincide. Prueba con otra palabra.
          </p>
        ) : (
          lista.map((v, i) => (
            <UnaVersion
              key={v.version}
              version={v}
              // Al buscar se abren todas; si no, solo la última
              abierta={filtra || (abiertas[v.version] ?? i === 0)}
              fija={filtra}
              alCambiar={(a) => setAbiertas((previas) => ({ ...previas, [v.version]: a }))}
              alCerrar={alCerrar}
            />
          ))
        )}
      </div>
    </>
  )
}

function UnaVersion({
  version: v,
  abierta,
  fija,
  alCambiar,
  alCerrar,
}: {
  version: VersionPublicada
  abierta: boolean
  fija: boolean
  alCambiar: (abierta: boolean) => void
  alCerrar: () => void
}) {
  return (
    <section aria-label={`Versión ${v.version}`} className="border-b last:border-b-0">
      <h3>
        <button
          type="button"
          aria-expanded={abierta}
          disabled={fija}
          onClick={() => alCambiar(!abierta)}
          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none enabled:hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="w-8 shrink-0 text-lg font-semibold tabular-nums">{v.version}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-pretty">{conNombre(v.titulo)}</span>
            {v.fecha && (
              <span className="block text-xs text-muted-foreground">
                {dia.format(new Date(`${v.fecha}T12:00:00`))}
              </span>
            )}
          </span>
          {!fija && (
            <ChevronDown
              className={cn(
                'size-4 shrink-0 text-muted-foreground transition-transform',
                abierta && 'rotate-180',
              )}
              aria-hidden
            />
          )}
        </button>
      </h3>
      {abierta && (
        <div className="flex flex-col gap-4 px-4 pb-5">
          {v.resumen && !fija && (
            <p className="text-sm text-pretty text-muted-foreground">{conNombre(v.resumen)}</p>
          )}
          {TIPOS.map((t) => {
            const cambios = v.cambios.filter((c) => c.tipo === t.id)
            return (
              cambios.length > 0 && (
                <div key={t.id}>
                  <h4 className="text-xs font-medium text-muted-foreground">{t.titulo}</h4>
                  <ul>
                    {cambios.map((c) => (
                      <UnCambio key={c.texto} cambio={c} alCerrar={alCerrar} />
                    ))}
                  </ul>
                </div>
              )
            )
          })}
        </div>
      )}
    </section>
  )
}

function UnCambio({
  cambio: { icono: Icono, texto, enlace },
  alCerrar,
}: {
  cambio: Cambio
  alCerrar: () => void
}) {
  const { puede } = useSesion()
  const { history } = useRouter()
  return (
    <li className="flex gap-3 py-2">
      <Icono className="mt-0.5 size-4.5 shrink-0 text-primary" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-pretty">{conNombre(texto)}</p>
      {puedeAbrir(enlace, puede) && (
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => {
            alCerrar()
            history.push(enlace)
          }}
        >
          Ver
        </Button>
      )}
    </li>
  )
}
