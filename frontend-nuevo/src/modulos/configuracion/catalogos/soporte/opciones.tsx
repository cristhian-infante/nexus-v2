import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { KeyRound, Laptop, Sparkles, Trash2, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useConfirmar } from '@/compartido/confirmar'
import { Encabezado } from '@/diseno/encabezado'
import { cn } from '@/lib/utils'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { useAlMomento } from './datos'
import { alMover, API_OPCIONES, PUEDE_RESPONSABLES, type OpcionDePedido } from './modelo'
import { Contenido, Mover } from './piezas'

interface ResponsableDeBloque {
  bloque: string
  responsable: string | null
  suplente: string | null
}

/** bloque: con qué nombre está su responsable en Áreas y aprobadores */
const TIPOS: { tipo: string; titulo: string; bloque: string; icono: LucideIcon }[] = [
  { tipo: 'licencia', titulo: 'Licencias', bloque: 'correo', icono: KeyRound },
  { tipo: 'ia', titulo: 'Cuentas de IA', bloque: 'ia', icono: Sparkles },
  { tipo: 'equipo', titulo: 'Equipos', bloque: 'equipo', icono: Laptop },
]

/** Qué se puede pedir: las licencias, cuentas de IA y equipos que ofrece una solicitud */
export function OpcionesDeSolicitud() {
  const { puede } = useSesion()
  const veResponsables = puede(PUEDE_RESPONSABLES)
  const { data, error } = useQuery({
    queryKey: ['catalogos', 'opciones-solicitud'],
    queryFn: () => api.get<OpcionDePedido[]>(API_OPCIONES),
  })
  const responsables = useQuery({
    queryKey: ['solicitudes', 'responsables'],
    queryFn: () =>
      api.get<{ responsables: ResponsableDeBloque[] }>('/api/soporte/solicitudes/responsables'),
    enabled: veResponsables,
  })
  return (
    <>
      <Encabezado titulo="Qué se puede pedir" />
      <Contenido error={error} cargando={!data}>
        <div className="grid min-h-0 content-start gap-3 overflow-y-auto md:grid-cols-2 xl:grid-cols-3">
          {data &&
            TIPOS.map((t) => (
              <GrupoDeOpciones
                key={t.tipo}
                {...t}
                opciones={data.filter((o) => o.tipo === t.tipo)}
                responsable={responsables.data?.responsables.find((r) => r.bloque === t.bloque)}
              />
            ))}
        </div>
      </Contenido>
    </>
  )
}

