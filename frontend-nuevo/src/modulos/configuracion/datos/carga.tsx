import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Inbox,
  Loader2,
  MonitorSmartphone,
  Upload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Opciones } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { api, urlApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import {
  API_CARGA,
  API_SOLICITUDES,
  avanceDe,
  csvDeProblemas,
  nombreDeTabla,
  PUEDE_CARGAR,
  PUEDE_SOLICITUDES,
  textoDelProgreso,
  type Resultado,
  type ResultadoSolicitudes,
} from './modelo'
import { useSubir } from './subir'

type Origen = 'plantilla' | 'solicitudes' | 'inventario'

/** Traer datos de fuera: se elige de dónde, se revisa sin guardar nada y recién entonces se carga */
export function CargaInicial() {
  const { puede } = useSesion()
  const inventario = puede(PUEDE_CARGAR)
  const solicitudes = puede(PUEDE_SOLICITUDES)
  const [origen, setOrigen] = useState<Origen>(inventario ? 'plantilla' : 'solicitudes')

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <Opciones<Origen>
        nombre="origen"
        columnas={1}
        valor={origen}
        alElegir={setOrigen}
        opciones={[
          ...(inventario
            ? [
                {
                  valor: 'plantilla' as const,
                  titulo: 'Plantilla de Excel',
                  detalle:
                    'Equipos, líneas, personas y asignaciones. También corrige lo que ya está.',
                  icono: <FileSpreadsheet className="size-5 text-muted-foreground" aria-hidden />,
                },
              ]
            : []),
          ...(solicitudes
            ? [
                {
                  valor: 'solicitudes' as const,
                  titulo: 'Solicitudes de Microsoft',
                  detalle: 'El CSV de la lista. Las que ya están no se repiten.',
                  icono: <Inbox className="size-5 text-muted-foreground" aria-hidden />,
                },
              ]
            : []),
          ...(inventario
            ? [
                {
                  valor: 'inventario' as const,
                  titulo: 'Inventario de Microsoft',
                  detalle: 'Los CSV de las listas: solo para la primera vez.',
                  icono: <MonitorSmartphone className="size-5 text-muted-foreground" aria-hidden />,
                },
              ]
            : []),
        ]}
      />
      <div key={origen} className="min-w-0">
        {origen === 'plantilla' && <DesdePlantilla />}
        {origen === 'solicitudes' && <DesdeSolicitudes />}
        {origen === 'inventario' && <DesdeListas />}
      </div>
    </div>
  )
}

function DesdePlantilla() {
  const cliente = useQueryClient()
  const [archivo, setArchivo] = useState<File | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const { trabajo, progreso, error, subir } = useSubir()

  const revisar = async (elegido: File) => {
    setArchivo(elegido)
    setResultado(null)
    setResultado(await subir('revisar', `${API_CARGA}/revisar`, { archivo: elegido }))
  }
  const cargar = async () => {
    const r = await subir<Resultado>('cargar', API_CARGA, { archivo })
    if (!r) return
    setResultado(r)
    if (r.guardado) void cliente.invalidateQueries()
  }

  return (
    <Tarjeta
      titulo="Plantilla de Excel"
      detalle="Trae una hoja por tipo de dato, con listas para elegir. Si subes algo que ya está, se corrige con lo que diga la plantilla."
      accion={
        <Button variant="outline" size="sm" asChild>
          <a href={urlApi(`${API_CARGA}/plantilla`)} download>
            <Download aria-hidden /> Descargar plantilla
          </a>
        </Button>
      }
    >
      <ElegirArchivo
        etiqueta="Elegir la plantilla llena"
        acepta=".xlsx"
        archivo={archivo}
        ocupado={!!trabajo}
        alElegir={(a) => void revisar(a)}
      />
      <Avance
        trabajo={trabajo}
        texto={textoDelProgreso(progreso)}
        porcentaje={avanceDe(progreso)}
      />
      <Aviso error={error} />
      {resultado && !trabajo && <Revision resultado={resultado} alCargar={() => void cargar()} />}
    </Tarjeta>
  )
}

