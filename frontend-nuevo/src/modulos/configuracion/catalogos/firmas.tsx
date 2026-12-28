import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { AlertTriangle, PenLine, Power, Trash2, Upload, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirmar } from '@/compartido/confirmar'
import { useDeshacer } from '@/compartido/deshacer'
import { Campo } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { LienzoFirma } from '@/modulos/inventario/actas/lienzo-firma'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import type { Pagina } from '@/nucleo/pagina'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import type { BusquedaCatalogos, Catalogo } from './definiciones'
import { estadoDeFirma, type FilaFirma, type TecnicoTi } from './firmas-modelo'

const ruta = getRouteApi('/con-sesion/configuracion/catalogos')

const ESTADOS = {
  activa: { texto: 'Activa', clase: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' },
  inactiva: { texto: 'Inactiva', clase: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' },
  sin: { texto: 'Sin firma', clase: 'bg-destructive/10 text-destructive' },
} as const

/**
 * Firmas de TI: la firma de cada técnico, que sale en sus actas y en los informes de mantenimiento y de baja. Sin
 * una firma activa no pueden enviarlos.
 */
export function FirmasDeTi({ catalogo }: { catalogo: Catalogo }) {
  const busqueda = ruta.useSearch() as BusquedaCatalogos
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()

  const tecnicos = useQuery({
    queryKey: ['catalogos', 'firmas', 'tecnicos'],
    queryFn: () => api.get<TecnicoTi[]>(`${catalogo.api}/tecnicos`),
  })
  const firmas = useQuery({
    queryKey: ['catalogos', 'firmas', 'lista'],
    queryFn: async () => {
      // Son pocas: se traen todas las páginas
      const primera = await api.get<Pagina<FilaFirma>>(catalogo.api, { pagina: '1' })
      const resto = await Promise.all(
        Array.from({ length: primera.ultimaPagina - 1 }, (_, i) =>
          api.get<Pagina<FilaFirma>>(catalogo.api, { pagina: String(i + 2) }),
        ),
      )
      return [primera, ...resto].flatMap((p) => p.datos)
    },
  })

  const lista = tecnicos.data ?? []
  const nadieActiva = !!tecnicos.data && !lista.some((t) => t.activa)
  const elegido = lista.find((t) => t.userId === busqueda.id) ?? null
  const firma = elegido?.firmaId
    ? (firmas.data?.find((f) => f.id === elegido.firmaId) ?? null)
    : null
  const abrir = (id: number | undefined) =>
    navigate({ search: (p) => ({ ...p, id }), replace: true, resetScroll: false })

  const panel =
    elegido && (!elegido.firmaId || firmas.data) ? (
      <PanelFirma
        key={`${elegido.userId}-${elegido.firmaId ?? 'nueva'}`}
        api_={catalogo.api}
        tecnico={elegido}
        firma={firma}
        alCerrar={() => abrir(undefined)}
      />
    ) : null

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]">
      <Encabezado titulo="Firmas de TI" />
      <section
        aria-label="Técnicos de TI"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-1 border-b p-3">
          <p className="text-sm text-pretty text-muted-foreground">
            Sale en las actas y en los informes de mantenimiento y de baja. Sin una firma activa, el
            técnico no puede enviarlos.
          </p>
        </div>
        {nadieActiva && (
          <p className="flex items-start gap-2 border-b bg-destructive/10 px-3 py-2 text-sm text-pretty text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            Nadie de TI tiene una firma activa: no se pueden enviar informes de mantenimiento.
          </p>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tecnicos.isError ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              {ErrorApi.desde(tecnicos.error).message}
            </p>
          ) : !tecnicos.data ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : lista.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              Nadie tiene el permiso de ver el detalle de los equipos.
            </p>
          ) : (
            <ul>
              {lista.map((t) => {
                const estado = ESTADOS[estadoDeFirma(t)]
                return (
                  <li key={t.userId} className="border-t first:border-t-0">
                    <button
                      type="button"
                      aria-current={busqueda.id === t.userId ? 'true' : undefined}
                      onClick={() => abrir(t.userId)}
                      className={cn(
                        'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                        busqueda.id === t.userId ? 'bg-accent' : 'hover:bg-muted/60',
                      )}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                        <UserRound className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{t.nombre}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {t.cargo ?? t.correo}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                          estado.clase,
                        )}
                      >
                        {estado.texto}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {ancha ? (
        <aside
          aria-label="Firma del técnico"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {panel ?? (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <PenLine className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">Elige un técnico</p>
                <p className="max-w-56 text-xs text-pretty text-muted-foreground">
                  Se abre aquí su firma: se dibuja o se sube una imagen.
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!panel} onOpenChange={(a) => !a && abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Firma</SheetTitle>
            <SheetDescription className="sr-only">La firma del técnico.</SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}

/** La firma de un técnico: verla, activarla, cambiarla (dibujada o subida) o crearla */
function PanelFirma({
  api_,
  tecnico,
  firma,
  alCerrar,
}: {
  api_: string
  tecnico: TecnicoTi
  firma: FilaFirma | null
  alCerrar: () => void
}) {
  const queryClient = useQueryClient()
  const { puede } = useSesion()
  const [confirmar, dialogo] = useConfirmar()
  const deshacer = useDeshacer()
  const [editando, setEditando] = useState(!firma)
  const [datos, setDatos] = useState({
    nombreMostrar: firma?.nombreMostrar ?? tecnico.nombre.toUpperCase(),
    cargo: firma?.cargo ?? tecnico.cargo ?? '',
    emailContacto: firma?.emailContacto ?? tecnico.correo ?? '',
  })
  const [imagen, setImagen] = useState<string | null>(null)
  const [modo, setModo] = useState<'dibujar' | 'subir'>('dibujar')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)
  const archivo = useRef<HTMLInputElement>(null)
  const puedeEditar = puede(
    firma ? 'inventario.firmas-usuarios.editar' : 'inventario.firmas-usuarios.crear',
  )

  const recargar = () => queryClient.invalidateQueries({ queryKey: ['catalogos', 'firmas'] })

  const subir = (f: File | undefined) => {
    if (!f) return
    if (!/^image\/(png|jpe?g)$/.test(f.type)) {
      toast.error('La firma debe ser PNG o JPG.')
      return
    }
    const lector = new FileReader()
    lector.onload = () => setImagen(String(lector.result))
    lector.readAsDataURL(f)
  }

  const guardar = async () => {
    setGuardando(true)
    setErrores({})
    const cuerpo = {
      userId: tecnico.userId,
      ...datos,
      notas: firma?.notas ?? null,
      activo: firma ? firma.activo : true,
      firmaBase64: imagen,
    }
    try {
      if (firma) {
        await api.put(`${api_}/${firma.id}`, cuerpo)
        toast.success('Firma guardada.')
      } else {
        await api.post(api_, cuerpo)
        toast.success('Firma registrada y activa.')
      }
      void recargar()
    } catch (e) {
      const error = ErrorApi.desde(e)
      setErrores(error.errores ?? {})
      toast.error(error.message)
    } finally {
      setGuardando(false)
    }
  }

  const cambiarEstado = async () => {
    if (!firma) return
    try {
      const r = await api.patch<{ activo: boolean }>(`${api_}/${firma.id}/estado`)
      toast.success(r.activo ? 'Firma activada.' : 'Firma desactivada.')
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  const eliminar = async () => {
    if (!firma) return
    const si = await confirmar({
      titulo: `Eliminar la firma de ${tecnico.nombre}`,
      mensaje:
        'Va a la papelera. Las actas e informes ya firmados la conservan; los nuevos no se podrán enviar hasta que tenga otra.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (!si) return
    try {
      await api.delete(`${api_}/${firma.id}`)
      toast.success('Firma enviada a la papelera.', deshacer('firmas-usuarios', firma.id))
      void recargar()
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  const estado = ESTADOS[estadoDeFirma(tecnico)]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-2 border-b px-4 py-3 pr-14 lg:pr-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-balance">{tecnico.nombre}</h2>
          <p className="truncate text-sm text-muted-foreground">{tecnico.correo}</p>
        </div>
        <span
          className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', estado.clase)}
        >
          {estado.texto}
        </span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {firma && !editando && (
          <>
            <div className="rounded-lg border bg-white p-3">
              <img
                src={urlApi(`${api_}/${firma.id}/imagen`)}
                alt={`Firma de ${tecnico.nombre}`}
                className="mx-auto h-24 object-contain"
              />
            </div>
            <dl className="grid gap-2 text-sm">
              {(
                [
                  ['Nombre en la firma', firma.nombreMostrar],
                  ['Cargo', firma.cargo],
                  ['Correo de contacto', firma.emailContacto],
                ] as const
              ).map(([titulo, valor]) => (
                <div key={titulo}>
                  <dt className="text-xs text-muted-foreground">{titulo}</dt>
                  <dd>{valor || '—'}</dd>
                </div>
              ))}
            </dl>
            {!firma.activo && (
              <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
                Está inactiva: actívala para que pueda enviar actas e informes.
              </p>
            )}
          </>
        )}

        {editando && (
          <>
            <Campo
              etiqueta="Nombre en la firma"
              htmlFor="firma-nombre"
              error={errores.nombreMostrar}
            >
              <Input
                id="firma-nombre"
                value={datos.nombreMostrar}
                aria-invalid={!!errores.nombreMostrar}
                onChange={(e) => setDatos((d) => ({ ...d, nombreMostrar: e.target.value }))}
              />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="Cargo" htmlFor="firma-cargo" error={errores.cargo}>
                <Input
                  id="firma-cargo"
                  value={datos.cargo}
                  onChange={(e) => setDatos((d) => ({ ...d, cargo: e.target.value }))}
                />
              </Campo>
              <Campo
                etiqueta="Correo de contacto"
                htmlFor="firma-correo"
                error={errores.emailContacto}
              >
                <Input
                  id="firma-correo"
                  type="email"
                  value={datos.emailContacto}
                  onChange={(e) => setDatos((d) => ({ ...d, emailContacto: e.target.value }))}
                />
              </Campo>
            </div>
            <Campo
              etiqueta="Firma"
              error={errores.firmaBase64}
              ayuda={firma ? 'Si no dibujas ni subes otra, se queda la que tiene.' : undefined}
            >
              <div role="radiogroup" aria-label="Cómo poner la firma" className="flex gap-1">
                {(
                  [
                    ['dibujar', 'Dibujarla'],
                    ['subir', 'Subir una imagen'],
                  ] as const
                ).map(([valor, titulo]) => (
                  <button
                    key={valor}
                    type="button"
                    role="radio"
                    aria-checked={modo === valor}
                    onClick={() => {
                      setModo(valor)
                      setImagen(null)
                    }}
                    className={cn(
                      'rounded-md px-3 py-1 text-sm transition-colors',
                      modo === valor
                        ? 'bg-accent font-medium text-accent-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    {titulo}
                  </button>
                ))}
              </div>
              {modo === 'dibujar' ? (
                <LienzoFirma alCambiar={setImagen} invalido={!!errores.firmaBase64} />
              ) : (
                <div className="flex flex-col gap-2">
                  <input
                    ref={archivo}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="sr-only"
                    onChange={(e) => subir(e.target.files?.[0])}
                  />
                  {imagen ? (
                    <div className="rounded-lg border bg-white p-3">
                      <img
                        src={imagen}
                        alt="Firma elegida"
                        className="mx-auto h-24 object-contain"
                      />
                    </div>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => archivo.current?.click()}
                  >
                    <Upload aria-hidden />
                    {imagen ? 'Elegir otra' : 'Elegir imagen'}
                  </Button>
                </div>
              )}
            </Campo>
          </>
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t p-3">
        {editando ? (
          <>
            <Button size="sm" disabled={guardando || !puedeEditar} onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : firma ? 'Guardar' : 'Registrar firma'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => (firma ? setEditando(false) : alCerrar())}
            >
              Cancelar
            </Button>
          </>
        ) : (
          <>
            {puede('inventario.firmas-usuarios.editar') && (
              <>
                <Button size="sm" variant="outline" onClick={() => setEditando(true)}>
                  <PenLine aria-hidden />
                  Cambiar
                </Button>
                <Button
                  size="sm"
                  variant={firma?.activo ? 'outline' : 'default'}
                  onClick={() => void cambiarEstado()}
                >
                  <Power aria-hidden />
                  {firma?.activo ? 'Desactivar' : 'Activar'}
                </Button>
              </>
            )}
            <span className="flex-1" />
            {puede('inventario.firmas-usuarios.eliminar') && (
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() => void eliminar()}
              >
                <Trash2 aria-hidden />
                Eliminar
              </Button>
            )}
          </>
        )}
      </footer>
      {dialogo}
    </div>
  )
}
