import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import {
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Link2,
  Link2Off,
  Plus,
  Power,
  RefreshCw,
  SearchX,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { toast } from 'sonner'
import { Encabezado } from '@/diseno/encabezado'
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
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Buscador } from '@/compartido/bandeja'
import { useConfirmar } from '@/compartido/confirmar'
import { usePantallaAncha } from '@/compartido/pantalla'
import { api, ErrorApi } from '@/nucleo/api'
import { fechaHora } from '@/nucleo/formato'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { UsuariosDeMicrosoft } from '../seguridad/microsoft'
import { PanelCatalogo } from './catalogos'
import type { BusquedaCatalogos, Catalogo, Fila } from './definiciones'
import {
  API_PYU,
  compararCargos,
  estadoDelUsuario,
  iniciales,
  rolesAGuardar,
  type ConteosDirectorio,
  type FilaDirectorio,
  type RolDeUsuario,
  type UsuarioDeNexus,
  type UsuarioLibre,
  type VistaDirectorio,
} from './personas-modelo'
import { nombreApp } from '@/nucleo/marca'

const ruta = getRouteApi('/con-sesion/configuracion/catalogos')
const CONSULTA = ['catalogos', 'personas'] as const

const VISTAS: { id: VistaDirectorio; titulo: string; soloUsuarios?: boolean }[] = [
  { id: 'todas', titulo: 'Todas' },
  { id: 'con', titulo: 'Con usuario' },
  { id: 'sin', titulo: 'Sin usuario' },
  { id: 'sinp', titulo: 'Usuarios sin persona', soloUsuarios: true },
]