function DesdeListas() {
  const cliente = useQueryClient()
  const { data: disponibles } = useQuery({
    queryKey: ['carga', 'listas'],
    queryFn: () => api.get<{ equipos: boolean; lineas: boolean }>(`${API_CARGA}/listas`),
  })
  const [equipos, setEquipos] = useState<File | null>(null)
  const [lineas, setLineas] = useState<File | null>(null)
  const [r, setR] = useState<{ resultado: Resultado; avisos: string[] } | null>(null)
  const { trabajo, progreso, error, subir } = useSubir()

  const enviar = async (que: 'revisar' | 'cargar') => {
    const ruta = que === 'revisar' ? `${API_CARGA}/listas/revisar` : `${API_CARGA}/listas`
    const respuesta = await subir<typeof r>(que, ruta, { equipos, lineas })
    if (que === 'revisar' || respuesta) setR(respuesta)
    if (respuesta?.resultado.guardado) void cliente.invalidateQueries()
  }
  const elegir = (guardar: (a: File) => void) => (a: File) => {
    guardar(a)
    setR(null)
  }
  const cerrado = disponibles && !disponibles.equipos && !disponibles.lineas

  return (
    <Tarjeta
      titulo="Inventario de Microsoft"
      detalle="Los CSV de las listas de equipos y de líneas, tal como se exportan."
    >
      {cerrado && !r ? (
        <p className="rounded-lg bg-muted p-4 text-sm text-pretty">
          Ya hay equipos y líneas cargados, así que esta entrada está cerrada para no duplicarlos.
          Para agregar o corregir, usa la plantilla de Excel.
        </p>
      ) : (
        disponibles && (
          <>
            {disponibles.equipos && (
              <ElegirArchivo
                etiqueta="CSV de equipos"
                acepta=".csv"
                archivo={equipos}
                ocupado={!!trabajo}
                alElegir={elegir(setEquipos)}
              />
            )}
            {disponibles.lineas && (
              <ElegirArchivo
                etiqueta="CSV de líneas"
                acepta=".csv"
                archivo={lineas}
                ocupado={!!trabajo}
                alElegir={elegir(setLineas)}
              />
            )}
            {!r && (
              <Button
                className="self-start"
                disabled={!!trabajo || (!equipos && !lineas)}
                onClick={() => void enviar('revisar')}
              >
                Revisar
              </Button>
            )}
          </>
        )
      )}
      <Avance
        trabajo={trabajo}
        texto={textoDelProgreso(progreso)}
        porcentaje={avanceDe(progreso)}
      />
      <Aviso error={error} />
      {r && !trabajo && (
        <>
          <Avisos avisos={r.avisos} />
          <Revision resultado={r.resultado} alCargar={() => void enviar('cargar')} />
        </>
      )}
    </Tarjeta>
  )
}

function DesdeSolicitudes() {
  const cliente = useQueryClient()
  const [archivo, setArchivo] = useState<File | null>(null)
  const [revision, setRevision] = useState<ResultadoSolicitudes | null>(null)
  const [listo, setListo] = useState<string | null>(null)
  const { trabajo, error, subir } = useSubir()

  const revisar = async (elegido: File) => {
    setArchivo(elegido)
    setListo(null)
    setRevision(null)
    setRevision(
      await subir('revisar', `${API_SOLICITUDES}/importar/revisar`, { archivo: elegido }, false),
    )
  }
  const importar = async () => {
    const r = await subir<ResultadoSolicitudes>(
      'cargar',
      `${API_SOLICITUDES}/importar`,
      { archivo },
      false,
    )
    if (!r) return
    setListo(r.mensaje)
    setRevision(null)
    void cliente.invalidateQueries()
  }

  return (
    <Tarjeta
      titulo="Solicitudes de Microsoft"
      detalle="Exporta la lista a CSV y súbela. Llegan con su número, sus aprobaciones y su estado; no se avisa a nadie."
    >
      <ElegirArchivo
        etiqueta="Elegir el CSV"
        acepta=".csv"
        archivo={archivo}
        ocupado={!!trabajo}
        alElegir={(a) => void revisar(a)}
      />
      <Avance trabajo={trabajo} texto="Leyendo las solicitudes…" />
      <Aviso error={error} />
      {listo && <Listo texto={listo} />}
      {revision && !trabajo && (
        <>
          <Cifras
            cifras={[
              ['Nuevas', revision.creadas],
              ['Sin aprobador', revision.requierenAtencion],
              ['Ya estaban', revision.omitidas],
            ]}
          />
          <Avisos avisos={revision.avisos} />
          <Pie
            texto={
              revision.creadas
                ? 'Todavía no se guardó nada.'
                : 'No hay ninguna nueva: no hace falta importar.'
            }
            boton={
              revision.creadas > 0 && (
                <Button onClick={() => void importar()}>
                  Copiar e importar {revision.creadas}
                </Button>
              )
            }
          />
        </>
      )}
    </Tarjeta>
  )
}

