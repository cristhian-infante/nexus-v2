import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Camera, CameraOff, ClipboardPaste, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useCamara } from '@/compartido/camara'
import { EntradaDeRed } from '@/compartido/entrada-de-red'
import { Campo } from '@/compartido/panel'
import { errorDeImei, imeiCuadra } from '@/compartido/red'
import type { OpcionesEquipo } from '../modelo'
import {
  categoriaDe,
  cuantosEquipos,
  equiposDe,
  leerCodigo,
  leerDeExcel,
  MAXIMO_EQUIPOS,
  nuevoEquipo,
  segundoCodigo,
  type Borrador,
  type EquipoNuevo,
  type Grupo,
} from './modelo'

/** Los códigos vistos por la cámara que se ofrecen: en una caja hay varios y la persona elige */
const CODIGOS_VISTOS = 4

/** Paso 2: la serie de cada equipo (y su MAC o su IMEI 2), escaneada, escrita o pegada de Excel */
export function PasoCodigos({
  borrador,
  grupo,
  indice,
  opciones,
  etiquetaDe,
  errores,
  alCambiarGrupo,
  alAgregarModelo,
  alIrAModelo,
  alQuitarModelo,
}: {
  borrador: Borrador
  grupo: Grupo
  indice: number
  opciones: OpcionesEquipo
  /** La etiqueta que tendrá el equipo de esa fila */
  etiquetaDe: (fila: number) => string | null
  /** Los de cada fila: "3.numeroSerie" */
  errores: Record<string, string>
  alCambiarGrupo: (cambios: Partial<Grupo>) => void
  alAgregarModelo: () => void
  alIrAModelo: (indice: number) => void
  alQuitarModelo: (indice: number) => void
}) {
  const entrada = useRef<HTMLInputElement>(null)
  /** El IMEI que no cuadra y ya se avisó: si se agrega otra vez, se acepta */
  const dudoso = useRef('')
  const [sinImei, setSinImei] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState('')
  const [pegado, setPegado] = useState<string | null>(null)
  const [problemas, setProblemas] = useState<string[]>([])
  const [conCamara, setConCamara] = useState(false)

  const movil = categoriaDe(grupo, opciones) === 'MOVIL'
  // Una tableta sin chip no tiene IMEI: se registra con su serie, como cualquier otro equipo
  const categoria = movil && sinImei ? 'PERIFERICO' : categoriaDe(grupo, opciones)
  const segundo = segundoCodigo(categoria)
  const enEspera = grupo.serieEnEspera
  const todos = equiposDe(borrador.grupos)
  const pide = enEspera
    ? segundo === 'imei'
      ? 'IMEI 2 (opcional)'
      : 'MAC WiFi'
    : categoria === 'MOVIL'
      ? 'IMEI 1'
      : 'N.º de serie'
  const formato = categoria === 'MOVIL' ? 'imei' : enEspera ? 'mac' : null
  const incompleto = !!formato && codigo.length < (formato === 'imei' ? 15 : 17)
  const nombreDe = (g: Grupo) =>
    opciones.modelos.find((m) => String(m.id) === g.modeloId)?.nombre ?? 'Sin modelo'

  const agregar = (nuevos: EquipoNuevo[]) => {
    alCambiarGrupo({ equipos: [...grupo.equipos, ...nuevos], serieEnEspera: '' })
    setAviso(
      `${nuevos.length === 1 ? 'Equipo agregado' : `${nuevos.length} equipos agregados`}. Van ${grupo.equipos.length + nuevos.length}.`,
    )
  }

  const leer = (leido: string) => {
    if (!enEspera && todos.length >= MAXIMO_EQUIPOS) {
      setError(
        `Se registran hasta ${MAXIMO_EQUIPOS} equipos a la vez. Continúa y registra los demás después.`,
      )
      return
    }
    const resultado = leerCodigo(leido, enEspera, categoria, todos)
    if ('error' in resultado) {
      setError(resultado.error)
      setCodigo(leido.trim())
      return
    }
    setError(null)
    setCodigo('')
    if ('espera' in resultado) {
      alCambiarGrupo({ serieEnEspera: resultado.espera })
      setAviso(`Serie leída. Ahora ${segundo === 'imei' ? 'el IMEI 2' : 'la MAC WiFi'}.`)
    } else {
      agregar([resultado.equipo])
    }
    if (!conCamara) entrada.current?.focus()
  }

  const pegar = (texto: string) => {
    const leidos = leerDeExcel(texto, categoria, todos)
    const caben = leidos.equipos.slice(0, MAXIMO_EQUIPOS - todos.length)
    const sobran = leidos.equipos.length - caben.length
    if (caben.length) agregar(caben)
    setProblemas([
      ...leidos.problemas,
      ...(sobran
        ? [`${cuantosEquipos(sobran)} no entraron: se registran hasta ${MAXIMO_EQUIPOS} a la vez.`]
        : []),
    ])
    setPegado(null)
    setError(null)
    setCodigo('')
  }

  const enviar = () => {
    if (
      formato === 'imei' &&
      codigo.length === 15 &&
      !imeiCuadra(codigo) &&
      dudoso.current !== codigo
    ) {
      dudoso.current = codigo
      setError(`${errorDeImei(codigo)} Si está bien, agrégalo otra vez.`)
      entrada.current?.focus()
      return
    }
    leer(codigo)
  }

  const campo = {
    ref: entrada,
    id: 'registro-codigo',
    // Con la cámara abierta no se levanta el teclado del celular
    autoFocus: !conCamara,
    className: 'min-w-48 flex-1 font-mono',
    autoCapitalize: 'characters',
    autoCorrect: 'off',
    enterKeyHint: 'next',
    value: codigo,
    'aria-invalid': !!error || undefined,
    'aria-describedby': 'registro-codigo-error',
    onPaste: (e: ClipboardEvent<HTMLInputElement>) => {
      const texto = e.clipboardData.getData('text')
      if (/[\n\t]/.test(texto.trim()) && !enEspera) {
        e.preventDefault()
        pegar(texto)
      }
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      // El lector de códigos termina con Enter: agrega, no pasa al siguiente paso
      if (e.key === 'Enter') {
        e.preventDefault()
        enviar()
      }
    },
  } as const

  return (
    <>
      {borrador.grupos.length > 1 && (
        <ul aria-label="Modelos de este registro" className="divide-y rounded-lg border">
          {borrador.grupos.map((g, i) => (
            <li
              key={i}
              aria-current={i === indice || undefined}
              className="flex items-center gap-2 py-1 pr-1 pl-3 text-sm aria-current:bg-accent"
            >
              <span className="min-w-0 flex-1">
                {nombreDe(g)}{' '}
                <span className="text-muted-foreground">
                  {g.color && `${g.color}, `}
                  {cuantosEquipos(g.equipos.length)}
                </span>
              </span>
              {i !== indice && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Ver los equipos de ${nombreDe(g)}`}
                  onClick={() => alIrAModelo(i)}
                >
                  <Pencil aria-hidden />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Quitar ${nombreDe(g)} y sus equipos`}
                onClick={() => alQuitarModelo(i)}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Campo
        etiqueta={
          <span>
            {pide}
            {enEspera && (
              <span className="font-normal text-muted-foreground">
                {' '}
                del equipo <span className="font-mono">{enEspera}</span>
              </span>
            )}
          </span>
        }
        htmlFor="registro-codigo"
      >
        <div className="flex flex-wrap gap-2">
          {formato ? (
            <EntradaDeRed
              {...campo}
              tipo={formato}
              alCambiar={(valor) => {
                setCodigo(valor)
                setError(null)
              }}
            />
          ) : (
            <Input
              {...campo}
              placeholder="Escanea o escribe, y Enter"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setCodigo(e.target.value)
                setError(null)
              }}
            />
          )}
          <Button type="button" variant="outline" disabled={incompleto} onClick={enviar}>
            Agregar
          </Button>
          {enEspera && segundo === 'imei' && (
            <Button
              type="button"
              variant="outline"
              onClick={() => agregar([nuevoEquipo(enEspera)])}
            >
              No tiene
            </Button>
          )}
          {enEspera && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                alCambiarGrupo({ serieEnEspera: '' })
                setCodigo('')
                setError(null)
              }}
            >
              Deshacer
            </Button>
          )}
        </div>
        <p
          id="registro-codigo-error"
          role="alert"
          className="text-sm text-destructive empty:hidden"
        >
          {error}
        </p>
        {formato && codigo && !error && (
          <p className="text-sm text-muted-foreground tabular-nums">
            {formato === 'imei'
              ? `${codigo.length} de 15 números`
              : `${codigo.replaceAll(':', '').length} de 12 caracteres`}
          </p>
        )}
      </Campo>
      <p role="status" className="sr-only">
        {aviso}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={conCamara}
          onClick={() => setConCamara(!conCamara)}
        >
          {conCamara ? <CameraOff aria-hidden /> : <Camera aria-hidden />}
          {conCamara ? 'Cerrar la cámara' : 'Usar la cámara'}
        </Button>
        {!enEspera && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPegado(pegado === null ? '' : null)}
          >
            <ClipboardPaste aria-hidden />
            Pegar de Excel
          </Button>
        )}
        {movil && !enEspera && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={sinImei}
            onClick={() => {
              setSinImei(!sinImei)
              setCodigo('')
              setError(null)
            }}
          >
            {sinImei ? 'Sí tiene IMEI' : 'No tiene IMEI'}
          </Button>
        )}
        {grupo.equipos.length > 0 && !enEspera && (
          <Button type="button" variant="outline" size="sm" onClick={alAgregarModelo}>
            <Plus aria-hidden />
            Agregar otro modelo
          </Button>
        )}
      </div>

      {conCamara && <Camara pide={pide} alElegir={leer} />}

      {pegado !== null && (
        <Campo
          etiqueta="Pega aquí las columnas"
          htmlFor="registro-pegar"
          ayuda={
            categoria === 'MOVIL'
              ? 'IMEI 1 e IMEI 2 (si tiene), un equipo por fila.'
              : categoria === 'COMPUTO'
                ? 'Serie, MAC WiFi y MAC Ethernet (si tiene), un equipo por fila.'
                : 'La serie de cada equipo, uno por fila. Si tiene MAC, en la columna siguiente.'
          }
        >
          <Textarea
            id="registro-pegar"
            rows={4}
            className="font-mono text-xs"
            value={pegado}
            onChange={(e) => setPegado(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            className="self-start"
            disabled={!pegado.trim()}
            onClick={() => pegar(pegado)}
          >
            Agregar a la lista
          </Button>
        </Campo>
      )}

      {problemas.length > 0 && (
        <div role="alert" className="flex gap-2 rounded-lg bg-amber-500/10 p-3 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-medium">No se agregaron:</p>
            <ul className="max-h-32 overflow-y-auto">
              {problemas.map((p) => (
                <li key={p} className="wrap-anywhere">
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cerrar el aviso"
            onClick={() => setProblemas([])}
          >
            <X aria-hidden />
          </Button>
        </div>
      )}

      {grupo.equipos.length ? (
        <ul aria-label="Equipos leídos" className="divide-y rounded-lg border">
          {/* El último leído, arriba: se confirma sin bajar */}
          {grupo.equipos
            .map((equipo, fila) => ({ equipo, fila }))
            .reverse()
            .map(({ equipo, fila }) => {
              const suyos = Object.entries(errores)
                .filter(([campo]) => campo.startsWith(`${fila}.`))
                .map(([, mensaje]) => mensaje)
              return (
                <li key={fila} className="flex items-center gap-3 py-1.5 pr-1 pl-3 text-sm">
                  <span className="rounded-md bg-accent px-1.5 py-0.5 font-mono text-xs font-medium text-accent-foreground">
                    {etiquetaDe(fila) ?? fila + 1}
                  </span>
                  <span className="min-w-0 flex-1 font-mono text-xs wrap-anywhere">
                    <span className="block text-sm">{equipo.serie}</span>
                    {[equipo.macWifi, equipo.macEthernet, equipo.imei2].filter(Boolean).map((x) => (
                      <span key={x} className="mr-3 text-muted-foreground">
                        {x}
                      </span>
                    ))}
                    {suyos.map((mensaje) => (
                      <span key={mensaje} className="block font-sans text-sm text-destructive">
                        {mensaje}
                      </span>
                    ))}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Quitar ${equipo.serie}`}
                    onClick={() =>
                      alCambiarGrupo({ equipos: grupo.equipos.filter((_, i) => i !== fila) })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              )
            })}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-pretty text-muted-foreground">
          Uno solo, o todos los de la caja.
        </p>
      )}
    </>
  )
}

const PROBLEMA_DE_CAMARA = {
  bloqueada: 'La cámara está bloqueada. Permítela para este sitio en los ajustes del navegador.',
  sinHttps: 'El navegador solo permite la cámara en direcciones https. Escribe el código.',
  noHay: 'No se encontró una cámara. Escribe el código.',
  ocupada: 'No se pudo abrir la cámara: puede que otra aplicación la esté usando.',
} as const

/** La cámara a la vista; en la caja hay varios códigos (serie, MAC, IMEI…), así que se toca el que corresponde */
function Camara({ pide, alElegir }: { pide: string; alElegir: (codigo: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [vistos, setVistos] = useState<string[]>([])
  const { estado } = useCamara(video, (leido) => {
    const codigo = leido.trim()
    if (codigo) setVistos((v) => (v.includes(codigo) ? v : [codigo, ...v].slice(0, CODIGOS_VISTOS)))
  })
  if (estado !== 'abriendo' && estado !== 'lista')
    return <p className="text-sm text-muted-foreground">{PROBLEMA_DE_CAMARA[estado]}</p>
  return (
    <div className="flex flex-col gap-2">
      <video
        ref={video}
        playsInline
        muted
        aria-hidden
        className="h-44 w-full rounded-lg bg-black object-cover"
      />
      <p className="text-sm text-muted-foreground">
        {vistos.length ? `Toca el que es: ${pide}` : 'Acerca el código de barras de la caja.'}
      </p>
      {vistos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {vistos.map((codigo) => (
            <Button
              key={codigo}
              type="button"
              variant="secondary"
              className="h-10 max-w-full font-mono"
              onClick={() => {
                setVistos((v) => v.filter((x) => x !== codigo))
                alElegir(codigo)
              }}
            >
              <span className="truncate">{codigo}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
