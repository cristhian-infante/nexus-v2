import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import {
  AlertTriangle,
  Building2,
  Check,
  ChevronsUpDown,
  CircleCheck,
  Pencil,
  Plus,
  RefreshCw,
  SearchX,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Buscador } from '@/compartido/bandeja'
import { useConfirmar } from '@/compartido/confirmar'
import { Campo } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { cn } from '@/lib/utils'
import {
  API_AREAS,
  areasDeLaVista,
  cuentasDeVistas,
  sinAprobador,
  type BusquedaAreas,
  type ConfiguracionAreas,
  type DatosArea,
  type FilaArea,
  type PersonaDelArea,
  type UsuarioActivo,
  type VistaAreas,
  type VistaPreviaAd,
} from './areas-modelo'
import { nombreApp } from '@/nucleo/marca'

const ruta = getRouteApi('/con-sesion/configuracion/areas')

const CONSULTA = ['solicitudes', 'areas'] as const

const VISTAS: { id: VistaAreas; titulo: string }[] = [
  { id: 'sin_aprobador', titulo: 'Sin aprobador' },
  { id: 'todas', titulo: 'Todas' },
  { id: 'vacias', titulo: 'Vacías' },
  { id: 'desactivadas', titulo: 'Desactivadas' },
]

/**
 * Configuración › Áreas y aprobadores: quién aprueba las solicitudes de cada área (filtro, jefe y gerente, en ese
 * orden). Se abre en las que no tienen a nadie, que es lo que hay que arreglar.
 */
