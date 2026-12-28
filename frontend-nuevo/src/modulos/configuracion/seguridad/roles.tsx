import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, useBlocker } from '@tanstack/react-router'
import { ChevronRight, Lock, Pencil, Plus, Shield, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirmar } from '@/compartido/confirmar'
import { Campo, FormularioDePanel, PanelLateral } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { Seleccion } from '@/compartido/seleccion'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import {
  agruparPermisos,
  API_ROLES,
  cambiosDePermisos,
  filtrarGrupos,
  type BusquedaSeguridad,
  type Matriz,
  type Rol,
} from './modelo'

const ruta = getRouteApi('/con-sesion/configuracion/seguridad')
const CONSULTA = ['seguridad', 'roles'] as const

/** El listado viene por páginas: aquí se ven todos juntos (son pocos) */
async function todosLosRoles(): Promise<Rol[]> {
  const primera = await api.get<Pagina<Rol>>(API_ROLES, { pagina: '1' })
  const demas = await Promise.all(
    Array.from({ length: primera.ultimaPagina - 1 }, (_, i) =>
      api.get<Pagina<Rol>>(API_ROLES, { pagina: String(i + 2) }),
    ),
  )
  return [primera, ...demas].flatMap((p) => p.datos)
}

const cuantosUsuarios = (n: number) => (n === 1 ? '1 usuario' : `${n} usuarios`)

