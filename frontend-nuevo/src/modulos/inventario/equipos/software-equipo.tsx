import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Check, Minus, Pencil, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { API_EQUIPOS, type ConfiguracionesDelEquipo, type DetalleEquipo } from './modelo'
import { Tarjeta } from './tarjeta'

/** Pestaña Software y configuración: sistema operativo, aplicaciones y el checklist de configuraciones */
export function SoftwareEquipo({ e }: { e: DetalleEquipo }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tarjeta titulo="Sistema operativo y aplicaciones">
        <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3 text-sm">
          <span className="font-medium">
            {e.sistemaOperativo?.nombre ?? 'Sin sistema operativo'}
          </span>
          {e.sistemaOperativo && (
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                e.osLicenciado
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
              )}
            >
              {e.osLicenciado ? 'Licenciado' : 'Sin licencia'}
            </span>
          )}
        </div>
        {e.aplicaciones.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Sin aplicaciones registradas.</p>
        ) : (
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Aplicaciones">
            {e.aplicaciones.map((a) => (
              <li
                key={a.id}
                className="flex items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1 text-xs"
              >
                {a.esAntivirus && (
                  <ShieldCheck className="size-3 text-emerald-600" aria-label="Antivirus" />
                )}
                {a.nombre}
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
      <Configuraciones etiqueta={e.etiqueta} />
    </div>
  )
}

/** El checklist de configuraciones (el mismo del acta de entrega), al día, y su edición */
function Configuraciones({ etiqueta }: { etiqueta: string }) {
  const { puede } = useSesion()
  const ruta = `${API_EQUIPOS}/${encodeURIComponent(etiqueta)}/configuraciones`
  const clave = ['equipos', 'configuraciones', etiqueta]
  const estado = useQuery({
    queryKey: clave,
    queryFn: () => api.get<ConfiguracionesDelEquipo>(ruta),
  })
  const queryClient = useQueryClient()
  const [borrador, setBorrador] = useState<Record<string, boolean> | null>(null)

  const guardar = useMutation({
    mutationFn: (marcas: Record<string, boolean>) =>
      api.put<ConfiguracionesDelEquipo>(ruta, marcas),
    onSuccess: (nuevo) => {
      queryClient.setQueryData(clave, nuevo)
      void queryClient.invalidateQueries({ queryKey: ['equipos', 'cambios', etiqueta] })
      setBorrador(null)
      toast.success('Configuración guardada.')
    },
    onError: (error) => toast.error(ErrorApi.desde(error).message),
  })

  const actual = estado.data
  const hechas = actual?.items.filter((i) => i.marcado).length ?? 0

  return (
    <Tarjeta
      titulo="Configuraciones"
      subtitulo={
        actual &&
        `${hechas} de ${actual.items.length} hechas · las del checklist del acta de entrega`
      }
      acciones={
        actual &&
        puede('inventario.equipos.editar') && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Editar las configuraciones"
            title="Editar"
            onClick={() =>
              setBorrador(Object.fromEntries(actual.items.map((i) => [i.clave, i.marcado])))
            }
          >
            <Pencil aria-hidden />
          </Button>
        )
      }
    >
      {estado.isError ? (
        <p className="text-sm text-muted-foreground">{ErrorApi.desde(estado.error).message}</p>
      ) : !actual ? (
        <Skeleton className="h-20 w-full" />
      ) : (
        <>
          <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {actual.items.map((item) => (
              <li
                key={item.clave}
                className={cn(
                  'flex items-start gap-2 text-sm',
                  !item.marcado && 'text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full',
                    item.marcado
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-muted',
                  )}
                  aria-hidden
                >
                  {item.marcado ? <Check className="size-3" /> : <Minus className="size-3" />}
                </span>
                <span>
                  {item.texto}
                  <span className="sr-only">: {item.marcado ? 'hecho' : 'pendiente'}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            {actual.fechaVerificacion
              ? `${actual.acta ? `Del acta ${actual.acta},` : 'Verificado'} el ${fecha(actual.fechaVerificacion)} por ${actual.verificadoPor ?? '—'}`
              : 'Sin verificar'}
          </p>
        </>
      )}

      <Dialog open={!!borrador} onOpenChange={(abierto) => !abierto && setBorrador(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Configuraciones de {etiqueta}</DialogTitle>
            <DialogDescription>
              Marca lo que está configurado en el equipo. Son las mismas del checklist del acta de
              entrega.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            {actual?.items.map((item) => (
              <div key={item.clave} className="flex items-center justify-between gap-3">
                <Label htmlFor={`conf-${item.clave}`} className="cursor-pointer font-normal">
                  {item.texto}
                </Label>
                <Switch
                  id={`conf-${item.clave}`}
                  checked={!!borrador?.[item.clave]}
                  onCheckedChange={(valor) =>
                    setBorrador((previo) => ({ ...previo, [item.clave]: valor }))
                  }
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBorrador(null)}>
              Cancelar
            </Button>
            <Button
              disabled={guardar.isPending}
              onClick={() => borrador && guardar.mutate(borrador)}
            >
              {guardar.isPending ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tarjeta>
  )
}
