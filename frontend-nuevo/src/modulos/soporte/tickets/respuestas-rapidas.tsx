import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Pencil, Plus, Settings2, Trash2, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { api, ErrorApi } from '@/nucleo/api'
import {
  API_RESPUESTAS,
  completar,
  consultaRespuestas,
  type DatosParaCompletar,
  type RespuestaRapida,
} from './modelo'

/** Botón del cuadro de respuesta: busca una respuesta rápida y la pone en el mensaje (ya completada) */
export function ElegirRespuesta({
  datos,
  textoActual,
  alElegir,
}: {
  datos: DatosParaCompletar
  /** Lo escrito: se puede guardar como respuesta nueva */
  textoActual: string
  alElegir: (texto: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [administrar, setAdministrar] = useState<{ nueva?: string } | null>(null)
  const respuestas = useQuery({ ...consultaRespuestas, enabled: abierto })

  return (
    <>
      <Popover open={abierto} onOpenChange={setAbierto}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8" aria-label="Respuestas rápidas">
            <Zap aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-0" align="start" side="top">
          <Command>
            <CommandInput placeholder="Buscar respuesta rápida" />
            <CommandList>
              {respuestas.isPending ? (
                <p className="p-3 text-sm text-muted-foreground">Cargando…</p>
              ) : respuestas.data?.length === 0 ? (
                <p className="p-3 text-sm text-pretty text-muted-foreground">
                  Aún no hay respuestas rápidas. Guarda las que más escribes y úsalas con un clic.
                </p>
              ) : (
                <CommandEmpty>Nada coincide.</CommandEmpty>
              )}
              {!!respuestas.data?.length && (
                <CommandGroup heading="Respuestas rápidas">
                  {respuestas.data.map((r) => (
                    <CommandItem
                      key={r.id}
                      value={`${r.titulo} ${r.cuerpo}`}
                      onSelect={() => {
                        setAbierto(false)
                        alElegir(completar(r.cuerpo, datos))
                      }}
                      className="flex-col items-start gap-0.5"
                    >
                      <span className="font-medium">{r.titulo}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{r.cuerpo}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              <CommandSeparator />
              <CommandGroup>
                {textoActual.trim().length > 0 && (
                  <CommandItem
                    value="guardar lo escrito como respuesta rapida"
                    onSelect={() => {
                      setAbierto(false)
                      setAdministrar({ nueva: textoActual.trim() })
                    }}
                  >
                    <Plus aria-hidden />
                    Guardar lo escrito como respuesta
                  </CommandItem>
                )}
                <CommandItem
                  value="administrar respuestas rapidas"
                  onSelect={() => {
                    setAbierto(false)
                    setAdministrar({})
                  }}
                >
                  <Settings2 aria-hidden />
                  Administrar respuestas
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {administrar && (
        <AdministrarRespuestas nueva={administrar.nueva} alCerrar={() => setAdministrar(null)} />
      )}
    </>
  )
}

/** Las respuestas rápidas del equipo: crear, corregir y quitar, sin salir del ticket */
export function AdministrarRespuestas({
  nueva,
  alCerrar,
}: {
  /** Texto con el que empieza una respuesta nueva */
  nueva?: string
  alCerrar: () => void
}) {
  const queryClient = useQueryClient()
  const respuestas = useQuery(consultaRespuestas)
  const [confirmar, dialogo] = useConfirmar()
  const [editando, setEditando] = useState<{ id?: number; titulo: string; cuerpo: string } | null>(
    nueva !== undefined ? { titulo: '', cuerpo: nueva } : null,
  )
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  const refrescar = () => queryClient.invalidateQueries({ queryKey: consultaRespuestas.queryKey })

  const guardar = async () => {
    if (!editando) return
    setGuardando(true)
    try {
      const datos = { titulo: editando.titulo, cuerpo: editando.cuerpo }
      if (editando.id) await api.put(`${API_RESPUESTAS}/${editando.id}`, datos)
      else await api.post(API_RESPUESTAS, datos)
      await refrescar()
      toast.success(editando.id ? 'Respuesta corregida.' : 'Respuesta guardada.')
      setEditando(null)
      setErrores({})
    } catch (e) {
      const error = ErrorApi.desde(e)
      if (Object.keys(error.errores).length) {
        setErrores(error.errores)
      } else {
        toast.error(error.message)
      }
    } finally {
      setGuardando(false)
    }
  }

  const quitar = async (r: RespuestaRapida) => {
    const si = await confirmar({
      titulo: `Quitar "${r.titulo}"`,
      mensaje: 'Deja de estar disponible para todo el equipo de TI.',
      textoConfirmar: 'Quitar',
    })
    if (!si) return
    try {
      await api.delete(`${API_RESPUESTAS}/${r.id}`)
      await refrescar()
      toast.success('Respuesta quitada.')
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && alCerrar()}>
      {dialogo}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Respuestas rápidas</DialogTitle>
          <DialogDescription>
            Son del equipo de TI. Usa {'{nombre}'}, {'{codigo}'} y {'{tecnico}'}: se completan con
            los datos del ticket.
          </DialogDescription>
        </DialogHeader>

        {editando ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rr-titulo">Nombre</Label>
              <Input
                id="rr-titulo"
                maxLength={80}
                placeholder="p. ej., Reiniciar el equipo"
                value={editando.titulo}
                aria-invalid={!!errores.titulo || undefined}
                onChange={(e) => setEditando({ ...editando, titulo: e.target.value })}
              />
              {errores.titulo && <p className="text-sm text-destructive">{errores.titulo}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rr-cuerpo">Texto</Label>
              <Textarea
                id="rr-cuerpo"
                rows={5}
                maxLength={4000}
                placeholder="Hola {nombre}, …"
                value={editando.cuerpo}
                aria-invalid={!!errores.cuerpo || undefined}
                onChange={(e) => setEditando({ ...editando, cuerpo: e.target.value })}
              />
              {errores.cuerpo && <p className="text-sm text-destructive">{errores.cuerpo}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={guardando}
                onClick={() => {
                  setEditando(null)
                  setErrores({})
                }}
              >
                Cancelar
              </Button>
              <Button disabled={guardando} onClick={() => void guardar()}>
                {guardando ? 'Guardando…' : 'Guardar'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <ul className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-lg border">
              {respuestas.data?.length === 0 && (
                <li className="p-4 text-center text-sm text-muted-foreground">
                  Aún no hay respuestas rápidas.
                </li>
              )}
              {respuestas.data?.map((r) => (
                <li key={r.id} className="flex items-start gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{r.titulo}</p>
                    <p className="line-clamp-2 text-xs text-pretty text-muted-foreground">
                      {r.cuerpo}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`Corregir ${r.titulo}`}
                    onClick={() => setEditando(r)}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`Quitar ${r.titulo}`}
                    onClick={() => void quitar(r)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              className="self-start"
              onClick={() => setEditando({ titulo: '', cuerpo: '' })}
            >
              <Plus aria-hidden />
              Nueva respuesta
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