const INSIGNIAS = {
  activo: {
    texto: 'Usuario activo',
    clase: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  },
  inactivo: {
    texto: 'Usuario inactivo',
    clase: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  sin: { texto: 'Sin usuario', clase: 'bg-muted text-muted-foreground' },
  sinPersona: {
    texto: 'Sin persona',
    clase: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
} as const

/**
 * Personas y usuarios en una sola lista: cada persona con su usuario de Nexus, las que no tienen y los usuarios que
 * no son de ninguna persona. El panel junta los datos de la persona con su usuario (roles, estado, unir o separar).
 */
export function PersonasYUsuarios({ catalogo }: { catalogo: Catalogo }) {
  const busqueda = ruta.useSearch() as BusquedaCatalogos
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const { puede } = useSesion()
  const buscador = useRef<HTMLInputElement>(null)
  const vista: VistaDirectorio = busqueda.vista ?? 'todas'
  const pagina = busqueda.pagina ?? 1
  const veUsuarios = puede('seguridad.usuarios.ver')
  const [sincronizando, setSincronizando] = useState(false)

  const lista = useQuery({
    queryKey: [...CONSULTA, 'lista', vista, busqueda.q ?? '', pagina],
    queryFn: () =>
      api.get<Pagina<FilaDirectorio>>(API_PYU, {
        vista,
        busqueda: busqueda.q,
        pagina: String(pagina),
      }),
    placeholderData: (previo) => previo,
  })
  const conteos = useQuery({
    queryKey: [...CONSULTA, 'conteos'],
    queryFn: () => api.get<ConteosDirectorio>(`${API_PYU}/conteos`),
  })

  const cambiar = (cambios: Partial<BusquedaCatalogos>, reemplazar = false) =>
    navigate({ search: (p) => ({ ...p, ...cambios }), replace: reemplazar })
  const abrir = (cambios: Pick<BusquedaCatalogos, 'id' | 'u'>) =>
    navigate({
      search: (p) => ({ ...p, id: cambios.id, u: cambios.u }),
      replace: true,
      resetScroll: false,
    })
  const cerrar = () => abrir({})

  const b = lista.data
  const persona =
    typeof busqueda.id === 'number'
      ? (b?.datos.find((f) => f.tipo === 'PERSONA' && f.id === busqueda.id) ?? null)
      : null
  const usuarioSuelto = busqueda.u
    ? (b?.datos.find((f) => f.tipo === 'USUARIO' && f.id === busqueda.u) ?? null)
    : null

  const panel =
    busqueda.id === 'nuevo' ? (
      <PanelCatalogo
        key="nueva"
        catalogo={catalogo}
        fila={null}
        alCerrar={cerrar}
        alCrear={(id) => abrir({ id: id ?? undefined })}
      />
    ) : persona ? (
      <PanelCatalogo
        key={`persona-${persona.id}`}
        catalogo={catalogo}
        fila={persona as unknown as Fila}
        alCerrar={cerrar}
        alCrear={() => {}}
        extra={<UsuarioDeLaPersona persona={persona} />}
      />
    ) : usuarioSuelto ? (
      <PanelUsuarioSinPersona
        key={`usuario-${usuarioSuelto.id}`}
        usuario={usuarioSuelto}
        alUnir={(personaId) => abrir({ id: personaId })}
      />
    ) : null

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
      <Encabezado titulo="Personas">
        {veUsuarios && puede('seguridad.usuarios.crear') && (
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setSincronizando(true)}
          >
            <RefreshCw aria-hidden />
            Sincronizar
          </Button>
        )}
        {puede('organizacion.personas.crear') && (
          <Button size="sm" className="h-8" onClick={() => abrir({ id: 'nuevo' })}>
            <Plus aria-hidden />
            Nueva persona
          </Button>
        )}
      </Encabezado>
      <Dialog open={sincronizando} onOpenChange={setSincronizando}>
        <DialogContent className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl [&_section]:rounded-none [&_section]:border-0 [&_section>header]:pr-14">
          <DialogTitle className="sr-only">Sincronizar con Microsoft</DialogTitle>
          <DialogDescription className="sr-only">
            Se revisan los cambios y después se aplican.
          </DialogDescription>
          <UsuariosDeMicrosoft />
        </DialogContent>
      </Dialog>
      <section
        aria-label="Lista de personas y usuarios"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-2 border-b p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Buscador
              className="sm:w-72"
              ref={buscador}
              etiqueta="Buscar personas y usuarios"
              ejemplo="Nombre, documento o correo"
              valor={busqueda.q ?? ''}
              alCambiar={(q) => cambiar({ q: q || undefined, pagina: undefined }, true)}
            />
          </div>
          <nav
            aria-label="Vistas"
            className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]"
          >
            {VISTAS.filter((v) => !v.soloUsuarios || veUsuarios).map((v) => (
              <button
                key={v.id}
                type="button"
                aria-current={vista === v.id ? 'page' : undefined}
                onClick={() =>
                  cambiar({ vista: v.id === 'todas' ? undefined : v.id, pagina: undefined })
                }
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                  vista === v.id
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {v.titulo}
                {conteos.data && (
                  <span className="text-xs tabular-nums opacity-80">{conteos.data[v.id]}</span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {lista.isError ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              {ErrorApi.desde(lista.error).message}
            </p>
          ) : !b ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : b.datos.length === 0 ? (
            <div className="grid place-items-center p-10 text-center">
              <div className="flex flex-col items-center gap-2">
                <SearchX className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">
                  {busqueda.q ? 'Nada coincide con la búsqueda.' : 'No hay nadie en esta vista.'}
                </p>
              </div>
            </div>
          ) : (
            <ul>
              {b.datos.map((f) => {
                const abierta = f.tipo === 'PERSONA' ? busqueda.id === f.id : busqueda.u === f.id
                const insignia = INSIGNIAS[estadoDelUsuario(f)]
                const detalle =
                  f.tipo === 'USUARIO'
                    ? f.correo
                    : [
                        f.numeroDocumento && `${f.tipoDocumento ?? 'DNI'} ${f.numeroDocumento}`,
                        f.empresa,
                        f.sede,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                return (
                  <li key={`${f.tipo}-${f.id}`} className="border-t first:border-t-0">
                    <button
                      type="button"
                      aria-current={abierta ? 'true' : undefined}
                      onClick={() => abrir(f.tipo === 'PERSONA' ? { id: f.id } : { u: f.id })}
                      className={cn(
                        'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                        abierta ? 'bg-accent' : 'hover:bg-muted/60',
                      )}
                    >
                      <span
                        className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground"
                        aria-hidden
                      >
                        {iniciales(f.nombre)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block truncate text-sm font-medium',
                            !f.estado && 'text-muted-foreground',
                          )}
                        >
                          {f.nombre}
                        </span>
                        {detalle && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {detalle}
                          </span>
                        )}
                      </span>
                      {f.tipo === 'PERSONA' && f.equipos > 0 && (
                        <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:block">
                          {f.equipos} {f.equipos === 1 ? 'equipo' : 'equipos'}
                        </span>
                      )}
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                          insignia.clase,
                        )}
                      >
                        {insignia.texto}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {b && b.ultimaPagina > 1 && (
          <footer className="flex items-center justify-end gap-1 border-t px-3 py-1.5 text-xs text-muted-foreground">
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
          </footer>
        )}
      </section>

      {ancha ? (
        <aside
          aria-label="Persona o usuario abierto"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {panel ?? (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <UsersRound className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">Elige a alguien</p>
                <p className="max-w-56 text-xs text-pretty text-muted-foreground">
                  Se abren aquí sus datos y su usuario de {nombreApp()}: roles, estado y a quién
                  está unido.
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!panel} onOpenChange={(a) => !a && cerrar()}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Persona</SheetTitle>
            <SheetDescription className="sr-only">Sus datos y su usuario.</SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}

/** El usuario de Nexus de la persona, o unirle uno si no tiene */
function UsuarioDeLaPersona({ persona }: { persona: FilaDirectorio }) {
  const { puede } = useSesion()
  const [uniendo, setUniendo] = useState(false)
  return (
    <section className="flex flex-col gap-2 rounded-lg border p-3">
      <h3 className="text-xs font-medium text-muted-foreground">Usuario de {nombreApp()}</h3>
      {persona.usuarioId ? (
        <Usuario
          usuarioId={persona.usuarioId}
          correo={persona.usuarioCorreo}
          activo={!!persona.usuarioActivo}
          personaId={persona.id}
          cargo={persona.cargo}
        />
      ) : (
        <>
          <p className="text-sm text-pretty text-muted-foreground">
            No tiene usuario: entra a {nombreApp()} cuando ingrese con Microsoft, o se le une uno
            que no sea de nadie.
          </p>
          {puede('organizacion.personas.asignar-usuario') && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => setUniendo(true)}
            >
              <Link2 aria-hidden />
              Unir a un usuario
            </Button>
          )}
        </>
      )}
      {uniendo && <UnirUsuario persona={persona} alCerrar={() => setUniendo(false)} />}
    </section>
  )
}

/** Un usuario sin persona (una sala, un proveedor o alguien que falta unir) */
function PanelUsuarioSinPersona({
  usuario,
  alUnir,
}: {
  usuario: FilaDirectorio
  alUnir: (personaId: number) => void
}) {
  const { puede } = useSesion()
  const [uniendo, setUniendo] = useState(false)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3 pr-14 lg:pr-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
          <UserRound className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-balance">{usuario.nombre}</h2>
          <p className="truncate text-sm text-muted-foreground">{usuario.correo}</p>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
          No es de ninguna persona: si es alguien, únelo a su persona; si es una sala o un
          proveedor, déjalo así.
        </p>
        <section className="flex flex-col gap-2 rounded-lg border p-3">
          <h3 className="text-xs font-medium text-muted-foreground">Usuario de {nombreApp()}</h3>
          <Usuario
            usuarioId={usuario.id}
            correo={usuario.correo}
            activo={usuario.estado}
            personaId={null}
            cargo={null}
          />
        </section>
      </div>
      {puede('organizacion.personas.asignar-usuario') && (
        <footer className="border-t p-3">
          <Button size="sm" variant="outline" onClick={() => setUniendo(true)}>
            <Link2 aria-hidden />
            Unir a una persona
          </Button>
        </footer>
      )}
      {uniendo && (
        <UnirPersona usuario={usuario} alCerrar={() => setUniendo(false)} alUnir={alUnir} />
      )}
    </div>
  )
}

/** Su puesto en Microsoft y si dice lo mismo que su ficha: así TI sabe si avisar a RR.HH. o corregir el AD */
export function PuestoDeMicrosoft({
  puesto,
  cargo,
  conPersona,
}: {
  puesto: string | null
  cargo: string | null
  conPersona: boolean
}) {
  const comparacion = compararCargos(cargo, puesto)
  const falta = comparacion === 'faltaEnMicrosoft'
  return (
    <div className="flex flex-col gap-1 border-y py-2">
      <p className="text-xs text-muted-foreground">Puesto en Microsoft</p>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={cn(falta && 'text-muted-foreground')}>{falta ? 'Sin dato' : puesto}</span>
        {conPersona && comparacion === 'iguales' && (
          <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
            Igual que en su ficha
          </span>
        )}
        {conPersona && comparacion === 'distintos' && (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:text-amber-200">
            No coincide
          </span>
        )}
      </p>
      {falta ? (
        <p className="text-xs text-pretty text-muted-foreground">
          Llega cuando ingresa o al sincronizar. Si sigue sin dato, falta ponerlo en el AD.
        </p>
      ) : conPersona && comparacion === 'distintos' ? (
        <p className="text-xs text-pretty text-muted-foreground">
          Su ficha dice “{cargo}”. Si la ficha está mal, avisa a RR.HH.; si no, corrige el puesto en
          el AD.
        </p>
      ) : conPersona && comparacion === 'faltaEnFicha' ? (
        <p className="text-xs text-pretty text-muted-foreground">
          Su ficha no tiene cargo: avisa a RR.HH. o elígelo arriba.
        </p>
      ) : null}
    </div>
  )
}

/** El usuario: cuenta, último ingreso, roles, activar o desactivar y separarlo de la persona */
function Usuario({
  usuarioId,
  correo,
  activo,
  personaId,
  cargo,
}: {
  usuarioId: number
  correo: string | null
  activo: boolean
  personaId: number | null
  /** El de su ficha, para compararlo con el de Microsoft */
  cargo: string | null
}) {
  const queryClient = useQueryClient()
  const { puede } = useSesion()
  const [confirmar, dialogo] = useConfirmar()
  const [editandoRoles, setEditandoRoles] = useState(false)
  const detalle = useQuery({
    queryKey: [...CONSULTA, 'usuario', usuarioId],
    queryFn: () => api.get<UsuarioDeNexus>(`${API_PYU}/usuarios/${usuarioId}`),
    enabled: puede('seguridad.usuarios.ver'),
  })
  const d = detalle.data
  const estaActivo = d?.activo ?? activo
  const recargar = () => queryClient.invalidateQueries({ queryKey: CONSULTA })

  const cambiarEstado = async () => {
    if (estaActivo) {
      const si = await confirmar({
        titulo: 'Desactivar el usuario',
        mensaje: `Ya no podrá entrar a ${nombreApp()} hasta que se active de nuevo.`,
        textoConfirmar: 'Desactivar',
        peligroso: true,
      })
      if (!si) return
    }
    try {
      const r = await api.put<{ activo: boolean }>(`${API_PYU}/usuarios/${usuarioId}/estado`, {
        activo: !estaActivo,
      })
      toast.success(r.activo ? 'Usuario activado.' : 'Usuario desactivado.')
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  const separar = async () => {
    if (!personaId) return
    const si = await confirmar({
      titulo: 'Separar el usuario de la persona',
      mensaje:
        'La persona queda sin usuario y el usuario pasa a "Usuarios sin persona". Se puede volver a unir.',
      textoConfirmar: 'Separar',
      peligroso: true,
    })
    if (!si) return
    try {
      await api.put(`${API_PYU}/personas/${personaId}/usuario`, { usuarioId: null })
      toast.success('La persona quedó sin usuario.')
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="truncate">{d?.correo ?? correo}</p>
      {detalle.isError ? (
        <p className="text-xs text-muted-foreground">{ErrorApi.desde(detalle.error).message}</p>
      ) : detalle.isLoading ? (
        <Skeleton className="h-10 w-full" />
      ) : d ? (
        <>
          <p className="text-xs text-muted-foreground">
            {d.microsoft ? 'Cuenta de Microsoft' : `Cuenta de ${nombreApp()}`} ·{' '}
            {d.activo ? 'activo' : 'inactivo'} · último ingreso:{' '}
            {d.ultimoIngreso ? fechaHora(d.ultimoIngreso) : 'sin registro'}
          </p>
          {d.microsoft && (
            <PuestoDeMicrosoft
              puesto={d.cargoMicrosoft}
              cargo={cargo}
              conPersona={personaId != null}
            />
          )}
          <div className="flex flex-wrap gap-1">
            {d.roles.length ? (
              d.roles.map((r) => (
                <span key={r.id} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                  {r.nombre}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">Sin roles</span>
            )}
          </div>
        </>
      ) : null}
      <div className="flex flex-wrap gap-2 pt-1">
        {puede('seguridad.usuarios.editar') && d && (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditandoRoles(true)}>
            <KeyRound aria-hidden />
            Roles
          </Button>
        )}
        {puede('seguridad.usuarios.cambiar-estado') && (
          <Button type="button" variant="outline" size="sm" onClick={() => void cambiarEstado()}>
            <Power aria-hidden />
            {estaActivo ? 'Desactivar' : 'Activar'}
          </Button>
        )}
        {personaId && puede('organizacion.personas.asignar-usuario') && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => void separar()}
          >
            <Link2Off aria-hidden />
            Separar
          </Button>
        )}
      </div>
      {editandoRoles && d && <EditarRoles usuario={d} alCerrar={() => setEditandoRoles(false)} />}
      {dialogo}
    </div>
  )
}

/** Los roles del usuario: solo se cambian los que quien edita puede dar */
function EditarRoles({ usuario, alCerrar }: { usuario: UsuarioDeNexus; alCerrar: () => void }) {
  const queryClient = useQueryClient()
  const actuales = usuario.roles.map((r) => r.id)
  const [elegidos, setElegidos] = useState(actuales)
  const [guardando, setGuardando] = useState(false)
  const roles = useQuery({
    queryKey: [...CONSULTA, 'roles'],
    queryFn: () => api.get<RolDeUsuario[]>(`${API_PYU}/roles`),
  })

  const guardar = async () => {
    if (!roles.data) return
    setGuardando(true)
    try {
      await api.put(`${API_PYU}/usuarios/${usuario.id}/roles`, {
        roles: rolesAGuardar(roles.data, actuales, elegidos),
      })
      toast.success('Roles guardados.')
      void queryClient.invalidateQueries({ queryKey: CONSULTA })
      alCerrar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Roles de {usuario.nombre}</DialogTitle>
          <DialogDescription>
            Lo que puede hacer en {nombreApp()}. Los que tú no puedes dar salen bloqueados.
          </DialogDescription>
        </DialogHeader>
        {roles.isError ? (
          <p className="text-sm text-muted-foreground">{ErrorApi.desde(roles.error).message}</p>
        ) : !roles.data ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <div role="group" aria-label="Roles" className="flex flex-wrap gap-1.5">
            {roles.data.map((r) => {
              const elegido = elegidos.includes(r.id)
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={elegido}
                  disabled={!r.asignable}
                  onClick={() =>
                    setElegidos((e) => (elegido ? e.filter((x) => x !== r.id) : [...e, r.id]))
                  }
                  className={cn(
                    'rounded-full border px-3 py-1 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                    elegido
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'text-muted-foreground hover:bg-muted',
                  )}
                >
                  {r.nombre}
                </button>
              )
            })}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button disabled={guardando || !roles.data} onClick={() => void guardar()}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Elegir, entre los usuarios que no son de nadie, el que se une a la persona */
function UnirUsuario({ persona, alCerrar }: { persona: FilaDirectorio; alCerrar: () => void }) {
  const queryClient = useQueryClient()
  const [texto, setTexto] = useState(persona.nombre.split(/[\s,]+/)[0] ?? '')
  const usuarios = useQuery({
    queryKey: [...CONSULTA, 'usuarios-libres', texto],
    queryFn: () => api.get<UsuarioLibre[]>(`${API_PYU}/usuarios-libres`, { busqueda: texto }),
    placeholderData: (previo) => previo,
  })

  const unir = async (usuarioId: number) => {
    try {
      await api.put(`${API_PYU}/personas/${persona.id}/usuario`, { usuarioId })
      toast.success('Usuario unido a la persona.')
      void queryClient.invalidateQueries({ queryKey: CONSULTA })
      alCerrar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="gap-0 p-0">
        <DialogHeader className="p-4">
          <DialogTitle>Unir un usuario a {persona.nombre}</DialogTitle>
          <DialogDescription>Salen los usuarios que no son de ninguna persona.</DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} className="border-t">
          <CommandInput placeholder="Nombre o correo" value={texto} onValueChange={setTexto} />
          <CommandList className="max-h-72">
            <CommandEmpty>{usuarios.isLoading ? 'Cargando…' : 'Nadie coincide.'}</CommandEmpty>
            <CommandGroup>
              {(usuarios.data ?? []).map((u) => (
                <CommandItem key={u.id} value={String(u.id)} onSelect={() => void unir(u.id)}>
                  <span className="min-w-0">
                    <span className="block truncate">
                      {u.nombre}
                      {!u.activo && ' (inactivo)'}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{u.correo}</span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

/** Elegir la persona (sin usuario) a la que se une un usuario suelto */
function UnirPersona({
  usuario,
  alCerrar,
  alUnir,
}: {
  usuario: FilaDirectorio
  alCerrar: () => void
  alUnir: (personaId: number) => void
}) {
  const queryClient = useQueryClient()
  const [texto, setTexto] = useState(usuario.nombre.split(/[\s@.]+/)[0] ?? '')
  const personas = useQuery({
    queryKey: [...CONSULTA, 'sin-usuario', texto],
    queryFn: () => api.get<Pagina<FilaDirectorio>>(API_PYU, { vista: 'sin', busqueda: texto }),
    placeholderData: (previo) => previo,
  })

  const unir = async (persona: FilaDirectorio) => {
    try {
      await api.put(`${API_PYU}/personas/${persona.id}/usuario`, { usuarioId: usuario.id })
      toast.success(`Usuario unido a ${persona.nombre}.`)
      await queryClient.invalidateQueries({ queryKey: CONSULTA })
      alCerrar()
      alUnir(persona.id)
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="gap-0 p-0">
        <DialogHeader className="p-4">
          <DialogTitle>Unir {usuario.nombre} a una persona</DialogTitle>
          <DialogDescription>Salen las personas que aún no tienen usuario.</DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} className="border-t">
          <CommandInput
            placeholder="Nombre, documento o correo"
            value={texto}
            onValueChange={setTexto}
          />
          <CommandList className="max-h-72">
            <CommandEmpty>{personas.isLoading ? 'Cargando…' : 'Nadie coincide.'}</CommandEmpty>
            <CommandGroup>
              {(personas.data?.datos ?? []).map((p) => (
                <CommandItem key={p.id} value={String(p.id)} onSelect={() => void unir(p)}>
                  <span className="min-w-0">
                    <span className="block truncate">{p.nombre}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[p.numeroDocumento, p.empresa].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