function GrupoDeOpciones({
  tipo,
  titulo,
  icono: Icono,
  opciones,
  responsable,
}: {
  tipo: string
  titulo: string
  icono: LucideIcon
  opciones: OpcionDePedido[]
  responsable?: ResponsableDeBloque
}) {
  const alMomento = useAlMomento()
  const [confirmar, dialogo] = useConfirmar()
  const [nueva, setNueva] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const hacer = async (pedido: () => Promise<unknown>, aviso: string) => {
    setOcupado(true)
    const bien = await alMomento(pedido, aviso)
    setOcupado(false)
    return bien
  }

  const eliminar = async (o: OpcionDePedido) => {
    const si = await confirmar({
      titulo: `Eliminar ${o.nombre}`,
      mensaje: 'Nadie lo ha pedido todavía. No se puede deshacer.',
      textoConfirmar: 'Eliminar',
      peligroso: true,
    })
    if (si) await hacer(() => api.delete(`${API_OPCIONES}/${o.id}`), 'Eliminado')
  }

  return (
    <section aria-label={titulo} className="self-start rounded-xl border bg-card">
      <h2 className="flex items-center gap-3 p-3 font-semibold">
        <span className="grid size-9 place-items-center rounded-lg bg-accent text-primary">
          <Icono className="size-4.5" aria-hidden />
        </span>
        {titulo}
      </h2>
      <ul className="divide-y border-y">
        {opciones.map((o, i) => (
          <li key={o.id} className="flex items-center gap-1.5 py-1.5 pr-3 pl-1.5">
            <Mover
              nombre={o.nombre}
              indice={i}
              cuantos={opciones.length}
              ocupado={ocupado}
              alMover={(paso) =>
                void hacer(async () => {
                  for (const { fila, orden } of alMover(opciones, i, paso))
                    await api.put(`${API_OPCIONES}/${fila.id}`, {
                      nombre: fila.nombre,
                      orden,
                      activo: fila.activo,
                    })
                }, 'Orden guardado')
              }
            />
            <NombreDeOpcion
              key={o.nombre}
              opcion={o}
              alGuardar={(nombre) =>
                hacer(
                  () =>
                    api.put(`${API_OPCIONES}/${o.id}`, {
                      nombre,
                      orden: o.orden,
                      activo: o.activo,
                    }),
                  'Nombre guardado',
                )
              }
            />
            {o.usos > 0 ? (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {o.usos} {o.usos === 1 ? 'pedido' : 'pedidos'}
              </span>
            ) : (
              !o.deSiempre && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 text-muted-foreground hover:text-destructive"
                  aria-label={`Eliminar ${o.nombre}`}
                  disabled={ocupado}
                  onClick={() => void eliminar(o)}
                >
                  <Trash2 aria-hidden />
                </Button>
              )
            )}
            <Switch
              aria-label={`Ofrecer ${o.nombre}`}
              title="Se ofrece en las solicitudes nuevas"
              checked={o.activo}
              disabled={ocupado}
              onCheckedChange={(si) =>
                void hacer(
                  () => api.patch(`${API_OPCIONES}/${o.id}/estado`),
                  si ? 'Se vuelve a ofrecer' : 'Ya no se ofrece en las solicitudes nuevas',
                )
              }
            />
          </li>
        ))}
      </ul>
      <form
        noValidate
        className="flex gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault()
          const nombre = nueva.trim()
          if (!nombre) return
          void hacer(() => api.post(API_OPCIONES, { tipo, nombre }), 'Agregado').then(
            (bien) => bien && setNueva(''),
          )
        }}
      >
        <Input
          aria-label={`Agregar a ${titulo}`}
          placeholder="Nombre"
          value={nueva}
          maxLength={100}
          onChange={(e) => setNueva(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={ocupado || !nueva.trim()}>
          Agregar
        </Button>
      </form>
      {responsable && (
        <p className="border-t px-3 py-2.5 text-sm text-pretty text-muted-foreground">
          Lo atiende:{' '}
          <span className="font-medium text-foreground">
            {[responsable.responsable, responsable.suplente].filter(Boolean).join(' o ') ||
              'cualquiera de TI'}
          </span>
          .{' '}
          <Link
            to="/configuracion/areas"
            className="text-primary underline underline-offset-2 hover:no-underline"
          >
            Cambiar en Áreas y aprobadores
          </Link>
        </p>
      )}
      {dialogo}
    </section>
  )
}

/** El nombre se cambia ahí mismo: Enter o salir del campo lo guarda, Escape lo deja como estaba */
function NombreDeOpcion({
  opcion,
  alGuardar,
}: {
  opcion: OpcionDePedido
  alGuardar: (nombre: string) => Promise<boolean>
}) {
  const [nombre, setNombre] = useState(opcion.nombre)
  const guardar = async () => {
    const limpio = nombre.trim()
    if (!limpio || limpio === opcion.nombre) setNombre(opcion.nombre)
    else if (!(await alGuardar(limpio))) setNombre(opcion.nombre)
  }
  return (
    <Input
      aria-label={`Nombre de ${opcion.nombre}`}
      value={nombre}
      maxLength={100}
      onChange={(e) => setNombre(e.target.value)}
      onBlur={() => void guardar()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setNombre(opcion.nombre)
      }}
      className={cn(
        'h-8 min-w-0 flex-1 border-transparent px-2 shadow-none hover:border-input',
        !opcion.activo && 'text-muted-foreground',
      )}
    />
  )
}
