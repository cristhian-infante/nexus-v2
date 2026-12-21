import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Search, Wand2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Campo } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import {
  API_MANTENIMIENTOS,
  ESTADOS_INFORME,
  TONOS,
  consultaOpciones,
  repartirFechas,
  type Candidato,
  type DetalleProgramacion,
  type EstadoInforme,
  type GuardarProgramacion,
} from './modelo'

interface Elegido {
  equipoId: number
  etiqueta: string
  descripcion: string | null
  sede: string | null
  persona: string | null
  fecha: string
  /** Ya tiene informe enviado: no se quita ni se cambia su fecha */
  fijo?: EstadoInforme
}

const sinTildes = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/**
 * Programar (o editar) un mantenimiento en dos pasos: los datos y el técnico; luego los equipos, con sus fechas
 * repartidas de lunes a viernes en el periodo (se pueden cambiar).
 */
export function ProgramarMantenimiento({
  editar,
  alCerrar,
  alGuardar,
}: {
  editar?: DetalleProgramacion
  alCerrar: () => void
  alGuardar: (id: number) => void
}) {
  const opciones = useQuery(consultaOpciones)
  const candidatos = useQuery({
    queryKey: ['mantenimientos', 'candidatos'],
    queryFn: () => api.get<Candidato[]>(`${API_MANTENIMIENTOS}/candidatos`),
    staleTime: 60_000,
  })
  const [paso, setPaso] = useState<1 | 2>(1)
  const [datos, setDatos] = useState({
    nombre: editar?.nombre ?? '',
    tipo: editar?.tipo ?? 'PREVENTIVO',
    tecnicoId: editar?.tecnicoId ?? null,
    fechaInicio: editar?.fechaInicio ?? '',
    fechaFin: editar?.fechaFin ?? '',
    mensaje: editar?.mensaje ?? '',
  } as Omit<GuardarProgramacion, 'equipos'>)
  const [elegidos, setElegidos] = useState<Elegido[]>(
    () =>
      editar?.equipos
        .filter((e) => e.estado !== 'CANCELADO')
        .map((e) => ({
          equipoId: e.equipoId,
          etiqueta: e.etiqueta,
          descripcion: e.descripcion,
          sede: e.sede,
          persona: e.persona,
          fecha: e.fecha,
          fijo: e.estado === 'PENDIENTE' ? undefined : e.estado,
        })) ?? [],
  )
  const [buscar, setBuscar] = useState('')
  const [sede, setSede] = useState<string>('todas')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  const poner = (cambios: Partial<typeof datos>) => {
    setDatos((p) => ({ ...p, ...cambios }))
    setErrores({})
  }

  const sedes = useMemo(
    () =>
      [...new Set((candidatos.data ?? []).map((c) => c.sede).filter(Boolean) as string[])].sort(),
    [candidatos.data],
  )
  const yaElegidos = new Set(elegidos.map((e) => e.equipoId))
  const disponibles = (candidatos.data ?? []).filter(
    (c) =>
      !yaElegidos.has(c.id) &&
      (sede === 'todas' || c.sede === sede) &&
      (!buscar.trim() ||
        sinTildes(`${c.etiqueta} ${c.descripcion ?? ''} ${c.persona ?? ''}`).includes(
          sinTildes(buscar.trim()),
        )),
  )

  /** Reparte de nuevo las fechas de los que aún se pueden mover */
  const repartir = (lista: Elegido[]) => {
    const movibles = lista.filter((e) => !e.fijo)
    const fechas = repartirFechas(datos.fechaInicio, datos.fechaFin, movibles.length)
    let i = 0
    return lista.map((e) => (e.fijo ? e : { ...e, fecha: fechas[i++] }))
  }

  const agregar = (lista: Candidato[]) => {
    setElegidos((previos) =>
      repartir([
        ...previos,
        ...lista.map((c) => ({
          equipoId: c.id,
          etiqueta: c.etiqueta,
          descripcion: c.descripcion,
          sede: c.sede,
          persona: c.persona,
          fecha: '',
        })),
      ]),
    )
    setErrores({})
  }

  const validarPaso1 = () => {
    const e: Record<string, string> = {}
    if (!datos.nombre.trim()) e.nombre = 'Ponle un nombre.'
    if (!datos.tecnicoId) e.tecnicoId = 'Elige quién lo hará.'
    if (!datos.fechaInicio) e.fechaInicio = 'Pon el inicio.'
    if (!datos.fechaFin) e.fechaFin = 'Pon el fin.'
    else if (datos.fechaInicio && datos.fechaFin < datos.fechaInicio)
      e.fechaFin = 'El fin no puede ser antes del inicio.'
    setErrores(e)
    if (Object.keys(e).length === 0) {
      // Si cambió el periodo, las fechas que quedaron fuera se reparten de nuevo
      if (
        elegidos.some((x) => !x.fijo && (x.fecha < datos.fechaInicio || x.fecha > datos.fechaFin))
      )
        setElegidos(repartir)
      setPaso(2)
    }
  }

  const guardar = async () => {
    setGuardando(true)
    try {
      const cuerpo: GuardarProgramacion = {
        ...datos,
        nombre: datos.nombre.trim(),
        mensaje: datos.mensaje.trim(),
        equipos: elegidos.map((e) => ({ equipoId: e.equipoId, fecha: e.fecha })),
      }
      const r = editar
        ? await api.put<DetalleProgramacion>(`${API_MANTENIMIENTOS}/${editar.id}`, cuerpo)
        : await api.post<{ id: number }>(API_MANTENIMIENTOS, cuerpo)
      toast.success(
        editar
          ? 'Programación actualizada.'
          : 'Programado. Se avisó al técnico y a los usuarios de los equipos.',
      )
      alGuardar(r.id)
    } catch (e) {
      const error = ErrorApi.desde(e)
      setErrores(error.errores)
      if (
        ['nombre', 'tipo', 'tecnicoId', 'fechaInicio', 'fechaFin', 'mensaje'].some(
          (c) => error.errores[c],
        )
      )
        setPaso(1)
      else if (!Object.keys(error.errores).length) toast.error(error.message)
    } finally {
      setGuardando(false)
    }
  }

  const errorDeEquipo = (i: number) =>
    errores[`equipos.${i}.fecha`] ?? errores[`equipos.${i}.equipoId`]

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {editar ? `Editar ${editar.codigo}` : 'Programar mantenimiento'}
          </DialogTitle>
          <DialogDescription>
            Paso {paso} de 2 · {paso === 1 ? 'Qué, quién y cuándo' : 'Los equipos y sus fechas'}
          </DialogDescription>
        </DialogHeader>

        {paso === 1 ? (
          <div className="grid gap-4 overflow-y-auto sm:grid-cols-2">
            <Campo etiqueta="Nombre" htmlFor="prog-nombre" error={errores.nombre}>
              <Input
                id="prog-nombre"
                autoFocus
                placeholder="Preventivo enero · sede Lima"
                value={datos.nombre}
                aria-invalid={!!errores.nombre || undefined}
                onChange={(e) => poner({ nombre: e.target.value })}
              />
            </Campo>
            <Campo etiqueta="Tipo" htmlFor="prog-tipo" error={errores.tipo}>
              <Select value={datos.tipo} onValueChange={(tipo) => poner({ tipo })}>
                <SelectTrigger id="prog-tipo" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {opciones.data?.tipos.map((t) => (
                    <SelectItem key={t.valor} value={t.valor}>
                      {t.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
            <Campo etiqueta="Técnico" htmlFor="prog-tecnico" error={errores.tecnicoId}>
              <Select
                value={datos.tecnicoId ? String(datos.tecnicoId) : ''}
                onValueChange={(v) => poner({ tecnicoId: Number(v) })}
              >
                <SelectTrigger
                  id="prog-tecnico"
                  className="w-full"
                  aria-invalid={!!errores.tecnicoId || undefined}
                >
                  <SelectValue placeholder="Quién lo hará" />
                </SelectTrigger>
                <SelectContent>
                  {opciones.data?.tecnicos.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
            <div className="grid grid-cols-2 gap-2">
              <Campo etiqueta="Desde" htmlFor="prog-inicio" error={errores.fechaInicio}>
                <Input
                  id="prog-inicio"
                  type="date"
                  value={datos.fechaInicio}
                  aria-invalid={!!errores.fechaInicio || undefined}
                  onChange={(e) => poner({ fechaInicio: e.target.value })}
                />
              </Campo>
              <Campo etiqueta="Hasta" htmlFor="prog-fin" error={errores.fechaFin}>
                <Input
                  id="prog-fin"
                  type="date"
                  min={datos.fechaInicio || undefined}
                  value={datos.fechaFin}
                  aria-invalid={!!errores.fechaFin || undefined}
                  onChange={(e) => poner({ fechaFin: e.target.value })}
                />
              </Campo>
            </div>
            <div className="sm:col-span-2">
              <Campo
                etiqueta="Mensaje para los usuarios (opcional)"
                htmlFor="prog-mensaje"
                error={errores.mensaje}
              >
                <Textarea
                  id="prog-mensaje"
                  rows={3}
                  maxLength={2000}
                  placeholder="Dejen sus equipos encendidos y con la sesión cerrada."
                  value={datos.mensaje}
                  onChange={(e) => poner({ mensaje: e.target.value })}
                />
              </Campo>
            </div>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto md:grid-cols-2 md:overflow-hidden">
            <section className="flex min-h-0 flex-col gap-2" aria-label="Equipos para agregar">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    className="pl-8"
                    placeholder="Etiqueta, equipo o persona"
                    aria-label="Buscar equipos"
                    value={buscar}
                    onChange={(e) => setBuscar(e.target.value)}
                  />
                </div>
                <Select value={sede} onValueChange={setSede}>
                  <SelectTrigger className="w-36" aria-label="Sede">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas las sedes</SelectItem>
                    {sedes.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {disponibles.length} {disponibles.length === 1 ? 'equipo' : 'equipos'}
                </span>
                <span className="flex-1" />
                {disponibles.length > 0 && (buscar.trim() || sede !== 'todas') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7"
                    onClick={() => agregar(disponibles)}
                  >
                    <Plus aria-hidden />
                    Agregar {disponibles.length === 1 ? 'este' : `los ${disponibles.length}`}
                  </Button>
                )}
              </div>
              <ul className="min-h-40 flex-1 overflow-y-auto rounded-lg border md:max-h-none">
                {!candidatos.data ? (
                  <li className="flex flex-col gap-1 p-2">
                    {Array.from({ length: 5 }, (_, i) => (
                      <Skeleton key={i} className="h-9 w-full" />
                    ))}
                  </li>
                ) : (
                  disponibles.slice(0, 100).map((c) => (
                    <li key={c.id} className="border-t first:border-t-0">
                      <button
                        type="button"
                        onClick={() => agregar([c])}
                        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-muted/60"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">
                            <span className="font-mono text-xs">{c.etiqueta}</span> {c.descripcion}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[c.persona ?? 'Sin usuario', c.sede].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </button>
                    </li>
                  ))
                )}
                {candidatos.data && disponibles.length > 100 && (
                  <li className="border-t px-2.5 py-2 text-xs text-muted-foreground">
                    Y {disponibles.length - 100} más: busca o elige una sede.
                  </li>
                )}
              </ul>
            </section>

            <section className="flex min-h-0 flex-col gap-2" aria-label="Equipos programados">
              <div className="flex h-9 items-center gap-2">
                <h3 className="text-sm font-medium">
                  Programados{' '}
                  <span className="text-muted-foreground tabular-nums">{elegidos.length}</span>
                </h3>
                <span className="flex-1" />
                {elegidos.some((e) => !e.fijo) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-muted-foreground"
                    title={`Lunes a viernes, del ${fecha(datos.fechaInicio)} al ${fecha(datos.fechaFin)}`}
                    onClick={() => setElegidos(repartir)}
                  >
                    <Wand2 aria-hidden />
                    Repartir fechas
                  </Button>
                )}
              </div>
              {errores.equipos && <p className="text-sm text-destructive">{errores.equipos}</p>}
              <ul className="min-h-40 flex-1 overflow-y-auto rounded-lg border">
                {elegidos.length === 0 ? (
                  <li className="px-3 py-10 text-center text-sm text-pretty text-muted-foreground">
                    Elige los equipos a la izquierda: uno por uno o todos los de una sede.
                  </li>
                ) : (
                  elegidos.map((e, i) => (
                    <li key={e.equipoId} className="border-t px-2.5 py-1.5 first:border-t-0">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">
                            <span className="font-mono text-xs">{e.etiqueta}</span>{' '}
                            <span className="text-muted-foreground">
                              {e.persona ?? 'Sin usuario'}
                            </span>
                          </span>
                        </span>
                        {e.fijo ? (
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[11px] font-medium',
                              TONOS[ESTADOS_INFORME[e.fijo].tono],
                            )}
                            title="Ya tiene informe: no se quita ni se cambia su fecha"
                          >
                            {fecha(e.fecha)} · {ESTADOS_INFORME[e.fijo].nombre}
                          </span>
                        ) : (
                          <>
                            <Input
                              type="date"
                              className="h-8 w-36"
                              aria-label={`Fecha de ${e.etiqueta}`}
                              min={datos.fechaInicio}
                              max={datos.fechaFin}
                              value={e.fecha}
                              aria-invalid={!!errorDeEquipo(i) || undefined}
                              onChange={(ev) => {
                                const f = ev.target.value
                                setElegidos((l) =>
                                  l.map((x) =>
                                    x.equipoId === e.equipoId ? { ...x, fecha: f } : x,
                                  ),
                                )
                                setErrores({})
                              }}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              aria-label={`Quitar ${e.etiqueta}`}
                              onClick={() =>
                                setElegidos((l) => l.filter((x) => x.equipoId !== e.equipoId))
                              }
                            >
                              <X aria-hidden />
                            </Button>
                          </>
                        )}
                      </div>
                      {errorDeEquipo(i) && (
                        <p className="mt-0.5 text-xs text-destructive">{errorDeEquipo(i)}</p>
                      )}
                    </li>
                  ))
                )}
              </ul>
            </section>
          </div>
        )}

        {errores.general && <p className="text-sm text-destructive">{errores.general}</p>}
        <DialogFooter>
          {paso === 1 ? (
            <>
              <Button variant="outline" onClick={alCerrar}>
                Cancelar
              </Button>
              <Button onClick={validarPaso1}>Siguiente: equipos</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setPaso(1)}>
                Atrás
              </Button>
              <Button disabled={guardando || elegidos.length === 0} onClick={() => void guardar()}>
                {guardando
                  ? 'Guardando…'
                  : editar
                    ? 'Guardar cambios'
                    : `Programar ${elegidos.length} ${elegidos.length === 1 ? 'equipo' : 'equipos'}`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
