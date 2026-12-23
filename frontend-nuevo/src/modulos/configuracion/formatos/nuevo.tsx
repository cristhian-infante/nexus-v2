import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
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
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { api } from '@/nucleo/api'
import { API_FORMATOS, EQUIPOS, type DetalleDeFormato, type ResumenDeFormato } from './modelo'

/** Crear un formato: cuándo se usa, para qué equipos y de qué se parte. Queda como borrador. */
export function NuevoFormato({
  formatos,
  copiaDe,
  alCrear,
  alCerrar,
}: {
  formatos: ResumenDeFormato[]
  /** Al duplicar: el formato del que se parte */
  copiaDe?: DetalleDeFormato
  alCrear: (formato: DetalleDeFormato) => void
  alCerrar: () => void
}) {
  const { data: procesos } = useQuery({
    queryKey: ['formatos-procesos'],
    queryFn: () => api.get<{ clave: string; nombre: string }[]>(`${API_FORMATOS}/procesos`),
    staleTime: Infinity,
  })
  const [datos, setDatos] = useState({
    nombre: copiaDe ? `${copiaDe.nombre} (copia)`.slice(0, 80) : '',
    proceso: copiaDe?.proceso?.clave ?? 'entrega',
    equipos: copiaDe?.equipos ?? 'TODOS',
    copiaDe: copiaDe?.clave ?? '',
  })
  const poner = (cambio: Partial<typeof datos>) => setDatos((d) => ({ ...d, ...cambio }))
  const { guardando, errores, guardar } = useGuardar('formatos')

  const crear = async () => {
    const r = await guardar(
      () =>
        api.post<DetalleDeFormato>(API_FORMATOS, {
          ...datos,
          nombre: datos.nombre.trim(),
          copiaDe: datos.copiaDe || null,
        }),
      'Borrador creado',
    )
    if (r) alCrear(r.respuesta)
  }

  return (
    <Dialog open onOpenChange={(a) => !a && !guardando && alCerrar()}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (datos.nombre.trim()) void crear()
          }}
        >
          <DialogHeader>
            <DialogTitle>{copiaDe ? `Duplicar ${copiaDe.nombre}` : 'Nuevo formato'}</DialogTitle>
            <DialogDescription>
              Empieza como borrador: no se usa hasta que lo publiques.
            </DialogDescription>
          </DialogHeader>
          <Campo etiqueta="Nombre" htmlFor="nuevo-nombre" error={errores.nombre}>
            <Input
              id="nuevo-nombre"
              autoFocus
              value={datos.nombre}
              maxLength={80}
              placeholder="Entrega de celulares"
              onChange={(e) => poner({ nombre: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Cuándo se usa" error={errores.proceso}>
            <Seleccion
              aria-label="Cuándo se usa"
              valor={datos.proceso}
              alCambiar={(proceso) => poner({ proceso })}
              opciones={(procesos ?? []).map((p) => ({ valor: p.clave, titulo: p.nombre }))}
            />
          </Campo>
          <Campo
            etiqueta="Para qué equipos"
            error={errores.equipos}
            ayuda={
              datos.equipos === 'TODOS'
                ? 'Al publicarlo reemplaza al que se usa ahora.'
                : 'Los demás equipos siguen con el formato de siempre.'
            }
          >
            <Seleccion
              aria-label="Para qué equipos"
              valor={datos.equipos}
              alCambiar={(equipos) => poner({ equipos })}
              opciones={Object.entries(EQUIPOS).map(([valor, titulo]) => ({ valor, titulo }))}
            />
          </Campo>
          <Campo etiqueta="Empezar con" error={errores.copiaDe}>
            <Seleccion
              aria-label="Empezar con"
              valor={datos.copiaDe}
              alCambiar={(clave) => poner({ copiaDe: clave })}
              opciones={[
                { valor: '', titulo: 'Hoja en blanco' },
                ...formatos
                  .filter((f) => !f.excel)
                  .map((f) => ({ valor: f.clave, titulo: `Una copia de ${f.nombre}` })),
              ]}
            />
          </Campo>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={guardando} onClick={alCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando || !datos.nombre.trim()}>
              {guardando ? 'Creando…' : 'Crear borrador'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function CambiarNombre({
  formato,
  alCambiar,
  alCerrar,
}: {
  formato: DetalleDeFormato
  alCambiar: (formato: DetalleDeFormato) => void
  alCerrar: () => void
}) {
  const [nombre, setNombre] = useState(formato.nombre)
  const { guardando, errores, guardar } = useGuardar('formatos')
  return (
    <Dialog open onOpenChange={(a) => !a && !guardando && alCerrar()}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void guardar(
              () =>
                api.put<DetalleDeFormato>(`${API_FORMATOS}/${formato.clave}/nombre`, {
                  nombre: nombre.trim(),
                }),
              'Nombre cambiado',
            ).then((r) => r && alCambiar(r.respuesta))
          }}
        >
          <DialogHeader>
            <DialogTitle>Cambiar nombre</DialogTitle>
            <DialogDescription>Solo se ve en esta lista: no sale en la hoja.</DialogDescription>
          </DialogHeader>
          <Campo etiqueta="Nombre" htmlFor="formato-nombre" error={errores.nombre}>
            <Input
              id="formato-nombre"
              autoFocus
              value={nombre}
              maxLength={80}
              onChange={(e) => setNombre(e.target.value)}
            />
          </Campo>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={guardando} onClick={alCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando || !nombre.trim()}>
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
