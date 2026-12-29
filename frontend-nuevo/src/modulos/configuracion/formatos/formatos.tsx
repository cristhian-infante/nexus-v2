import { useCallback, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, useBlocker } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirmar } from '@/compartido/confirmar'
import { usePantallaAncha } from '@/compartido/pantalla'
import { Encabezado } from '@/diseno/encabezado'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { EditorDelFormato } from './editor'
import { useHistoriales } from './historial'
import {
  API_FORMATOS,
  type Borrador,
  type BusquedaFormatos,
  type DetalleDeFormato,
  type ResumenDeFormato,
} from './modelo'
import { NuevoFormato } from './nuevo'

const ruta = getRouteApi('/con-sesion/configuracion/formatos')

/** Administración › Formatos: armar los documentos que genera el sistema */
export function Formatos() {
  useTituloDePantalla('Formatos')
  const busqueda = ruta.useSearch() as BusquedaFormatos
  const navigate = ruta.useNavigate()
  const [pendientes, setPendientes] = useState(false)
  const [confirmar, dialogo] = useConfirmar()

  // Cambiar de formato no pierde nada (cada uno conserva lo suyo); salir de la pantalla, sí
  useBlocker({
    shouldBlockFn: async ({ current, next }) =>
      current.pathname !== next.pathname &&
      !(await confirmar({
        titulo: 'Hay cambios sin guardar',
        mensaje: 'Lo que cambiaste en los formatos se perderá. Puedes guardarlo como borrador.',
        textoConfirmar: 'Salir sin guardar',
        peligroso: true,
      })),
    enableBeforeUnload: pendientes,
    disabled: !pendientes,
  })

  return (
    <>
      <EditorDeFormatos
        elegido={busqueda.f}
        alElegir={(f) => void navigate({ search: { f } })}
        alCambiarPendientes={setPendientes}
      />
      {dialogo}
    </>
  )
}

/** Archivados al final: ya no se usan, pero hay documentos hechos con ellos */
const ARCHIVADOS = 'Archivados'
const grupoDe = (f: ResumenDeFormato) => (f.estado === 'ARCHIVADO' ? ARCHIVADOS : f.grupo)

/** La lista y el editor. Lo que se cambia de cada formato se conserva mientras la pantalla esté abierta. */
export function EditorDeFormatos({
  elegido,
  alElegir,
  alCambiarPendientes,
}: {
  elegido?: string
  alElegir: (clave?: string) => void
  alCambiarPendientes?: (hay: boolean) => void
}) {
  const ancha = usePantallaAncha()
  const { data: lista, error } = useQuery({
    queryKey: ['formatos'],
    queryFn: () => api.get<ResumenDeFormato[]>(API_FORMATOS),
  })
  const { historiales, poner } = useHistoriales<Borrador>()
  const [sinGuardar, setSinGuardar] = useState<string[]>([])
  /** true: uno nuevo; un formato: una copia suya */
  const [creando, setCreando] = useState<true | DetalleDeFormato | null>(null)
  const clave = lista?.find((f) => f.clave === elegido)?.clave ?? lista?.[0]?.clave

  const marcar = useCallback(
    (de: string, pendiente: boolean) =>
      setSinGuardar((previos) =>
        previos.includes(de) === pendiente
          ? previos
          : pendiente
            ? [...previos, de]
            : previos.filter((c) => c !== de),
      ),
    [],
  )
  const hay = sinGuardar.length > 0
  useEffect(() => alCambiarPendientes?.(hay), [hay, alCambiarPendientes])

  if (error || !lista || !clave)
    return (
      <>
        <Encabezado titulo="Formatos" />
        {error ? (
          <p role="alert">{ErrorApi.desde(error).message}</p>
        ) : (
          <Skeleton className="h-96 rounded-xl" />
        )}
      </>
    )

  const grupos = [...new Set(lista.map(grupoDe))].sort(
    (a, b) => Number(a === ARCHIVADOS) - Number(b === ARCHIVADOS),
  )
  const estado = (f: ResumenDeFormato) =>
    f.estado === 'BORRADOR' ? (
      <Badge variant="outline">Borrador</Badge>
    ) : f.conBorrador || sinGuardar.includes(f.clave) ? (
      <Badge className="bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
        Con cambios
      </Badge>
    ) : f.estado === 'EN_USO' ? (
      <Badge variant="secondary">En uso</Badge>
    ) : null
  const actual = lista.find((f) => f.clave === clave)

  return (
    <div className="flex flex-col gap-3 lg:grid lg:h-[calc(100dvh-var(--alto-armazon))] lg:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-cols-[15.5rem_minmax(0,1fr)]">
      {ancha ? (
        <nav
          aria-label="Formatos"
          className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-xl border bg-card p-2"
        >
          {grupos.map((g) => (
            <div key={g}>
              <h2 className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">{g}</h2>
              {lista
                .filter((f) => grupoDe(f) === g)
                .map((f) => (
                  <button
                    key={f.clave}
                    type="button"
                    aria-current={f.clave === clave ? 'page' : undefined}
                    onClick={() => alElegir(f.clave)}
                    className={cn(
                      'flex w-full flex-col gap-1 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                      f.clave === clave ? 'bg-accent text-accent-foreground' : 'hover:bg-muted',
                    )}
                  >
                    <span className="font-medium">{f.nombre}</span>
                    <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {[f.codigo, f.version && `v. ${f.version}`].filter(Boolean).join(', ')}
                      {estado(f)}
                    </span>
                  </button>
                ))}
            </div>
          ))}
        </nav>
      ) : (
        <Select value={clave} onValueChange={alElegir}>
          <SelectTrigger aria-label="Formato" className="w-full data-[size=default]:h-11">
            <span className="truncate">{actual?.nombre}</span>
            {actual && estado(actual)}
          </SelectTrigger>
          {/* Debajo del botón: alineada a la opción necesita un SelectValue, y sin él no se ve */}
          <SelectContent position="popper" className="max-h-[60dvh]">
            {grupos.map((g) => (
              <SelectGroup key={g}>
                <SelectLabel>{g}</SelectLabel>
                {lista
                  .filter((f) => grupoDe(f) === g)
                  .map((f) => (
                    <SelectItem key={f.clave} value={f.clave}>
                      {f.nombre}
                    </SelectItem>
                  ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      )}
      <EditorDelFormato
        key={clave}
        clave={clave}
        ancha={ancha}
        historial={historiales[clave]}
        alCambiar={poner}
        alMarcar={marcar}
        alDuplicar={setCreando}
        alEliminar={() => alElegir(undefined)}
        nuevo={
          <Button variant="outline" onClick={() => setCreando(true)}>
            <Plus aria-hidden />
            Nuevo formato
          </Button>
        }
      />
      {creando && (
        <NuevoFormato
          formatos={lista}
          copiaDe={creando === true ? undefined : creando}
          alCrear={(f) => {
            setCreando(null)
            alElegir(f.clave)
          }}
          alCerrar={() => setCreando(null)}
        />
      )}
    </div>
  )
}