export function AreasYAprobadores() {
  useTituloDePantalla('Áreas y aprobadores')
  const busqueda = ruta.useSearch() as BusquedaAreas
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const queryClient = useQueryClient()
  const [confirmar, dialogo] = useConfirmar()
  const [creando, setCreando] = useState(false)
  const [actualizandoAd, setActualizandoAd] = useState(false)
  const buscador = useRef<HTMLInputElement>(null)

  const consulta = useQuery({
    queryKey: CONSULTA,
    queryFn: () => api.get<ConfiguracionAreas>(API_AREAS),
  })
  const c = consulta.data
  const todas = c?.areas ?? []
  const cuentas = cuentasDeVistas(todas)
  // Si ya no falta ninguna, se abre en todas
  const vista: VistaAreas =
    busqueda.vista ?? (c && cuentas.sin_aprobador === 0 ? 'todas' : 'sin_aprobador')
  const lista = areasDeLaVista(todas, vista, busqueda.q)
  const abierta = todas.find((a) => a.id === busqueda.a)

  const cambiar = (cambios: Partial<BusquedaAreas>, reemplazar = false) =>
    navigate({ search: (previo) => ({ ...previo, ...cambios }), replace: reemplazar })
  const abrir = (id: number | undefined) => {
    setCreando(false)
    navigate({ search: (previo) => ({ ...previo, a: id }), replace: true, resetScroll: false })
  }
  const recargar = () => queryClient.invalidateQueries({ queryKey: CONSULTA })

  const quitarVacias = async () => {
    const si = await confirmar({
      titulo: `Quitar ${cuentas.vacias} áreas vacías`,
      mensaje:
        'Se eliminan las áreas sin personas, sin solicitudes y sin subáreas. Si alguien vuelve a tenerlas en el AD, se crean de nuevo al actualizar.',
      textoConfirmar: 'Quitar',
      peligroso: true,
    })
    if (!si) return
    try {
      const r = await api.delete<{ eliminadas: number; mensaje: string }>(`${API_AREAS}/vacias`)
      toast.success(r.mensaje)
      abrir(undefined)
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  const panel = creando ? (
    <FormularioArea
      key="nueva"
      usuarios={c?.usuarios ?? []}
      alCancelar={() => setCreando(false)}
      alGuardar={(id) => {
        void recargar()
        abrir(id)
      }}
    />
  ) : abierta ? (
    <PanelArea
      key={abierta.id}
      area={abierta}
      usuarios={c?.usuarios ?? []}
      alCambiar={() => void recargar()}
      alEliminar={() => {
        abrir(undefined)
        void recargar()
      }}
    />
  ) : null

  return (
    <div className="grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))] lg:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)]">
      <section
        aria-label="Lista de áreas"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-2 border-b p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">Áreas y aprobadores</h1>
            <span className="flex-1" />
            <Buscador
              ref={buscador}
              etiqueta="Buscar áreas"
              ejemplo="Área o aprobador"
              valor={busqueda.q ?? ''}
              alCambiar={(q) => cambiar({ q: q || undefined }, true)}
            />
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => setActualizandoAd(true)}
            >
              <RefreshCw aria-hidden />
              Actualizar desde el AD
            </Button>
            <Button
              size="sm"
              className="h-8"
              onClick={() => {
                setCreando(true)
                navigate({ search: (p) => ({ ...p, a: undefined }), replace: true })
              }}
            >
              <Plus aria-hidden />
              Nueva área
            </Button>
          </div>
          <nav
            aria-label="Vistas"
            className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]"
          >
            {VISTAS.filter((v) => v.id !== 'desactivadas' || cuentas.desactivadas > 0).map((v) => (
              <button
                key={v.id}
                type="button"
                aria-current={vista === v.id ? 'page' : undefined}
                onClick={() => cambiar({ vista: v.id })}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors',
                  vista === v.id
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {v.titulo}
                {c && (
                  <span
                    className={cn(
                      'text-xs tabular-nums',
                      v.id === 'sin_aprobador' &&
                        vista !== v.id &&
                        cuentas.sin_aprobador > 0 &&
                        'font-semibold text-red-600',
                      vista === v.id && 'opacity-80',
                    )}
                  >
                    {cuentas[v.id]}
                  </span>
                )}
              </button>
            ))}
          </nav>
          {vista === 'vacias' && cuentas.vacias > 0 && (
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              Sin personas, sin solicitudes y sin subáreas.
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs text-destructive"
                onClick={() => void quitarVacias()}
              >
                Quitar las {cuentas.vacias}
              </Button>
            </p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {consulta.isError ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              {ErrorApi.desde(consulta.error).message}
            </p>
          ) : !c ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : lista.length === 0 ? (
            <Vacio buscando={!!busqueda.q} vista={vista} />
          ) : (
            <ul>
              {lista.map((a) => (
                <li key={a.id} className="border-t first:border-t-0">
                  <button
                    type="button"
                    aria-current={busqueda.a === a.id ? 'true' : undefined}
                    onClick={() => abrir(a.id)}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                      busqueda.a === a.id && !creando ? 'bg-accent' : 'hover:bg-muted/60',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          'block truncate text-sm font-medium',
                          !a.estado && 'text-muted-foreground line-through',
                        )}
                      >
                        {a.nombre}
                      </span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {a.personas} {a.personas === 1 ? 'persona' : 'personas'} · {a.solicitudes}{' '}
                        {a.solicitudes === 1 ? 'solicitud' : 'solicitudes'}
                      </span>
                    </span>
                    {sinAprobador(a) ? (
                      <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                        Sin aprobador
                      </span>
                    ) : (
                      <Cadena area={a} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {ancha ? (
        <aside
          aria-label="Área abierta"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {panel ?? (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Building2 className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">Elige un área</p>
                <p className="max-w-56 text-xs text-pretty text-muted-foreground">
                  Se abre aquí, con quién aprueba sus solicitudes y quiénes son del área.
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet
          open={!!panel}
          onOpenChange={(a) => {
            if (!a) {
              setCreando(false)
              abrir(undefined)
            }
          }}
        >
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Área</SheetTitle>
            <SheetDescription className="sr-only">Quién aprueba sus solicitudes.</SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}
      {actualizandoAd && (
        <ActualizarDesdeAd
          alCerrar={() => setActualizandoAd(false)}
          alAplicar={() => void recargar()}
        />
      )}
      {dialogo}
    </div>
  )
}

/** filtro › jefe › gerente: con punto verde lo que está y en gris lo que falta */
function Cadena({ area }: { area: FilaArea }) {
  const paso = (titulo: string, nombre: string | null) => (
    <span
      className={cn(
        'inline-flex items-center gap-1',
        nombre ? 'text-foreground' : 'text-muted-foreground/70',
      )}
      title={nombre ? `${titulo}: ${nombre}` : `Sin ${titulo.toLowerCase()}`}
    >
      <span
        className={cn('size-1.5 rounded-full', nombre ? 'bg-emerald-500' : 'bg-border')}
        aria-hidden
      />
      {nombre ? nombre.split(' ')[0] : titulo.toLowerCase()}
    </span>
  )
  return (
    <span className="hidden shrink-0 items-center gap-1 text-[11px] sm:inline-flex">
      {paso('Filtro', area.filtro)}
      <span className="text-muted-foreground" aria-hidden>
        ›
      </span>
      {paso('Jefe', area.jefe)}
      <span className="text-muted-foreground" aria-hidden>
        ›
      </span>
      {paso('Gerente', area.gerente)}
    </span>
  )
}

function PanelArea({
  area,
  usuarios,
  alCambiar,
  alEliminar,
}: {
  area: FilaArea
  usuarios: UsuarioActivo[]
  alCambiar: () => void
  alEliminar: () => void
}) {
  const [editando, setEditando] = useState(false)
  const [confirmar, dialogo] = useConfirmar()
  const personas = useQuery({
    queryKey: ['solicitudes', 'areas', area.id, 'personas'],
    queryFn: () => api.get<PersonaDelArea[]>(`${API_AREAS}/${area.id}/personas`),
  })
  const [verTodas, setVerTodas] = useState(false)

  if (editando) {
    return (
      <FormularioArea
        area={area}
        usuarios={usuarios}
        alCancelar={() => setEditando(false)}
        alGuardar={() => {
          setEditando(false)
          alCambiar()
        }}
      />
    )
  }

  const eliminar = async () => {
    const si = await confirmar({
      titulo: `Eliminar ${area.nombre}`,
      mensaje: 'El área desaparece de la lista. Solo se elimina si no tiene solicitudes.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) return
    try {
      await api.delete(`${API_AREAS}/${area.id}`)
      toast.success(`${area.nombre} eliminada.`)
      alEliminar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  const lista = personas.data ?? []
  const visibles = verTodas ? lista : lista.slice(0, 6)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-2 border-b px-4 py-3 pr-12 lg:pr-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-balance">{area.nombre}</h2>
          <p className="text-sm text-muted-foreground tabular-nums">
            {area.personas} {area.personas === 1 ? 'persona' : 'personas'} · {area.solicitudes}{' '}
            {area.solicitudes === 1 ? 'solicitud' : 'solicitudes'}
            {!area.estado && ' · desactivada'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditando(true)}>
          <Pencil aria-hidden />
          Editar
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        {sinAprobador(area) && (
          <p className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-pretty text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            Nadie aprueba: sus solicitudes quedan en “Sin aprobador” hasta que TI las envíe a otra
            área.
          </p>
        )}
        {area.gerenteRrhhSinUsuario && (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
            Según RR.HH., el gerente es {area.gerenteRrhhSinUsuario}, pero aún no tiene usuario en
            {nombreApp()}: podrá aprobar cuando lo tenga.
          </p>
        )}

        <section>
          <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Quién aprueba, en orden
          </h3>
          <ol className="flex flex-col">
            {(
              [
                ['Filtro', area.filtro, 'Si no hay, empieza el jefe'],
                ['Jefe', area.jefe, 'Nadie'],
                ['Gerente', area.gerente, 'Nadie'],
              ] as const
            ).map(([titulo, nombre, vacio], i) => (
              <li key={titulo} className="flex items-center gap-3 py-1.5">
                <span
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full text-xs tabular-nums',
                    nombre
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-muted text-muted-foreground',
                  )}
                >
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs text-muted-foreground">{titulo}</span>
                  <span className={cn('block text-sm', !nombre && 'text-muted-foreground/70')}>
                    {nombre ?? vacio}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-1 text-xs text-pretty text-muted-foreground">
            Los cambios valen para las solicitudes nuevas; las ya enviadas siguen con sus
            aprobadores.
          </p>
        </section>

        <section>
          <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Personas del área
          </h3>
          {personas.isError ? (
            <p className="text-sm text-muted-foreground">
              {ErrorApi.desde(personas.error).message}
            </p>
          ) : !personas.data ? (
            <Skeleton className="h-16 w-full" />
          ) : lista.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nadie tiene esta área en RR.HH. ni en el AD.
            </p>
          ) : (
            <>
              <ul className="flex flex-col divide-y">
                {visibles.map((p) => (
                  <li key={p.id} className="py-1.5">
                    <span className="block truncate text-sm">{p.nombre}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[p.cargo, p.jefe && `jefe: ${p.jefe}`].filter(Boolean).join(' · ') ||
                        p.correo}
                    </span>
                  </li>
                ))}
              </ul>
              {lista.length > visibles.length && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() => setVerTodas(true)}
                >
                  Ver las {lista.length}
                </Button>
              )}
            </>
          )}
        </section>
      </div>
      {area.solicitudes === 0 && (
        <footer className="border-t p-3">
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => void eliminar()}
          >
            <Trash2 aria-hidden />
            Eliminar área
          </Button>
        </footer>
      )}
      {dialogo}
    </div>
  )
}

/** Nueva área o editar una: el nombre, quién aprueba (filtro, jefe, gerente) y si está activa */
function FormularioArea({
  area,
  usuarios,
  alCancelar,
  alGuardar,
}: {
  area?: FilaArea
  usuarios: UsuarioActivo[]
  alCancelar: () => void
  /** El id del área guardada */
  alGuardar: (id: number) => void
}) {
  const [datos, setDatos] = useState<DatosArea>({
    nombre: area?.nombre ?? '',
    padreId: area?.padreId ?? null,
    filtroId: area?.filtroId ?? null,
    jefeId: area?.jefeId ?? null,
    gerenteId: area?.gerenteId ?? null,
    estado: area?.estado ?? true,
    filtroEnTodasLasAreas: false,
  })
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)
  const poner = (cambios: Partial<DatosArea>) => {
    setDatos((previo) => ({ ...previo, ...cambios }))
    setErrores({})
  }

  const guardar = async () => {
    const faltan: Record<string, string> = {}
    if (!datos.nombre.trim()) faltan.nombre = 'Escribe el nombre del área.'
    if (datos.estado && !datos.jefeId && !datos.gerenteId) {
      faltan.jefeId =
        'Elige al menos el jefe o el gerente: sin ellos nadie aprueba las solicitudes del área.'
    }
    if (Object.keys(faltan).length) {
      setErrores(faltan)
      return
    }
    setGuardando(true)
    try {
      const cuerpo = { ...datos, nombre: datos.nombre.trim() }
      if (area) {
        const r = await api.put<{ mensaje: string }>(`${API_AREAS}/${area.id}`, cuerpo)
        toast.success(r.mensaje)
        alGuardar(area.id)
      } else {
        const r = await api.post<{ id: number; mensaje: string }>(API_AREAS, cuerpo)
        toast.success(r.mensaje)
        alGuardar(r.id)
      }
    } catch (e) {
      const respuesta = ErrorApi.desde(e)
      if (Object.keys(respuesta.errores).length) setErrores(respuesta.errores)
      else toast.error(respuesta.message)
    } finally {
      setGuardando(false)
    }
  }

  const pasos = [
    {
      clave: 'filtroId' as const,
      titulo: 'Filtro (opcional)',
      detalle: 'Revisa antes que el jefe; si no hay, empieza el jefe.',
    },
    { clave: 'jefeId' as const, titulo: 'Jefe', detalle: 'Aprueba primero lo de su equipo.' },
    {
      clave: 'gerenteId' as const,
      titulo: 'Gerente',
      detalle: 'Aprueba al final, antes de que pase a TI.',
    },
  ]

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        void guardar()
      }}
    >
      <header className="border-b px-4 py-3 pr-12 lg:pr-4">
        <h2 className="text-base font-semibold">{area ? `Editar ${area.nombre}` : 'Nueva área'}</h2>
        <p className="text-sm text-muted-foreground">
          ¿Quién aprueba sus solicitudes? Se aprueba en este orden.
        </p>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <Campo etiqueta="Nombre" htmlFor="area-nombre" error={errores.nombre}>
          <Input
            id="area-nombre"
            value={datos.nombre}
            maxLength={150}
            autoFocus={!area}
            aria-invalid={!!errores.nombre || undefined}
            onChange={(e) => poner({ nombre: e.target.value })}
          />
        </Campo>
        <ol className="flex flex-col gap-2">
          {pasos.map((p, i) => (
            <li key={p.clave} className="flex gap-3 rounded-lg border p-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs tabular-nums">
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span>
                  <span className="block text-sm font-medium">{p.titulo}</span>
                  <span className="block text-xs text-muted-foreground">{p.detalle}</span>
                </span>
                <ElegirUsuario
                  etiqueta={p.titulo}
                  usuarios={usuarios}
                  valor={datos[p.clave]}
                  invalido={!!errores[p.clave]}
                  alElegir={(id) => poner({ [p.clave]: id })}
                />
                {p.clave === 'filtroId' && datos.filtroId && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-primary"
                      checked={datos.filtroEnTodasLasAreas}
                      onChange={(e) => poner({ filtroEnTodasLasAreas: e.target.checked })}
                    />
                    Usar este filtro en todas las áreas
                  </label>
                )}
                {errores[p.clave] && <p className="text-sm text-destructive">{errores[p.clave]}</p>}
              </div>
            </li>
          ))}
        </ol>
        {area && (
          <label className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <span>
              <span className="block text-sm font-medium">Activa</span>
              <span className="block text-xs text-pretty text-muted-foreground">
                Desactivada no aparece al pedir una solicitud.
              </span>
            </span>
            <Switch checked={datos.estado} onCheckedChange={(estado) => poner({ estado })} />
          </label>
        )}
      </div>
      <footer className="flex justify-end gap-2 border-t p-3">
        <Button type="button" variant="outline" onClick={alCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={guardando}>
          <Check aria-hidden />
          {guardando ? 'Guardando…' : area ? 'Guardar' : 'Crear área'}
        </Button>
      </footer>
    </form>
  )
}

/** Elegir un usuario activo, buscando por nombre o correo (son cientos) */
export function ElegirUsuario({
  etiqueta,
  usuarios,
  valor,
  invalido,
  alElegir,
}: {
  etiqueta: string
  usuarios: UsuarioActivo[]
  valor: number | null
  invalido?: boolean
  alElegir: (id: number | null) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const elegido = usuarios.find((u) => u.id === valor)
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={abierto}
          aria-label={etiqueta}
          aria-invalid={invalido || undefined}
          className="w-full justify-between font-normal"
        >
          <span className={cn('truncate', !elegido && 'text-muted-foreground')}>
            {elegido?.nombre ?? 'Nadie'}
          </span>
          <ChevronsUpDown className="opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command>
          <CommandInput placeholder="Buscar por nombre o correo" />
          <CommandList>
            <CommandEmpty>Nadie con ese nombre.</CommandEmpty>
            <CommandGroup>
              {valor !== null && (
                <CommandItem
                  value="__nadie__"
                  onSelect={() => {
                    alElegir(null)
                    setAbierto(false)
                  }}
                >
                  <span className="text-muted-foreground">Nadie</span>
                </CommandItem>
              )}
              {usuarios.map((u) => (
                <CommandItem
                  key={u.id}
                  value={`${u.nombre} ${u.correo ?? ''} ${u.id}`}
                  onSelect={() => {
                    alElegir(u.id)
                    setAbierto(false)
                  }}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{u.nombre}</span>
                    {u.correo && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {u.correo}
                      </span>
                    )}
                  </span>
                  {u.id === valor && <Check aria-hidden />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** Primero se ve lo que cambiaría (áreas nuevas, jefes y gerentes propuestos); se guarda solo al aplicar */
function ActualizarDesdeAd({
  alCerrar,
  alAplicar,
}: {
  alCerrar: () => void
  alAplicar: () => void
}) {
  const vista = useQuery({
    queryKey: ['solicitudes', 'areas', 'vista-previa-ad'],
    queryFn: () => api.get<VistaPreviaAd>(`${API_AREAS}/sincronizar-ad/vista-previa`),
    gcTime: 0,
  })
  const [aplicando, setAplicando] = useState(false)
  const v = vista.data
  const total = v ? v.areasNuevas.length + v.cambios.filter((c) => !c.nueva).length : 0

  const aplicar = async () => {
    setAplicando(true)
    try {
      const r = await api.post<{ mensaje: string }>(`${API_AREAS}/sincronizar-ad`)
      toast.success(r.mensaje)
      alAplicar()
      alCerrar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    } finally {
      setAplicando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Actualizar desde el AD</DialogTitle>
          <DialogDescription>
            Esto es lo que cambiaría según RR.HH. y el AD. Nada se guarda hasta que lo apliques.
          </DialogDescription>
        </DialogHeader>
        {vista.isError ? (
          <p className="text-sm text-destructive">{ErrorApi.desde(vista.error).message}</p>
        ) : !v ? (
          <Skeleton className="h-32 w-full" />
        ) : total === 0 && v.gerentesSinUsuario.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheck className="size-4 text-emerald-600" aria-hidden />
            Ya está todo al día: no hay áreas nuevas ni aprobadores que proponer.
          </p>
        ) : (
          <div className="flex flex-col gap-4 text-sm">
            {total === 0 && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <CircleCheck className="size-4 text-emerald-600" aria-hidden />
                No hay áreas nuevas ni aprobadores que cambiar.
              </p>
            )}
            {v.areasNuevas.length > 0 && (
              <section>
                <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Áreas nuevas ({v.areasNuevas.length})
                </h3>
                <p className="text-pretty">{v.areasNuevas.join(' · ')}</p>
              </section>
            )}
            {v.cambios.length > 0 && (
              <section>
                <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Jefes y gerentes propuestos ({v.cambios.length})
                </h3>
                <ul className="flex flex-col divide-y">
                  {v.cambios.map((c, i) => (
                    <li key={i} className="py-1.5">
                      <span className="font-medium">{c.area}</span>
                      <span className="text-muted-foreground"> · {c.campo.toLowerCase()}: </span>
                      <span className="text-muted-foreground">{c.actual ?? '—'}</span> →{' '}
                      <span className="font-medium">{c.propuesto}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {v.gerentesSinUsuario.length > 0 && (
              <section>
                <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Gerentes sin usuario en {nombreApp()}
                </h3>
                <p className="mb-1 text-xs text-pretty text-muted-foreground">
                  No se ponen como aprobadores hasta que tengan usuario.
                </p>
                <ul className="flex flex-col divide-y">
                  {porGerente(v.gerentesSinUsuario).map(([gerente, areas]) => (
                    <li key={gerente} className="py-1.5">
                      <span className="block font-medium">{gerente}</span>
                      <span className="block text-xs text-pretty text-muted-foreground">
                        {areas.length} {areas.length === 1 ? 'área' : 'áreas'}: {areas.join(' · ')}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <p className="text-xs text-muted-foreground">
              Los aprobadores que ya pusiste a mano no se cambian. El filtro nunca viene del AD.
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Volver
          </Button>
          {total > 0 && (
            <Button disabled={aplicando} onClick={() => void aplicar()}>
              {aplicando ? 'Aplicando…' : `Aplicar ${total} ${total === 1 ? 'cambio' : 'cambios'}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Un gerente puede faltar en varias áreas: se muestra una vez, con sus áreas */
function porGerente(lista: { area: string; gerente: string }[]): [string, string[]][] {
  const grupos = new Map<string, string[]>()
  for (const g of lista) grupos.set(g.gerente, [...(grupos.get(g.gerente) ?? []), g.area])
  return [...grupos]
}

function Vacio({ buscando, vista }: { buscando: boolean; vista: VistaAreas }) {
  const textos: Record<VistaAreas, string> = {
    sin_aprobador: 'Todas las áreas tienen quién apruebe sus solicitudes.',
    todas: 'Aún no hay áreas. Créalas con “Nueva área” o “Actualizar desde el AD”.',
    vacias: 'Todas las áreas tienen personas o solicitudes.',
    desactivadas: 'Ninguna área desactivada.',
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
      <p className="text-sm font-medium">{buscando ? 'Sin resultados' : 'Nada pendiente aquí'}</p>
      <p className="max-w-xs text-xs text-pretty text-muted-foreground">
        {buscando ? 'Ninguna área coincide con la búsqueda.' : textos[vista]}
      </p>
    </div>
  )
}
