import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { Bell, ChevronLeft, ChevronRight, CircleCheck, FileSignature, SearchX } from 'lucide-react'
import { toast } from 'sonner'
import { SinNadaAun } from '@/compartido/sin-nada-aun'
import { BotonDeFiltros, FiltrosPuestos } from '@/compartido/filtros-movil'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Atajo, Buscador } from '@/compartido/bandeja'
import { useConfirmar } from '@/compartido/confirmar'
import { hace, usePantallaAncha } from '@/compartido/pantalla'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { TIPO_DE_ACTA } from '@/modulos/inventario/equipos/modelo'
import { DetalleDeActa } from './detalle-acta'
import {
  API_ACTAS,
  ESTADOS,
  VISTAS,
  seguimientoDeFila,
  type BandejaActas as Bandeja,
  type BusquedaActas,
  type ConteosActas,
  type FilaActa,
  type TipoActa,
  type VistaActas,
} from './modelo'

const ruta = getRouteApi('/con-sesion/inventario/actas')

/**
 * Actas de entrega, devolución y venta: la lista a la izquierda y el acta abierta al lado (en un panel, en pantallas
 * chicas). TI les hace seguimiento por estado; cada persona ve las suyas y firma las que le faltan.
 */
export function BandejaActas() {
  useTituloDePantalla('Actas')
  const busqueda = ruta.useSearch() as BusquedaActas
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const buscador = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const [confirmar, dialogo] = useConfirmar()
  const [ahora, setAhora] = useState(() => Date.now())
  const { puede } = useSesion()
  const esTi = puede('inventario.actas.ver-todas')
  const gestiona = puede('inventario.actas.regenerar')
  const vista: VistaActas = esTi ? (busqueda.vista ?? 'PENDIENTE') : 'MIAS'
  const mias = vista === 'MIAS'

  const parametros = mias
    ? { estado: 'TODAS', pagina: busqueda.pagina }
    : {
        estado: vista === 'TODAS' ? undefined : vista,
        tipo: busqueda.tipo,
        buscar: busqueda.q,
        pagina: busqueda.pagina,
      }
  const bandeja = useQuery({
    queryKey: ['actas', 'bandeja', mias ? 'mias' : 'todas', parametros],
    queryFn: () => api.get<Bandeja>(mias ? API_ACTAS : `${API_ACTAS}/todas`, parametros),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
  const conteos = useQuery({
    queryKey: ['actas', 'conteos', 'todas'],
    queryFn: () => api.get<ConteosActas>(`${API_ACTAS}/todas/conteos`),
    enabled: esTi,
    refetchInterval: 60_000,
  })
  const conteosMios = useQuery({
    queryKey: ['actas', 'conteos', 'mias'],
    queryFn: () => api.get<ConteosActas>(`${API_ACTAS}/conteos`),
    refetchInterval: 60_000,
  })
  const b = bandeja.data
  const filas = b?.datos ?? []

  useEffect(() => {
    const reloj = window.setInterval(() => setAhora(Date.now()), 15_000)
    return () => window.clearInterval(reloj)
  }, [])

  const cambiar = (cambios: Partial<BusquedaActas>, reemplazar = false) =>
    navigate({
      search: (previo) => ({ ...previo, pagina: undefined, ...cambios }),
      replace: reemplazar,
    })
  const abrir = (id: number | undefined) =>
    navigate({
      search: (previo) => ({ ...previo, a: id, guia: undefined }),
      replace: true,
      resetScroll: false,
    })

  // Atajos: J/K moverse, / buscar (no mientras se escribe)
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      const destino = e.target as HTMLElement
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        destino.closest('input, textarea, select, [contenteditable], [role="dialog"]')
      ) {
        return
      }
      const tecla = e.key.toLowerCase()
      if (tecla === '/' && esTi) {
        e.preventDefault()
        buscador.current?.focus()
      } else if ((tecla === 'j' || tecla === 'k') && filas.length) {
        e.preventDefault()
        const actual = filas.findIndex((f) => f.id === busqueda.a)
        const siguiente =
          actual < 0
            ? 0
            : Math.min(filas.length - 1, Math.max(0, actual + (tecla === 'j' ? 1 : -1)))
        abrir(filas[siguiente].id)
        document.getElementById(`acta-${filas[siguiente].id}`)?.scrollIntoView({ block: 'nearest' })
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  })

  const recordarATodas = async () => {
    const pendientes = conteos.data?.pendientes ?? 0
    const si = await confirmar({
      titulo: 'Recordar a todas',
      mensaje: `Les llega un aviso por correo y Teams a quienes tienen un acta por firmar (${pendientes}) y aún no se les recordó hoy.`,
      textoConfirmar: 'Recordar',
    })
    if (!si) return
    try {
      const r = await api.post<{ recordadas: number; sinFormaDeAvisar: string[] }>(
        `${API_ACTAS}/recordar-firmas`,
      )
      toast.success(
        r.recordadas === 0
          ? 'A todas ya se les recordó hoy.'
          : `Se les recordó a ${r.recordadas} ${r.recordadas === 1 ? 'persona' : 'personas'}.`,
        r.sinFormaDeAvisar.length
          ? { description: `Sin cómo avisarles: ${r.sinFormaDeAvisar.join(', ')}.` }
          : undefined,
      )
      void queryClient.invalidateQueries({ queryKey: ['actas'] })
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  const porFirmarMias = conteosMios.data?.pendientes ?? 0
  const vistas = esTi
    ? [
        ...VISTAS.map((v) => ({
          id: v.id,
          titulo: v.titulo,
          cuenta: conteos.data && v.cuenta ? v.cuenta(conteos.data) : 0,
        })),
        ...(conteosMios.data?.total
          ? [{ id: 'MIAS' as const, titulo: 'Mías', cuenta: porFirmarMias }]
          : []),
      ]
    : []

  const grupos = [
    {
      clave: 'tipo',
      titulo: 'Tipo de acta',
      opciones: Object.entries(TIPO_DE_ACTA).map(([valor, etiqueta]) => ({ valor, etiqueta })),
      elegidos: busqueda.tipo ? [busqueda.tipo] : [],
    },
  ]
  const alFiltrar = (_: string, valores: string[]) =>
    void cambiar({ tipo: valores.at(-1) as TipoActa | undefined, a: undefined })

  // Aún no tiene ninguna: sin cabecera ni panel vacíos al lado
  const sinNada = !esTi && b?.total === 0 && !busqueda.a

  return (
    <div
      className={cn(
        'grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))]',
        !sinNada && 'lg:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)]',
      )}
    >
      <Encabezado titulo={esTi ? 'Actas' : 'Mis actas'} />
      <section
        aria-label="Lista de actas"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        {(esTi || porFirmarMias > 0) && (
          <div className="flex flex-col gap-2 border-b p-3">
            <div className="flex flex-wrap items-center gap-2">
              {esTi && !mias && (
                <>
                  <Select
                    value={busqueda.tipo ?? 'todos'}
                    onValueChange={(t) =>
                      cambiar({ tipo: t === 'todos' ? undefined : (t as TipoActa), a: undefined })
                    }
                  >
                    <SelectTrigger
                      size="sm"
                      className="h-8 w-auto gap-1 max-md:hidden"
                      aria-label="Tipo de acta"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos los tipos</SelectItem>
                      {Object.entries(TIPO_DE_ACTA).map(([valor, titulo]) => (
                        <SelectItem key={valor} value={valor}>
                          {titulo}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Buscador
                    etiqueta="Buscar actas"
                    ejemplo="Persona, equipo o ENT-0041"
                    ref={buscador}
                    valor={busqueda.q ?? ''}
                    alCambiar={(q) => cambiar({ q: q || undefined }, true)}
                    className="min-w-0 max-md:flex-1"
                  />
                  <BotonDeFiltros
                    grupos={grupos}
                    alCambiar={alFiltrar}
                    alLimpiar={() => alFiltrar('tipo', [])}
                    resultados={{ total: b?.total, uno: 'acta', varios: 'actas' }}
                  />
                </>
              )}
            </div>
            {vistas.length > 0 && (
              <nav
                aria-label="Vistas"
                className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]"
              >
                {vistas.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-current={vista === v.id ? 'page' : undefined}
                    onClick={() => cambiar({ vista: v.id, a: undefined })}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                      vista === v.id
                        ? 'bg-accent font-medium text-accent-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    {v.titulo}
                    {!!v.cuenta && (
                      <span
                        className={cn(
                          'text-xs tabular-nums',
                          v.id === 'MIAS' && vista !== v.id && 'font-semibold text-amber-600',
                          vista === v.id && 'opacity-80',
                        )}
                      >
                        {v.cuenta}
                      </span>
                    )}
                  </button>
                ))}
              </nav>
            )}
            {esTi && !mias && <FiltrosPuestos grupos={grupos} alCambiar={alFiltrar} />}
            {mias && porFirmarMias > 0 && (
              <p className="flex items-center gap-2.5 rounded-lg bg-amber-500/12 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                <FileSignature className="size-4 shrink-0" aria-hidden />
                <span>
                  <span className="font-medium">
                    Tienes {porFirmarMias} {porFirmarMias === 1 ? 'acta' : 'actas'} por firmar.
                  </span>{' '}
                  Así confirmas lo que recibiste o devolviste.
                </span>
              </p>
            )}
            {esTi && vista === 'PENDIENTE' && gestiona && (conteos.data?.pendientes ?? 0) > 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="self-start text-muted-foreground"
                onClick={() => void recordarATodas()}
              >
                <Bell aria-hidden />
                Recordar a todas
              </Button>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {bandeja.isError ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              {ErrorApi.desde(bandeja.error).message}
            </p>
          ) : !b ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : sinNada ? (
            <SinNadaAun
              icono={FileSignature}
              titulo="Aún no tienes actas"
              texto="Cuando TI te entregue o reciba un equipo, aquí verás su acta para firmarla."
            />
          ) : filas.length === 0 ? (
            <Vacio buscando={!!busqueda.q} vista={vista} />
          ) : (
            <ul className={cn('transition-opacity', bandeja.isPlaceholderData && 'opacity-60')}>
              {filas.map((f) => (
                <Fila
                  key={f.id}
                  f={f}
                  mia={mias}
                  abierta={busqueda.a === f.id}
                  alAbrir={() => abrir(f.id)}
                />
              ))}
            </ul>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                'size-1.5 rounded-full',
                bandeja.isError ? 'bg-red-500' : 'bg-emerald-500',
              )}
              aria-hidden
            />
            {bandeja.isFetching
              ? 'Actualizando…'
              : bandeja.dataUpdatedAt
                ? `Actualizado ${hace(bandeja.dataUpdatedAt, ahora)}`
                : ''}
          </span>
          {esTi && (
            <span className="hidden gap-3 xl:inline-flex">
              <Atajo teclas={['J', 'K']} texto="moverse" />
              <Atajo teclas={['/']} texto="buscar" />
            </span>
          )}
          <span className="flex-1" />
          {b && b.ultimaPagina > 1 && (
            <span className="inline-flex items-center gap-1">
              <span className="tabular-nums">
                Página {b.pagina} de {b.ultimaPagina}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Página anterior"
                disabled={b.pagina <= 1}
                onClick={() => cambiar({ pagina: b.pagina - 1 > 1 ? b.pagina - 1 : undefined })}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Página siguiente"
                disabled={b.pagina >= b.ultimaPagina}
                onClick={() => cambiar({ pagina: b.pagina + 1 })}
              >
                <ChevronRight aria-hidden />
              </Button>
            </span>
          )}
        </footer>
      </section>

      {sinNada ? null : ancha ? (
        <aside
          aria-label="Acta abierta"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {busqueda.a ? (
            <DetalleDeActa
              key={busqueda.a}
              id={busqueda.a}
              conGuia={busqueda.guia}
              alAbrirOtra={abrir}
            />
          ) : (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <FileSignature className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">Elige un acta</p>
                <p className="max-w-56 text-xs text-pretty text-muted-foreground">
                  {mias
                    ? 'Se abre aquí, para revisarla y firmarla.'
                    : 'Se abre aquí, con sus firmas y lo que le toca.'}
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!busqueda.a} onOpenChange={(abierto) => !abierto && abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Acta</SheetTitle>
            <SheetDescription className="sr-only">
              El acta, sus firmas y lo que le toca.
            </SheetDescription>
            {busqueda.a && (
              <DetalleDeActa
                key={busqueda.a}
                id={busqueda.a}
                conCierre
                conGuia={busqueda.guia}
                alAbrirOtra={abrir}
              />
            )}
          </SheetContent>
        </Sheet>
      )}
      {dialogo}
    </div>
  )
}

function Fila({
  f,
  mia,
  abierta,
  alAbrir,
}: {
  f: FilaActa
  /** En "Mis actas": lo principal es el equipo, no la persona (es quien mira) */
  mia: boolean
  abierta: boolean
  alAbrir: () => void
}) {
  const estado = ESTADOS[f.estado]
  const debajo = seguimientoDeFila(f)
  const tipo = TIPO_DE_ACTA[f.tipo]
  const equipo = [f.etiqueta, f.equipo].filter(Boolean).join(' · ')

  return (
    <li id={`acta-${f.id}`} className="border-t first:border-t-0">
      <button
        type="button"
        aria-current={abierta ? 'true' : undefined}
        onClick={alAbrir}
        className={cn(
          'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left transition-colors',
          abierta ? 'bg-accent' : 'hover:bg-muted/60',
        )}
      >
        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="shrink-0 font-mono text-xs text-muted-foreground">{f.codigo}</span>
            <span className="truncate text-sm font-medium">
              {mia ? f.equipo || f.etiqueta : f.persona}
            </span>
            {mia && f.estado === 'PENDIENTE' && (
              <span className="shrink-0 rounded-full bg-primary px-1.5 text-[10px] font-medium text-primary-foreground">
                Te toca
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {mia ? `${tipo}, ${fecha(f.creadaEn)}` : `${tipo}${equipo ? ` · ${equipo}` : ''}`}
          </span>
        </span>
        <span className="flex flex-col items-end gap-1">
          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', estado.tono)}>
            {estado.titulo}
          </span>
          {debajo && !mia && (
            <span
              className={cn(
                'text-[11px] tabular-nums',
                f.sinFormaDeAvisar ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground',
              )}
            >
              {debajo}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

function Vacio({ buscando, vista }: { buscando: boolean; vista: VistaActas }) {
  const textos: Record<VistaActas, string> = {
    PENDIENTE: 'Todas las actas están firmadas.',
    EN_REVISION: 'Nadie subió un acta en papel por revisar.',
    RECHAZADO: 'Ninguna acta rechazada.',
    APROBADO: 'Aún no hay actas firmadas.',
    TODAS: 'Aún no hay actas.',
    MIAS: 'Cuando TI te entregue un equipo, aquí verás su acta para firmarla.',
  }
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        {buscando ? (
          <SearchX className="size-5" aria-hidden />
        ) : (
          <CircleCheck className="size-5" aria-hidden />
        )}
      </span>
      <p className="text-sm font-medium">
        {buscando
          ? 'Sin resultados'
          : vista === 'MIAS'
            ? 'Aún no tienes actas'
            : 'Nada pendiente aquí'}
      </p>
      <p className="max-w-xs text-xs text-pretty text-muted-foreground">
        {buscando ? 'Nada coincide con la búsqueda.' : textos[vista]}
      </p>
    </div>
  )
}
