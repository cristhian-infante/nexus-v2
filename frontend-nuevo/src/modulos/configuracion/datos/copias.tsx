import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Copy,
  Download,
  HardDrive,
  Loader2,
  Network,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useGuardar } from '@/compartido/guardar'
import { Campo, FormularioDePanel, PanelLateral } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import {
  API_COPIAS,
  fechaDeCopia,
  PASOS,
  situacion,
  tamano,
  TIPOS,
  type Ajustes,
  type Copia,
  type EstadoDeCopias,
} from './modelo'

const CLAVE = ['copias']

/** Las copias de seguridad: si estamos protegidos, dónde quedan, cada cuánto y la lista para bajarlas o volver a una */
export function CopiasDeSeguridad() {
  const cliente = useQueryClient()
  const { data, error } = useQuery({
    queryKey: CLAVE,
    queryFn: () => api.get<EstadoDeCopias>(API_COPIAS),
    refetchInterval: (consulta) => (consulta.state.data?.enCurso ? 1000 : 60_000),
  })
  const { guardando, guardar } = useGuardar()
  const [panel, setPanel] = useState<'ajustes' | Copia | null>(null)

  if (error) return <p role="alert">{ErrorApi.desde(error).message}</p>
  if (!data) return <Skeleton className="h-64 rounded-xl" />

  /** Todas las acciones devuelven el estado al día */
  const accion = async (pedido: () => Promise<EstadoDeCopias>, aviso: string) => {
    const r = await guardar(pedido, aviso)
    if (r) cliente.setQueryData(CLAVE, r.respuesta)
    else void cliente.invalidateQueries({ queryKey: CLAVE })
    return !!r
  }
  const estado = situacion(data)
  const ocupado = guardando || !!data.enCurso

  return (
    <>
      <section
        className={cn(
          'flex flex-wrap items-center gap-4 rounded-xl border p-5',
          estado.bien ? 'bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/5',
        )}
      >
        {estado.bien ? (
          <ShieldCheck className="size-9 text-emerald-600 dark:text-emerald-400" aria-hidden />
        ) : (
          <ShieldAlert className="size-9 text-amber-600 dark:text-amber-400" aria-hidden />
        )}
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-base font-semibold text-balance">{estado.titulo}</h2>
          <p className="text-sm text-pretty text-muted-foreground">{estado.detalle}</p>
        </div>
        <Button
          disabled={ocupado}
          onClick={() => void accion(() => api.post(API_COPIAS), 'La copia empezó')}
        >
          {data.enCurso && <Loader2 className="animate-spin" aria-hidden />}
          {data.enCurso ? 'Haciendo la copia…' : 'Hacer copia ahora'}
        </Button>
        {data.enCurso && <EnCurso estado={data} />}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Lugar
          icono={<HardDrive className="size-5" aria-hidden />}
          titulo="En el servidor"
          detalle={data.carpeta}
          nota={
            data.copias.length > 0 &&
            `${data.copias.length} ${data.copias.length === 1 ? 'copia' : 'copias'} · ${tamano(
              data.copias.reduce((suma, c) => suma + c.bytes, 0),
            )}`
          }
        />
        <CarpetaDeRed
          estado={data}
          ocupado={ocupado}
          alProbar={() =>
            void accion(() => api.post(`${API_COPIAS}/red/probar`), 'La carpeta de red funciona')
          }
        />
        <Lugar
          icono={<SlidersHorizontal className="size-5" aria-hidden />}
          titulo={data.automaticas ? `Cada día a las ${data.ajustes.hora}` : 'Sin copia automática'}
          detalle={`Se guardan ${data.ajustes.diarias} diarias, ${data.ajustes.semanales} semanales y ${data.ajustes.mensuales} mensuales.`}
          nota={
            data.automaticas
              ? undefined
              : 'Este servidor tiene apagadas las tareas automáticas (NEXUS_TAREAS_ACTIVAS).'
          }
          alerta={!data.automaticas}
        >
          <Button size="sm" variant="outline" onClick={() => setPanel('ajustes')}>
            Ajustar
          </Button>
        </Lugar>
      </div>

      <section className="rounded-xl border bg-card">
        <h2 className="border-b px-5 py-3 text-sm font-semibold">Copias guardadas</h2>
        {data.copias.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">Aún no hay copias.</p>
        )}
        <ul className="divide-y">
          {data.copias.map((c) => (
            <li key={c.nombre} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm font-medium tabular-nums">{fechaDeCopia(c.fecha)}</p>
                <p className="text-xs text-muted-foreground">
                  {TIPOS[c.tipo]} · {tamano(c.bytes)}
                </p>
              </div>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
                {c.enRed ? 'Comprobada · en dos lugares' : 'Comprobada · solo en el servidor'}
              </span>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" asChild>
                  <a href={urlApi(`${API_COPIAS}/${c.nombre}/archivo`)} download>
                    <Download aria-hidden /> Descargar
                  </a>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPanel(c)}>
                  <RotateCcw aria-hidden /> Restaurar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-pretty text-muted-foreground">
        Una copia trae los datos de todo el personal: guárdala con cuidado. Cada descarga queda en
        la auditoría. La llave que protege las claves de las licencias (NEXUS_LLAVE_CIFRADO) no va
        dentro: guárdala aparte.
      </p>

      <PanelLateral abierto={!!panel} alCerrar={() => setPanel(null)} ancho="lg">
        {panel === 'ajustes' && (
          <Ajustar iniciales={data.ajustes} alCerrar={() => setPanel(null)} />
        )}
        {panel && panel !== 'ajustes' && <Restaurar copia={panel} />}
      </PanelLateral>
    </>
  )
}

function EnCurso({ estado }: { estado: EstadoDeCopias }) {
  const pasos = PASOS.filter((p) => p.id !== 'SEGUNDO_LUGAR' || estado.red === 'LISTA')
  const actual = pasos.findIndex((p) => p.id === estado.enCurso?.paso)
  return (
    <ol className="grid w-full gap-2 border-t pt-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
      {pasos.map((p, i) => (
        <li
          key={p.id}
          aria-current={i === actual ? 'step' : undefined}
          className={cn('flex items-center gap-2', i > actual && 'text-muted-foreground')}
        >
          {i < actual && <Check className="size-4 text-emerald-600" aria-hidden />}
          {i === actual && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {i > actual && <span className="size-4 rounded-full border" aria-hidden />}
          {p.titulo}
        </li>
      ))}
    </ol>
  )
}

function Lugar({
  icono,
  titulo,
  detalle,
  nota,
  alerta,
  children,
}: {
  icono: React.ReactNode
  titulo: string
  detalle?: string | null
  nota?: string | null | false
  alerta?: boolean
  children?: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">{icono}</span>
        <h2 className="text-sm font-semibold">{titulo}</h2>
      </div>
      {detalle && <p className="text-sm break-words text-muted-foreground">{detalle}</p>}
      {nota && (
        <p
          className={cn(
            'text-xs text-pretty',
            alerta ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground',
          )}
        >
          {nota}
        </p>
      )}
      {children && <div className="mt-auto pt-1">{children}</div>}
    </section>
  )
}

function CarpetaDeRed({
  estado,
  ocupado,
  alProbar,
}: {
  estado: EstadoDeCopias
  ocupado: boolean
  alProbar: () => void
}) {
  const titulo = {
    SIN_CONFIGURAR: 'Carpeta de red: falta indicarla',
    POR_PROBAR: 'Carpeta de red: falta probarla',
    LISTA: 'En la carpeta de red',
    NO_DISPONIBLE: 'La carpeta de red no está conectada',
  }[estado.red]
  return (
    <Lugar
      icono={<Network className="size-5" aria-hidden />}
      titulo={titulo}
      detalle={
        estado.carpetaDeRed ??
        'Se indica en el .env del servidor (COPIAS_RED_PATH), porque es el servidor quien se conecta a ella.'
      }
      nota={
        estado.falloDeRed ??
        (estado.red === 'LISTA' ? 'Conectada: cada copia se lleva también ahí.' : null)
      }
      alerta={!!estado.falloDeRed}
    >
      {estado.red !== 'SIN_CONFIGURAR' && (
        <Button size="sm" variant="outline" disabled={ocupado} onClick={alProbar}>
          Probar conexión
        </Button>
      )}
    </Lugar>
  )
}

function Ajustar({ iniciales, alCerrar }: { iniciales: Ajustes; alCerrar: () => void }) {
  const cliente = useQueryClient()
  const [datos, setDatos] = useState(iniciales)
  const { guardando, errores, guardar } = useGuardar()
  const enviar = async () => {
    const r = await guardar(
      () => api.put<EstadoDeCopias>(`${API_COPIAS}/ajustes`, datos),
      'Ajustes guardados',
    )
    if (!r) return
    cliente.setQueryData(CLAVE, r.respuesta)
    alCerrar()
  }
  const numero = (
    campo: 'diarias' | 'semanales' | 'mensuales',
    etiqueta: string,
    ayuda: string,
  ) => (
    <Campo etiqueta={etiqueta} htmlFor={campo} error={errores[campo]} ayuda={ayuda}>
      <Input
        id={campo}
        type="number"
        min={0}
        value={datos[campo]}
        onChange={(e) => setDatos({ ...datos, [campo]: Number(e.target.value) })}
      />
    </Campo>
  )
  return (
    <FormularioDePanel
      titulo="Ajustar las copias"
      descripcion="Las antiguas se borran solas, en los dos lugares. La más reciente nunca se borra."
      alEnviar={() => void enviar()}
      pie={
        <>
          <Button type="submit" disabled={guardando}>
            Guardar
          </Button>
          <Button type="button" variant="outline" onClick={alCerrar}>
            Cancelar
          </Button>
        </>
      }
    >
      <Campo
        etiqueta="Hora de la copia diaria"
        htmlFor="hora"
        error={errores.hora}
        ayuda="Mejor de madrugada. Si el servidor estaba apagado, se hace al encenderlo."
      >
        <Input
          id="hora"
          type="time"
          value={datos.hora}
          onChange={(e) => setDatos({ ...datos, hora: e.target.value })}
        />
      </Campo>
      {numero('diarias', 'Copias diarias', 'Una por día, de los últimos días.')}
      {numero('semanales', 'Copias semanales', 'La última de cada semana.')}
      {numero('mensuales', 'Copias mensuales', 'La última de cada mes.')}
      <p className="text-xs text-pretty text-muted-foreground">
        Las hechas a mano y las de antes de un cambio se guardan 90 días.
      </p>
    </FormularioDePanel>
  )
}

/** Restaurar no es un botón: cambia todo el sistema por el de ese día, y se hace en el servidor */
function Restaurar({ copia }: { copia: Copia }) {
  const { data, error } = useQuery({
    queryKey: [...CLAVE, 'restaurar', copia.nombre],
    queryFn: () => api.get<{ comandos: string }>(`${API_COPIAS}/${copia.nombre}/restaurar`),
    staleTime: Infinity,
  })
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(data?.comandos ?? '')
      toast.success('Comandos copiados')
    } catch {
      toast.error('El navegador no dejó copiar: selecciona el texto y cópialo.')
    }
  }
  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle>Volver a la copia del {fechaDeCopia(copia.fecha)}</SheetTitle>
        <SheetDescription className="text-pretty">
          Todo queda como estaba en ese momento: lo que se registró después se pierde. Por eso no es
          un botón: se hace en el servidor, y la base de ahora se guarda por si hay que regresar.
        </SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        {error && <p role="alert">{ErrorApi.desde(error).message}</p>}
        <pre className="min-h-0 flex-1 overflow-auto rounded-lg bg-muted p-3 text-xs leading-relaxed select-text">
          {data?.comandos ?? 'Preparando…'}
        </pre>
        <Button disabled={!data} onClick={() => void copiar()}>
          <Copy aria-hidden /> Copiar comandos
        </Button>
      </div>
    </>
  )
}