/** Los roles y, al lado, los permisos del que está abierto */
export function Roles() {
  const busqueda = ruta.useSearch() as BusquedaSeguridad
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const { puede } = useSesion()
  const [creando, setCreando] = useState(false)
  const roles = useQuery({ queryKey: [...CONSULTA, 'lista'], queryFn: todosLosRoles })
  const matriz = useQuery({
    queryKey: [...CONSULTA, 'permisos'],
    queryFn: () => api.get<Matriz>(`${API_ROLES}/permisos`),
  })
  const abrir = (r: number | undefined) =>
    navigate({ search: (p) => ({ ...p, r }), replace: true, resetScroll: false })

  const error = roles.error ?? matriz.error
  if (error) {
    return (
      <p role="alert" className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
        {ErrorApi.desde(error).message}
      </p>
    )
  }
  if (!roles.data || !matriz.data) return <Skeleton className="h-80 w-full" />

  // Primero los que más se usan
  const lista = [...roles.data].sort(
    (a, b) => b.usuarios - a.usuarios || a.nombre.localeCompare(b.nombre),
  )
  const abierto = lista.find((r) => r.id === busqueda.r)
  const panel = abierto ? (
    <PermisosDelRol
      key={abierto.id}
      rol={abierto}
      matriz={matriz.data}
      alEliminar={() => void abrir(undefined)}
    />
  ) : null

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
      <section
        aria-label="Lista de roles"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex items-center gap-2 border-b p-3">
          <p className="flex-1 text-sm text-muted-foreground">{lista.length} roles</p>
          {puede('seguridad.roles.crear') && (
            <Button size="sm" className="h-8" onClick={() => setCreando(true)}>
              <Plus aria-hidden />
              Nuevo rol
            </Button>
          )}
        </div>
        <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
          {lista.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                aria-current={busqueda.r === r.id ? 'true' : undefined}
                onClick={() => void abrir(r.id)}
                className={cn(
                  'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                  busqueda.r === r.id ? 'bg-accent' : 'hover:bg-muted/60',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">{r.nombre}</span>
                    {r.protegido && (
                      <Lock
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-label="Del sistema"
                      />
                    )}
                  </span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {r.permisos.length} permisos
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums',
                    r.usuarios
                      ? 'bg-muted text-muted-foreground'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
                  )}
                >
                  {r.usuarios ? cuantosUsuarios(r.usuarios) : 'Sin usuarios'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {ancha ? (
        <section
          aria-label="Rol abierto"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {panel ?? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <Shield className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm font-medium">Elige un rol</p>
              <p className="max-w-64 text-xs text-pretty text-muted-foreground">
                Aquí ves qué puede hacer quien lo tiene y lo cambias.
              </p>
            </div>
          )}
        </section>
      ) : (
        <Sheet open={!!panel} onOpenChange={(a) => !a && void abrir(undefined)}>
          <SheetContent side="bottom" className="h-[92dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Rol</SheetTitle>
            <SheetDescription className="sr-only">Sus permisos.</SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}

      <PanelLateral abierto={creando} alCerrar={() => setCreando(false)}>
        <NuevoRol
          roles={lista}
          copiaDe={abierto?.id}
          alTerminar={() => setCreando(false)}
          alCrear={(id) => void abrir(id)}
        />
      </PanelLateral>
    </div>
  )
}

function PermisosDelRol({
  rol,
  matriz,
  alEliminar,
}: {
  rol: Rol
  matriz: Matriz
  alEliminar: () => void
}) {
  const { puede } = useSesion()
  const queryClient = useQueryClient()
  const [confirmar, dialogo] = useConfirmar()
  const [marcados, setMarcados] = useState(() => new Set(rol.permisos))
  const [texto, setTexto] = useState('')
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(new Set())
  const [renombrando, setRenombrando] = useState(false)
  const [guardando, setGuardando] = useState(false)

  const grupos = useMemo(() => agruparPermisos(matriz.permisos), [matriz.permisos])
  const titulos = useMemo(
    () => new Map(grupos.flatMap((g) => g.acciones.map((a) => [a.id, `${g.titulo}: ${a.titulo}`]))),
    [grupos],
  )
  const propios = useMemo(() => new Set(matriz.propios), [matriz.propios])
  const visibles = filtrarGrupos(grupos, texto)
  const { agrega, quita } = cambiosDePermisos(rol.permisos, marcados)
  const hayCambios = agrega.length + quita.length > 0
  const puedeEditar = puede('seguridad.roles.editar')

  // Salir con cambios (otro rol, otra pestaña, otra pantalla): se pregunta antes de perderlos
  useBlocker({
    shouldBlockFn: async () =>
      !(await confirmar({
        titulo: 'Hay cambios sin guardar',
        mensaje: `Los permisos que cambiaste en ${rol.nombre} se perderán.`,
        textoConfirmar: 'Descartar cambios',
        peligroso: true,
      })),
    enableBeforeUnload: hayCambios,
    disabled: !hayCambios || guardando,
  })

  /** Solo se da o quita lo que uno mismo tiene, y al rol del sistema no se le quita nada */
  const bloqueado = (a: { id: number; nombre: string }) =>
    !puedeEditar ||
    (!matriz.sinLimite && !propios.has(a.nombre)) ||
    (rol.protegido && rol.permisos.includes(a.id))

  const poner = (ids: number[], si: boolean) =>
    setMarcados((previo) => {
      const nuevo = new Set(previo)
      for (const id of ids) {
        if (si) nuevo.add(id)
        else nuevo.delete(id)
      }
      return nuevo
    })

  const guardar = async () => {
    setGuardando(true)
    try {
      await api.put(`${API_ROLES}/${rol.id}`, { nombre: rol.nombre, permisos: [...marcados] })
      toast.success('Permisos guardados.')
      await queryClient.invalidateQueries({ queryKey: CONSULTA })
    } catch (e) {
      const error = ErrorApi.desde(e)
      toast.error(Object.values(error.errores)[0] ?? error.message)
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = async () => {
    const si = await confirmar({
      titulo: `Eliminar el rol ${rol.nombre}`,
      mensaje: rol.usuarios
        ? `${cuantosUsuarios(rol.usuarios)} ${rol.usuarios === 1 ? 'perderá' : 'perderán'} estos permisos. No se puede deshacer.`
        : 'Nadie lo tiene. No se puede deshacer.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) return
    // Lo que se estuviera marcando ya no importa: no se pregunta por ello al salir
    setGuardando(true)
    try {
      await api.delete(`${API_ROLES}/${rol.id}`)
      toast.success('Rol eliminado.')
      alEliminar()
      void queryClient.invalidateQueries({ queryKey: CONSULTA })
    } catch (e) {
      setGuardando(false)
      const error = ErrorApi.desde(e)
      toast.error(Object.values(error.errores)[0] ?? error.message)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-col gap-2 border-b p-3 pr-14 lg:pr-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{rol.nombre}</h2>
            <p className="text-sm text-pretty text-muted-foreground">
              {marcados.size} de {matriz.permisos.length} permisos ·{' '}
              {rol.protegido
                ? 'rol del sistema: no se renombra, no se elimina ni pierde permisos'
                : rol.usuarios
                  ? `lo que cambies afecta a ${cuantosUsuarios(rol.usuarios)}`
                  : 'nadie lo tiene'}
            </p>
          </div>
          {puedeEditar && !rol.protegido && (
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              aria-label="Cambiar el nombre"
              onClick={() => setRenombrando(true)}
            >
              <Pencil aria-hidden />
            </Button>
          )}
          {puede('seguridad.roles.eliminar') && !rol.protegido && (
            <Button
              size="icon"
              variant="ghost"
              className="size-8 text-destructive"
              aria-label="Eliminar el rol"
              onClick={() => void eliminar()}
            >
              <Trash2 aria-hidden />
            </Button>
          )}
        </div>
        <Input
          type="search"
          className="h-8"
          aria-label="Buscar un permiso"
          placeholder="Buscar un permiso: devolver, líneas…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {visibles.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">Ningún permiso coincide.</p>
        )}
        {visibles.map((g, i) => {
          const abierto = !!texto.trim() || abiertos.has(g.clave)
          const total = grupos.find((x) => x.clave === g.clave)?.acciones ?? g.acciones
          const tiene = total.filter((a) => marcados.has(a.id)).length
          const libres = g.acciones.filter((a) => !bloqueado(a))
          const todos = libres.length > 0 && libres.every((a) => marcados.has(a.id))
          return (
            <section key={g.clave} aria-label={`${g.modulo}: ${g.titulo}`}>
              {visibles[i - 1]?.modulo !== g.modulo && (
                <h3 className="border-b bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                  {g.modulo}
                </h3>
              )}
              <div className="border-b">
                <button
                  type="button"
                  aria-expanded={abierto}
                  onClick={() =>
                    setAbiertos((previo) => {
                      const nuevo = new Set(previo)
                      if (!nuevo.delete(g.clave)) nuevo.add(g.clave)
                      return nuevo
                    })
                  }
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/60"
                >
                  <ChevronRight
                    className={cn('size-4 text-muted-foreground', abierto && 'rotate-90')}
                    aria-hidden
                  />
                  <span className="flex-1">{g.titulo}</span>
                  <span
                    className={cn(
                      'text-xs tabular-nums',
                      tiene ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {tiene} de {total.length}
                  </span>
                </button>
                {abierto && (
                  <div className="flex flex-wrap gap-1.5 px-3 pb-3 pl-9">
                    {g.acciones.map((a) => (
                      <label
                        key={a.id}
                        title={
                          bloqueado(a) && puedeEditar && !rol.protegido
                            ? 'No puedes darlo ni quitarlo: tú no lo tienes'
                            : undefined
                        }
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 text-sm transition-colors hover:bg-muted/60 has-disabled:cursor-default has-disabled:opacity-60 has-focus-visible:outline-2 has-focus-visible:outline-ring',
                          marcados.has(a.id) && 'border-primary/50 bg-primary/5',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-3.5 accent-primary"
                          checked={marcados.has(a.id)}
                          disabled={bloqueado(a)}
                          onChange={(e) => poner([a.id], e.target.checked)}
                        />
                        {a.titulo}
                      </label>
                    ))}
                    {libres.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() =>
                          poner(
                            libres.map((a) => a.id),
                            !todos,
                          )
                        }
                      >
                        {todos ? 'Quitar todos' : 'Marcar todos'}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </section>
          )
        })}
      </div>

      {hayCambios && (
        <footer className="flex flex-col gap-2 border-t p-3">
          <div className="max-h-24 overflow-y-auto text-sm" aria-live="polite">
            {agrega.length > 0 && (
              <p>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  Agrega {agrega.length}:
                </span>{' '}
                {agrega.map((id) => titulos.get(id)).join(', ')}
              </p>
            )}
            {quita.length > 0 && (
              <p>
                <span className="font-medium text-destructive">Quita {quita.length}:</span>{' '}
                {quita.map((id) => titulos.get(id)).join(', ')}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={guardando}
              onClick={() => setMarcados(new Set(rol.permisos))}
            >
              Descartar
            </Button>
            <Button size="sm" disabled={guardando} onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
        </footer>
      )}

      <PanelLateral abierto={renombrando} alCerrar={() => setRenombrando(false)}>
        <Renombrar rol={rol} alTerminar={() => setRenombrando(false)} />
      </PanelLateral>
      {dialogo}
    </div>
  )
}

/** Guardar un formulario de rol: los errores de sus campos, en su sitio */
function useGuardarRol(alTerminar: () => void) {
  const queryClient = useQueryClient()
  const [guardando, setGuardando] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const guardar = async (pedido: () => Promise<unknown>, aviso: string) => {
    setGuardando(true)
    setErrores({})
    try {
      await pedido()
      toast.success(aviso)
      void queryClient.invalidateQueries({ queryKey: CONSULTA })
      alTerminar()
    } catch (e) {
      const error = ErrorApi.desde(e)
      if (error.estado === 422) setErrores(error.errores)
      else toast.error(error.message)
    } finally {
      setGuardando(false)
    }
  }
  return { guardando, errores, guardar }
}

function Botones({
  guardando,
  texto,
  alCancelar,
}: {
  guardando: boolean
  texto: string
  alCancelar: () => void
}) {
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="flex-1"
        disabled={guardando}
        onClick={alCancelar}
      >
        Cancelar
      </Button>
      <Button type="submit" className="flex-1" disabled={guardando}>
        {guardando ? 'Guardando…' : texto}
      </Button>
    </>
  )
}

/** Un rol nuevo, vacío o con los permisos de otro; después se ajustan en su panel */
function NuevoRol({
  roles,
  copiaDe,
  alTerminar,
  alCrear,
}: {
  roles: Rol[]
  copiaDe?: number
  alTerminar: () => void
  alCrear: (id: number) => void
}) {
  const [nombre, setNombre] = useState('')
  const [base, setBase] = useState(copiaDe ? String(copiaDe) : '')
  const { guardando, errores, guardar } = useGuardarRol(alTerminar)
  return (
    <FormularioDePanel
      titulo="Nuevo rol"
      descripcion="Después de crearlo ajustas sus permisos. Nadie lo tiene hasta que se lo des en Personas y usuarios."
      alEnviar={() =>
        void guardar(async () => {
          const permisos = roles.find((r) => String(r.id) === base)?.permisos ?? []
          const { id } = await api.post<{ id: number }>(API_ROLES, { nombre, permisos })
          alCrear(id)
        }, 'Rol creado.')
      }
      pie={<Botones guardando={guardando} texto="Crear rol" alCancelar={alTerminar} />}
    >
      <Campo etiqueta="Nombre" htmlFor="rol-nombre" error={errores.nombre}>
        <Input
          id="rol-nombre"
          maxLength={255}
          value={nombre}
          aria-invalid={!!errores.nombre || undefined}
          onChange={(e) => setNombre(e.target.value)}
        />
      </Campo>
      <Campo etiqueta="Empezar con los permisos de" htmlFor="rol-base" error={errores.permisos}>
        <Seleccion
          id="rol-base"
          valor={base}
          alCambiar={setBase}
          opciones={[
            { valor: '', titulo: 'Ninguno: empezar vacío' },
            ...roles.map((r) => ({
              valor: String(r.id),
              titulo: `${r.nombre} · ${r.permisos.length} permisos`,
            })),
          ]}
        />
      </Campo>
    </FormularioDePanel>
  )
}

function Renombrar({ rol, alTerminar }: { rol: Rol; alTerminar: () => void }) {
  const [nombre, setNombre] = useState(rol.nombre)
  const { guardando, errores, guardar } = useGuardarRol(alTerminar)
  return (
    <FormularioDePanel
      titulo="Cambiar el nombre del rol"
      descripcion="Sus permisos y quienes lo tienen no cambian."
      alEnviar={() =>
        // Con los permisos ya guardados: lo que se esté marcando se guarda aparte
        void guardar(
          () => api.put(`${API_ROLES}/${rol.id}`, { nombre, permisos: rol.permisos }),
          'Nombre cambiado.',
        )
      }
      pie={<Botones guardando={guardando} texto="Guardar" alCancelar={alTerminar} />}
    >
      <Campo etiqueta="Nombre" htmlFor="rol-renombrar" error={errores.nombre ?? errores.permisos}>
        <Input
          id="rol-renombrar"
          maxLength={255}
          value={nombre}
          aria-invalid={!!errores.nombre || undefined}
          onChange={(e) => setNombre(e.target.value)}
        />
      </Campo>
    </FormularioDePanel>
  )
}