/** Lo que pasaría al cargar: lo que falta corregir, o lo que entra y lo que cambia */
function Revision({ resultado: r, alCargar }: { resultado: Resultado; alCargar: () => void }) {
  if (r.guardado) {
    const nuevas = r.hojas.reduce((n, h) => n + h.cargadas, 0)
    return (
      <Listo texto={`Se cargaron ${nuevas} registros y se corrigieron ${r.totalCambios} datos.`} />
    )
  }
  const descargar = () => {
    const enlace = document.createElement('a')
    enlace.href = URL.createObjectURL(
      new Blob([csvDeProblemas(r.problemas)], { type: 'text/csv;charset=utf-8' }),
    )
    enlace.download = 'por-corregir.csv'
    enlace.click()
    URL.revokeObjectURL(enlace.href)
  }
  const nuevas = r.hojas.reduce((n, h) => n + h.cargadas, 0)
  const hayAlgo = nuevas + r.totalCambios > 0

  return (
    <>
      {r.totalProblemas > 0 ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium text-destructive">
              {r.totalProblemas} {r.totalProblemas === 1 ? 'dato' : 'datos'} por corregir
            </h3>
            <Button size="sm" variant="outline" onClick={descargar}>
              <Download aria-hidden /> Descargar la lista
            </Button>
          </div>
          <Tabla
            columnas={['Hoja', 'Fila', 'Columna', 'Qué corregir']}
            filas={r.problemas.map((p) => [nombreDeTabla(p.hoja), p.fila, p.columna, p.mensaje])}
            total={r.totalProblemas}
          />
        </>
      ) : (
        <>
          <Tabla
            columnas={['Hoja', 'Filas', 'Nuevas', 'Se corrigen', 'Sin cambios']}
            filas={r.hojas
              .filter((h) => h.filas > 0)
              .map((h) => [
                nombreDeTabla(h.hoja),
                h.filas,
                h.cargadas,
                h.actualizadas,
                Math.max(0, h.existentes - h.actualizadas),
              ])}
          />
          {r.totalCambios > 0 && (
            <>
              <h3 className="font-medium">Lo que cambia de lo que ya está</h3>
              <Tabla
                columnas={['Registro', 'Dato', 'Ahora', 'Quedará']}
                filas={r.cambios.map((c) => [
                  c.registro,
                  c.columna,
                  c.antes || '—',
                  <strong key="d" className="font-medium">
                    {c.despues || '—'}
                  </strong>,
                ])}
                total={r.totalCambios}
              />
            </>
          )}
        </>
      )}
      <Pie
        texto={
          r.totalProblemas > 0
            ? 'No se guardó nada. Corrige el archivo y vuelve a elegirlo.'
            : hayAlgo
              ? 'Todavía no se guardó nada. Antes de cargar se hace una copia de seguridad.'
              : 'Todo lo del archivo ya está igual: no hace falta cargarlo.'
        }
        boton={
          r.totalProblemas === 0 && hayAlgo && <Button onClick={alCargar}>Copiar y cargar</Button>
        }
      />
    </>
  )
}

function Tarjeta({
  titulo,
  detalle,
  accion,
  children,
}: {
  titulo: string
  detalle: string
  accion?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-semibold">{titulo}</h2>
          <p className="mt-1 text-sm text-pretty text-muted-foreground">{detalle}</p>
        </div>
        {accion}
      </div>
      {children}
    </section>
  )
}

function ElegirArchivo({
  etiqueta,
  acepta,
  archivo,
  ocupado,
  alElegir,
}: {
  etiqueta: string
  acepta: string
  archivo: File | null
  ocupado: boolean
  alElegir: (archivo: File) => void
}) {
  const [encima, setEncima] = useState(false)
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault()
        setEncima(true)
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={(e) => {
        e.preventDefault()
        setEncima(false)
        const soltado = e.dataTransfer.files[0]
        if (soltado && !ocupado) alElegir(soltado)
      }}
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-lg border border-dashed p-4 transition-colors hover:bg-muted/50 has-focus-visible:outline-2 has-focus-visible:outline-ring',
        encima && 'border-primary bg-primary/5',
        ocupado && 'pointer-events-none opacity-60',
      )}
    >
      <Upload className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-medium">{etiqueta}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {archivo?.name ?? `Haz clic o arrastra aquí el archivo ${acepta}`}
        </span>
      </span>
      <input
        type="file"
        accept={acepta}
        disabled={ocupado}
        className="sr-only"
        onChange={(e) => {
          const elegido = e.target.files?.[0]
          // Vacío, para poder volver a elegir el mismo archivo ya corregido
          e.target.value = ''
          if (elegido) alElegir(elegido)
        }}
      />
    </label>
  )
}

function Avance({
  trabajo,
  texto,
  porcentaje,
}: {
  trabajo: 'revisar' | 'cargar' | null
  texto: string
  porcentaje?: number
}) {
  if (!trabajo) return null
  return (
    <div role="status" className="flex flex-col gap-2 text-sm">
      <span className="flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {trabajo === 'cargar' ? 'Copia de seguridad y carga. No cierres esta página. ' : ''}
        {texto}
      </span>
      {porcentaje !== undefined && (
        <span className="h-1.5 overflow-hidden rounded-full bg-muted">
          <span
            className="block h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${porcentaje}%` }}
          />
        </span>
      )}
    </div>
  )
}

function Aviso({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
      {error}
    </p>
  )
}

function Listo({ texto }: { texto: string }) {
  return (
    <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-500/10 p-3 text-sm">
      <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-hidden />
      {texto}
    </p>
  )
}

function Avisos({ avisos }: { avisos: string[] }) {
  if (!avisos.length) return null
  return (
    <details className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        {avisos.length} {avisos.length === 1 ? 'aviso' : 'avisos'}
      </summary>
      <ul className="mt-2 max-h-64 list-disc space-y-1 overflow-y-auto pl-5 text-pretty">
        {avisos.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </details>
  )
}

function Cifras({ cifras }: { cifras: [string, number][] }) {
  return (
    <dl className="grid grid-cols-3 gap-2">
      {cifras.map(([titulo, n]) => (
        <div key={titulo} className="rounded-lg bg-muted/60 p-3">
          <dt className="text-xs text-muted-foreground">{titulo}</dt>
          <dd className="text-xl font-semibold tabular-nums">{n}</dd>
        </div>
      ))}
    </dl>
  )
}

function Pie({ texto, boton }: { texto: string; boton: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <p className="text-sm text-pretty text-muted-foreground">{texto}</p>
      {boton}
    </div>
  )
}

function Tabla({
  columnas,
  filas,
  total,
}: {
  columnas: string[]
  filas: React.ReactNode[][]
  total?: number
}) {
  return (
    <div>
      <div className="max-h-80 overflow-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
            <tr>
              {columnas.map((c) => (
                <th key={c} className="px-3 py-2 font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {filas.map((fila, i) => (
              <tr key={i}>
                {fila.map((celda, j) => (
                  <td key={j} className="px-3 py-2 align-top tabular-nums">
                    {celda}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {total !== undefined && total > filas.length && (
        <p className="mt-1 text-xs text-muted-foreground">
          Se muestran los primeros {filas.length} de {total}.
        </p>
      )}
    </div>
  )
}
