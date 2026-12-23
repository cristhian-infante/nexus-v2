import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ImagePlus, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EntradaDeRed } from '@/compartido/entrada-de-red'
import { useConfirmar } from '@/compartido/confirmar'
import { Seleccion } from '@/compartido/seleccion'
import { cn } from '@/lib/utils'
import { api } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { AccionesDeFila } from '@/modulos/inventario/equipos/acciones-equipo'
import { ESTADOS, type EstadoEquipo } from '@/modulos/inventario/equipos/modelo'
import { ElegirUsuario } from '@/modulos/soporte/solicitudes/areas'
import {
  API_AREAS,
  type ConfiguracionAreas,
  type FilaArea,
} from '@/modulos/soporte/solicitudes/areas-modelo'
import { RedactarInforme } from './informe'
import {
  API_SIN_EQUIPO,
  conSugeridoCreible,
  dinero,
  esPrecioDudoso,
  problemaDeMac,
  type ClaveRevision,
  type EquipoConMac,
  type ModeloSinPrecio,
  type Moneda,
  type PrecioPorRevisar,
  type ResumenCalidad,
} from './modelo'
import { CLAVE_CALIDAD, cuantos, unirTexto, useGuardar } from './guardar'
import { Estado, EtiquetaDeEquipo, Fila, Filas } from './piezas'

const rutaEquipo = (etiqueta: string) => `/api/inventario/equipos/${encodeURIComponent(etiqueta)}`
const nombreDeModelo = (m: { fabricante: string | null; nombre: string }) =>
  [m.fabricante, m.nombre].filter(Boolean).join(' ')

/** Su ficha en Software y licencias, donde se registra otra licencia o se une con el repetido */
const VerPrograma = ({ id }: { id: number }) => (
  <Button asChild size="sm" variant="outline">
    <Link to="/software/licencias" search={{ p: id }}>
      Ver programa
    </Link>
  </Button>
)

/** Las filas de cada revisión, con lo que las corrige en la misma fila (actas y ubicaciones van aparte) */
export function FilasDeRevision({
  revision,
  r,
  buscado,
}: {
  revision: ClaveRevision
  r: ResumenCalidad
  buscado: string | undefined
}) {
  switch (revision) {
    case 'cesados':
      return (
        <Filas
          filas={r.cesadosConEquipos}
          buscado={buscado}
          clave={(c) => c.personaId}
          texto={(c) => `${c.nombre} ${c.documento ?? ''}`}
        >
          {(c) => <Cesado c={c} />}
        </Filas>
      )
    case 'informes':
      return (
        <Filas
          filas={r.devolucionesSinInforme}
          buscado={buscado}
          clave={(d) => d.asignacionId}
          texto={(d) => `${d.etiqueta} ${d.persona ?? ''}`}
        >
          {(d) => (
            <Fila
              titulo={<EtiquetaDeEquipo etiqueta={d.etiqueta} />}
              detalle={unirTexto(
                d.persona && `Lo devolvió ${d.persona}`,
                fecha(d.devuelto),
                d.recibidoPor && `lo recibió ${d.recibidoPor}`,
              )}
            >
              <RedactarInforme asignacionId={d.asignacionId} etiqueta={d.etiqueta} />
            </Fila>
          )}
        </Filas>
      )
    case 'reservas':
      return (
        <Filas
          filas={r.reservasPorRevisar}
          buscado={buscado}
          clave={(x) => x.equipoId}
          texto={(x) => `${x.etiqueta} ${x.tipo ?? ''} ${x.persona ?? ''}`}
        >
          {(x) => (
            <Fila
              titulo={<EtiquetaDeEquipo etiqueta={x.etiqueta} />}
              detalle={
                x.persona
                  ? unirTexto(x.tipo, `Para ${x.persona}`, x.paraQue, `venció el ${fecha(x.hasta)}`)
                  : unirTexto(x.tipo, 'No se registró para quién')
              }
            >
              <AccionesDeFila fila={x} />
            </Fila>
          )}
        </Filas>
      )
    case 'sin-persona':
      return (
        <Filas
          filas={r.asignadosSinPersona}
          buscado={buscado}
          clave={(a) => a.asignacionId}
          texto={(a) => `${a.etiqueta} ${a.tipo ?? ''}`}
        >
          {(a) => (
            <Fila
              titulo={<EtiquetaDeEquipo etiqueta={a.etiqueta} />}
              detalle={unirTexto(a.tipo, a.desde && `desde ${fecha(a.desde)}`)}
            >
              <AccionesDeFila fila={a} />
            </Fila>
          )}
        </Filas>
      )
    case 'series':
      return (
        <Filas
          filas={r.series}
          buscado={buscado}
          clave={(s) => s.serie}
          texto={(s) => `${s.serie} ${s.equipos.map((e) => e.etiqueta).join(' ')}`}
        >
          {(s) => (
            <>
              <p className="text-sm">
                Serie <span className="font-mono font-medium">{s.serie}</span>
              </p>
              <p className="mb-2 text-xs text-muted-foreground">
                Mira la placa de cada equipo y corrige el que esté mal.
              </p>
              <ul className="flex flex-col gap-2">
                {s.equipos.map((e) => (
                  <li key={e.id}>
                    <CorregirSerie etiqueta={e.etiqueta} estado={e.estado} serie={s.serie} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Filas>
      )
    case 'macs':
      return <Macs buscado={buscado} />
    case 'personas':
      return <Duplicadas r={r} buscado={buscado} />
    case 'licencias':
      return (
        <Filas filas={r.licencias} buscado={buscado} clave={(l) => l.id} texto={(l) => l.nombre}>
          {(l) => (
            <Fila
              titulo={l.nombre}
              detalle={`${cuantos(l.instalaciones, 'instalación', 'instalaciones')} para ${cuantos(l.puestos, 'puesto', 'puestos')}`}
            >
              <span className="text-sm text-destructive tabular-nums">
                {cuantos(l.exceso, 'de más', 'de más')}
              </span>
              <VerPrograma id={l.id} />
            </Fila>
          )}
        </Filas>
      )
    case 'software':
      return (
        <Filas
          filas={r.software}
          buscado={buscado}
          clave={(s) => s.registros[0].id}
          texto={(s) => s.registros.map((x) => x.nombre).join(' ')}
        >
          {(s) => (
            <Fila
              titulo={s.registros.map((x) => `“${x.nombre}”`).join(' y ')}
              detalle={`${s.registros.length} registros del mismo software`}
            >
              <VerPrograma id={s.registros.at(-1)!.id} />
            </Fila>
          )}
        </Filas>
      )
    case 'ingresos':
      return <Ingresos r={r} buscado={buscado} />
    case 'areas':
      return <Areas r={r} buscado={buscado} />
    case 'remoto':
      return <SinRemoto r={r} buscado={buscado} />
    case 'sin-precio':
      return <SinPrecio modelos={r.modelosSinPrecio} buscado={buscado} />
    case 'precios':
      return (
        <Filas
          filas={r.preciosPorRevisar}
          buscado={buscado}
          clave={(m) => m.modeloId}
          texto={(m) => `${nombreDeModelo(m)} ${m.tipo ?? ''}`}
        >
          {(m) => <PrecioDeModelo m={m} />}
        </Filas>
      )
    case 'fotos':
      return (
        <Filas
          filas={r.modelosSinFoto}
          buscado={buscado}
          clave={(m) => m.id}
          texto={(m) => `${nombreDeModelo(m)} ${m.tipo ?? ''}`}
        >
          {(m) => (
            <Fila
              titulo={nombreDeModelo(m)}
              detalle={unirTexto(m.tipo, cuantos(m.equipos, 'equipo', 'equipos'))}
            >
              <SubirFoto modeloId={m.id} nombre={nombreDeModelo(m)} />
            </Fila>
          )}
        </Filas>
      )
    default:
      return null
  }
}

// ── Cesados ─────────────────────────────────────────────────────────────────

interface Pertenencias {
  equipos: { asignacionId: number; etiqueta: string; tipo: string | null; modelo: string | null }[]
  lineas: { lineaId: number; numero: string; operador: string | null }[]
}

/** Sus equipos se despliegan debajo, cada uno con sus acciones (devolver, transferir…) */
function Cesado({ c }: { c: ResumenCalidad['cesadosConEquipos'][number] }) {
  const { puede } = useSesion()
  const [abierto, setAbierto] = useState(false)
  const suyo = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'pertenencias', c.personaId],
    queryFn: () => api.get<Pertenencias>(`/api/organizacion/personas/${c.personaId}/pertenencias`),
    enabled: abierto,
  })
  return (
    <>
      <Fila
        titulo={c.nombre}
        detalle={unirTexto(
          c.documento && `Documento ${c.documento}`,
          cuantos(c.equipos, 'equipo', 'equipos'),
        )}
      >
        {puede('organizacion.personas.ver') && (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={abierto}
            onClick={() => setAbierto(!abierto)}
          >
            {abierto ? 'Ocultar' : 'Ver sus equipos'}
          </Button>
        )}
      </Fila>
      {abierto &&
        (suyo.data ? (
          <ul className="mt-2 divide-y rounded-lg border">
            {suyo.data.equipos.map((e) => (
              <li key={e.asignacionId} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <EtiquetaDeEquipo etiqueta={e.etiqueta} />
                  <span className="block text-xs text-muted-foreground">
                    {unirTexto(e.tipo, e.modelo)}
                  </span>
                </span>
                <AccionesDeFila fila={e} />
              </li>
            ))}
            {suyo.data.lineas.map((l) => (
              <li key={l.lineaId} className="px-3 py-2 text-sm">
                Línea {l.numero}
                <span className="block text-xs text-muted-foreground">{l.operador}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Estado error={suyo.error} />
        ))}
    </>
  )
}

// ── Series y MAC ────────────────────────────────────────────────────────────

function CorregirSerie({
  etiqueta,
  estado,
  serie,
}: {
  etiqueta: string
  estado: string
  serie: string
}) {
  const [valor, setValor] = useState(serie)
  const { guardando, errores, guardar } = useGuardar()
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void guardar(
          () => api.patch(`${rutaEquipo(etiqueta)}/serie`, { numeroSerie: valor.trim() }),
          `Serie de ${etiqueta} corregida.`,
        )
      }}
    >
      <span className="w-40 text-sm">
        <EtiquetaDeEquipo etiqueta={etiqueta} />
        <span className="block text-xs text-muted-foreground">
          {ESTADOS[estado as EstadoEquipo]?.nombre ?? estado}
        </span>
      </span>
      <Input
        aria-label={`Serie de ${etiqueta}`}
        className="h-9 w-52 font-mono"
        value={valor}
        aria-invalid={!!errores.numeroSerie || undefined}
        onChange={(e) => setValor(e.target.value)}
      />
      <Button size="sm" disabled={guardando || !valor.trim() || valor.trim() === serie}>
        Guardar
      </Button>
      {errores.numeroSerie && (
        <p className="w-full text-sm text-destructive">{errores.numeroSerie}</p>
      )}
    </form>
  )
}

function Macs({ buscado }: { buscado: string | undefined }) {
  const macs = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'macs'],
    queryFn: () => api.get<EquipoConMac[]>('/api/inventario/equipos/revision-mac'),
  })
  if (!macs.data) return <Estado error={macs.error} />
  return (
    <Filas
      filas={macs.data}
      buscado={buscado}
      clave={(e) => e.id}
      texto={(e) => `${e.etiqueta} ${e.macWifi ?? ''} ${e.macEthernet ?? ''} ${e.modelo ?? ''}`}
    >
      {(e) => <CorregirMac key={`${e.macWifi}-${e.macEthernet}`} e={e} />}
    </Filas>
  )
}

function CorregirMac({ e }: { e: EquipoConMac }) {
  const [datos, setDatos] = useState({ macWifi: e.macWifi ?? '', macEthernet: e.macEthernet ?? '' })
  const { guardando, errores, guardar } = useGuardar()
  const igual = datos.macWifi === (e.macWifi ?? '') && datos.macEthernet === (e.macEthernet ?? '')
  const id = useId()
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(evento) => {
        evento.preventDefault()
        void guardar(
          () => api.patch(`${rutaEquipo(e.etiqueta)}/mac`, datos),
          `MAC de ${e.etiqueta} corregida.`,
        )
      }}
    >
      <div className="text-sm">
        <EtiquetaDeEquipo etiqueta={e.etiqueta} />
        <span className="block text-xs text-muted-foreground">
          {unirTexto(e.tipoActivo, e.modelo)}
        </span>
      </div>
      <div className="flex flex-wrap items-start gap-3">
        {(['macWifi', 'macEthernet'] as const).map((campo) => {
          const problema = e.problemas.find((p) => p.campo === campo)
          return (
            <div key={campo} className="flex w-56 flex-col gap-1">
              <label htmlFor={`${id}-${campo}`} className="text-xs text-muted-foreground">
                {campo === 'macWifi' ? 'Wi-Fi' : 'Cable (Ethernet)'}
              </label>
              <EntradaDeRed
                tipo="mac"
                id={`${id}-${campo}`}
                className="h-9"
                value={datos[campo]}
                aria-invalid={!!(errores[campo] ?? problema) || undefined}
                alCambiar={(valor) => setDatos({ ...datos, [campo]: valor })}
              />
              {(errores[campo] || problema) && (
                <p className="text-xs text-destructive">
                  {errores[campo] ?? problemaDeMac(problema!)}
                </p>
              )}
            </div>
          )
        })}
        <Button size="sm" className="mt-5" disabled={guardando || igual}>
          Guardar
        </Button>
      </div>
    </form>
  )
}

// ── Personas ────────────────────────────────────────────────────────────────

interface PersonaParaUnir {
  id: number
  nombre: string
  numeroDocumento: string | null
}

function Duplicadas({ r, buscado }: { r: ResumenCalidad; buscado: string | undefined }) {
  const { puede } = useSesion()
  const puedeUnir = puede('organizacion.personas.eliminar')
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardar()
  const evidentes = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'evidentes'],
    queryFn: () =>
      api.get<{ duplicada: PersonaParaUnir; correcta: PersonaParaUnir }[]>(
        '/api/organizacion/personas/duplicados-evidentes',
      ),
    enabled: puedeUnir,
  })
  const pares = evidentes.data ?? []

  const unir = async () => {
    const si = await confirmar({
      titulo: `Unir ${cuantos(pares.length, 'persona duplicada', 'personas duplicadas')}`,
      mensaje: 'Lo que tiene cada duplicada pasa a la correcta, y la duplicada se elimina.',
      textoConfirmar: 'Unir',
      peligroso: true,
    })
    if (!si) return
    void guardar(
      () =>
        api.post('/api/organizacion/personas/unir-evidentes', {
          duplicadas: pares.map((p) => p.duplicada.id),
        }),
      'Personas unidas.',
    )
  }

  return (
    <>
      {pares.length > 0 && (
        <section className="border-b bg-muted/40 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-sm">
              {cuantos(
                pares.length,
                'registro es claramente de una persona que ya está',
                'registros son claramente de personas que ya están',
              )}
              .
            </p>
            <Button size="sm" disabled={guardando} onClick={() => void unir()}>
              Unir {pares.length}
            </Button>
          </div>
          <ul className="mt-2 text-xs text-muted-foreground">
            {pares.map((p) => (
              <li key={p.duplicada.id}>
                {p.duplicada.nombre} ({p.duplicada.numeroDocumento ?? 'sin documento'}) pasa a{' '}
                {p.correcta.nombre} ({p.correcta.numeroDocumento ?? 'sin documento'})
              </li>
            ))}
          </ul>
        </section>
      )}
      <Filas
        filas={r.personasDuplicadas}
        buscado={buscado}
        clave={(p) => p.nombre}
        texto={(p) => p.nombre}
      >
        {(p) => (
          <Fila titulo={p.nombre} detalle={cuantos(p.personas, 'registro', 'registros')}>
            {puede('organizacion.personas.ver') && (
              <Button asChild variant="outline" size="sm">
                <Link to="/configuracion/catalogos" search={{ c: 'personas', q: p.nombre }}>
                  Verlas
                </Link>
              </Button>
            )}
          </Fila>
        )}
      </Filas>
      {dialogo}
    </>
  )
}

// ── Ingresos sin equipo ─────────────────────────────────────────────────────

interface NoRequiere {
  personaId: number
  nombre: string
  cargo: string | null
  motivo: string
}

function Ingresos({ r, buscado }: { r: ResumenCalidad; buscado: string | undefined }) {
  const [verMarcados, setVerMarcados] = useState(false)
  const { guardando, guardar } = useGuardar()
  const marcados = useQuery({
    queryKey: [...CLAVE_CALIDAD, 'no-requieren'],
    queryFn: () => api.get<NoRequiere[]>(API_SIN_EQUIPO),
    enabled: verMarcados,
  })
  return (
    <>
      <Filas
        filas={r.ingresosSinEquipo}
        buscado={buscado}
        clave={(p) => p.personaId}
        texto={(p) => `${p.nombre} ${p.cargo ?? ''}`}
      >
        {(p) => <Ingreso p={p} />}
      </Filas>
      {r.totalNoRequierenEquipo > 0 && (
        <section className="border-t p-4">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={verMarcados}
            onClick={() => setVerMarcados(!verMarcados)}
          >
            {verMarcados ? 'Ocultar' : 'Ver'} a quienes no necesitan equipo (
            {r.totalNoRequierenEquipo})
          </Button>
          {verMarcados &&
            (marcados.data ? (
              <ul className="mt-2 flex flex-col gap-3">
                {marcados.data.map((m) => (
                  <li key={m.personaId}>
                    <Fila titulo={m.nombre} detalle={unirTexto(m.cargo, m.motivo)}>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={guardando}
                        onClick={() =>
                          void guardar(
                            () => api.delete(`${API_SIN_EQUIPO}/${m.personaId}`),
                            `${m.nombre} vuelve a contar como que necesita equipo.`,
                          )
                        }
                      >
                        Sí necesita
                      </Button>
                    </Fila>
                  </li>
                ))}
              </ul>
            ) : (
              <Estado error={marcados.error} />
            ))}
        </section>
      )}
    </>
  )
}

function Ingreso({ p }: { p: ResumenCalidad['ingresosSinEquipo'][number] }) {
  const [motivo, setMotivo] = useState<string | null>(null)
  const { guardando, errores, guardar } = useGuardar()
  return (
    <>
      <Fila titulo={p.nombre} detalle={unirTexto(p.cargo, p.desde && `entró el ${fecha(p.desde)}`)}>
        {motivo === null && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setMotivo('')}>
              No necesita equipo
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/inventario/equipos" search={{ estado: 'DISPONIBLE' }}>
                Buscar un equipo
              </Link>
            </Button>
          </div>
        )}
      </Fila>
      {motivo !== null && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void guardar(
              () => api.put(`${API_SIN_EQUIPO}/${p.personaId}`, { motivo: motivo.trim() }),
              `${p.nombre} ya no saldrá aquí.`,
            )
          }}
        >
          <Input
            autoFocus
            aria-label={`Por qué ${p.nombre} no necesita equipo`}
            placeholder="Por qué (operario, vigilante…)"
            className="h-9 min-w-0 flex-1 basis-56"
            maxLength={200}
            value={motivo}
            aria-invalid={!!errores.motivo || undefined}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => setMotivo(null)}>
            Cancelar
          </Button>
          <Button size="sm" disabled={guardando || !motivo.trim()}>
            Guardar
          </Button>
          {errores.motivo && <p className="w-full text-sm text-destructive">{errores.motivo}</p>}
        </form>
      )}
    </>
  )
}

// ── Áreas ───────────────────────────────────────────────────────────────────

function Areas({ r, buscado }: { r: ResumenCalidad; buscado: string | undefined }) {
  const { puede } = useSesion()
  const puedeElegir = puede('soporte.solicitudes.configurar')
  const areas = useQuery({
    queryKey: ['solicitudes', 'areas'],
    queryFn: () => api.get<ConfiguracionAreas>(API_AREAS),
    enabled: puedeElegir,
  })
  return (
    <>
      {!puedeElegir && (
        <p className="border-b px-4 py-2 text-xs text-muted-foreground">
          Para elegir al gerente necesitas el permiso de configurar las solicitudes.
        </p>
      )}
      <Filas
        filas={r.areasSinGerente}
        buscado={buscado}
        clave={(a) => a.id}
        texto={(a) => a.nombre}
      >
        {(a) => {
          const area = areas.data?.areas.find((x) => x.id === a.id)
          return area ? (
            <ElegirGerente area={area} usuarios={areas.data!.usuarios} />
          ) : (
            <Fila titulo={a.nombre} />
          )
        }}
      </Filas>
    </>
  )
}

function ElegirGerente({
  area,
  usuarios,
}: {
  area: FilaArea
  usuarios: ConfiguracionAreas['usuarios']
}) {
  const [gerenteId, setGerenteId] = useState<number | null>(null)
  const { guardando, errores, guardar } = useGuardar()
  const error = Object.values(errores)[0]
  return (
    <>
      <Fila
        titulo={area.nombre}
        detalle={
          unirTexto(
            area.jefe && `Jefe: ${area.jefe}`,
            cuantos(area.personas, 'persona', 'personas'),
          ) +
          (area.gerenteRrhhSinUsuario
            ? `. RR.HH. dice que es ${area.gerenteRrhhSinUsuario}, que aún no tiene usuario.`
            : '')
        }
      >
        <div className="flex w-full items-center gap-2 sm:w-80">
          <div className="min-w-0 flex-1">
            <ElegirUsuario
              etiqueta={`Gerente de ${area.nombre}`}
              usuarios={usuarios}
              valor={gerenteId}
              invalido={!!error}
              alElegir={setGerenteId}
            />
          </div>
          <Button
            size="sm"
            disabled={guardando || !gerenteId}
            onClick={() =>
              void guardar(
                () =>
                  api.put(`${API_AREAS}/${area.id}`, {
                    nombre: area.nombre,
                    padreId: area.padreId,
                    filtroId: area.filtroId,
                    jefeId: area.jefeId,
                    gerenteId,
                    estado: area.estado,
                    filtroEnTodasLasAreas: false,
                  }),
                `Gerente de ${area.nombre} guardado.`,
              )
            }
          >
            Guardar
          </Button>
        </div>
      </Fila>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </>
  )
}

// ── Acceso remoto ───────────────────────────────────────────────────────────

function SinRemoto({ r, buscado }: { r: ResumenCalidad; buscado: string | undefined }) {
  const programas = useQuery({
    queryKey: ['equipos', 'herramientas-remotas'],
    queryFn: () =>
      api.get<{ nombres: Record<string, string> }>('/api/inventario/equipos/herramientas-remotas'),
    staleTime: Infinity,
  })
  const opciones = Object.entries(programas.data?.nombres ?? {}).map(([valor, titulo]) => ({
    valor,
    titulo,
  }))
  return (
    <Filas
      filas={r.sinAccesoRemoto}
      buscado={buscado}
      clave={(e) => e.id}
      texto={(e) => `${e.etiqueta} ${e.persona ?? ''} ${e.tipo ?? ''}`}
    >
      {(e) => (
        <Fila
          titulo={<EtiquetaDeEquipo etiqueta={e.etiqueta} />}
          detalle={unirTexto(e.tipo, e.persona)}
        >
          {opciones.length > 0 && <AgregarRemoto etiqueta={e.etiqueta} opciones={opciones} />}
        </Fila>
      )}
    </Filas>
  )
}

function AgregarRemoto({
  etiqueta,
  opciones,
}: {
  etiqueta: string
  opciones: { valor: string; titulo: string }[]
}) {
  const [herramienta, setHerramienta] = useState(opciones[0].valor)
  const [codigo, setCodigo] = useState('')
  const { guardando, errores, guardar } = useGuardar()
  const error = Object.values(errores)[0]
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void guardar(
          () =>
            api.patch(`${rutaEquipo(etiqueta)}/accesos-remotos`, {
              accesosRemotos: [{ herramienta, codigo: codigo.trim() }],
            }),
          `Acceso remoto de ${etiqueta} guardado.`,
        )
      }}
    >
      <Seleccion
        aria-label={`Programa de ${etiqueta}`}
        className="w-32"
        valor={herramienta}
        alCambiar={setHerramienta}
        opciones={opciones}
      />
      <Input
        aria-label={`Código de ${etiqueta}`}
        placeholder="Código"
        className="h-9 w-36 tabular-nums"
        value={codigo}
        aria-invalid={!!error || undefined}
        onChange={(e) => setCodigo(e.target.value)}
      />
      <Button size="sm" disabled={guardando || !codigo.trim()}>
        Guardar
      </Button>
      {error && <p className="w-full text-sm text-destructive">{error}</p>}
    </form>
  )
}

// ── Precios ─────────────────────────────────────────────────────────────────

const rutaPrecio = (modeloId: number) => `/api/inventario/modelos/${modeloId}/precio`

function SinPrecio({
  modelos,
  buscado,
}: {
  modelos: ModeloSinPrecio[]
  buscado: string | undefined
}) {
  const { puede } = useSesion()
  const [confirmar, dialogo] = useConfirmar()
  const { guardando, guardar } = useGuardar()
  const creibles = conSugeridoCreible(modelos)
  const dudosos = modelos.filter((m) => m.sugerido !== null).length - creibles.length

  const usarSugeridos = async () => {
    const si = await confirmar({
      titulo: `Guardar ${cuantos(creibles.length, 'precio sugerido', 'precios sugeridos')}`,
      mensaje:
        'Cada modelo queda con el promedio de sus últimas compras como precio de reposición. Luego puedes cambiar cualquiera en Catálogos.',
      textoConfirmar: 'Guardar',
    })
    if (!si) return
    void guardar(async () => {
      for (const m of creibles) {
        await api.patch(rutaPrecio(m.modeloId), {
          precioReposicion: m.sugerido,
          monedaReposicion: m.monedaSugerida ?? 'PEN',
        })
      }
    }, 'Precios sugeridos guardados.')
  }

  return (
    <>
      {puede('inventario.modelos.editar') && (creibles.length > 0 || dudosos > 0) && (
        <div className="flex flex-wrap items-center gap-3 border-b bg-muted/40 px-4 py-3">
          <p className="min-w-0 flex-1 basis-56 text-sm text-pretty">
            {cuantos(creibles.length, 'tiene un precio', 'tienen un precio')} de compra que parece
            correcto
            {dudosos > 0 && `; ${dudosos} parecen un error y hay que escribirlos`}.
          </p>
          {creibles.length > 0 && (
            <Button size="sm" disabled={guardando} onClick={() => void usarSugeridos()}>
              {guardando ? 'Guardando…' : `Usar los ${creibles.length} que parecen correctos`}
            </Button>
          )}
        </div>
      )}
      <Filas
        filas={modelos}
        buscado={buscado}
        clave={(m) => m.modeloId}
        texto={(m) => `${nombreDeModelo(m)} ${m.tipo ?? ''}`}
      >
        {(m) => <PrecioDeModelo m={m} />}
      </Filas>
      {dialogo}
    </>
  )
}

/** El precio de reposición de un modelo: el que falta (con su sugerido) o el que hay que confirmar */
export function PrecioDeModelo({ m }: { m: ModeloSinPrecio | PrecioPorRevisar }) {
  const { puede } = useSesion()
  const { guardando, errores, guardar } = useGuardar()
  const porRevisar = 'precio' in m
  const base = porRevisar ? m.precio : m.sugerido
  const monedaBase = (porRevisar ? m.moneda : m.monedaSugerida) ?? 'PEN'
  const dudoso = esPrecioDudoso(m.tipo, base, monedaBase)
  const [monto, setMonto] = useState(base !== null && (porRevisar || !dudoso) ? String(base) : '')
  const [moneda, setMoneda] = useState<Moneda>(monedaBase)
  const numero = Number(monto)
  const nombre = nombreDeModelo(m)
  const error = errores.precioReposicion ?? errores.monedaReposicion

  return (
    <Fila
      titulo={nombre}
      detalle={
        <>
          {unirTexto(m.tipo, cuantos(m.equipos, 'equipo', 'equipos'))}
          {porRevisar && ` · puesto ${m.revisadoEn ? `el ${fecha(m.revisadoEn)}` : 'sin fecha'}`}
          {!porRevisar && m.sugerido !== null && !dudoso && (
            <> · promedio de {cuantos(m.compras, 'compra', 'compras')}</>
          )}
          {dudoso && (
            <span className="mt-0.5 flex items-start gap-1 text-amber-700 dark:text-amber-400">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {dinero(base!, monedaBase)} es muy bajo para una {m.tipo?.toLowerCase()}: revisa el
              precio de su compra.
            </span>
          )}
        </>
      }
    >
      {puede('inventario.modelos.editar') && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void guardar(
              () =>
                api.patch(rutaPrecio(m.modeloId), {
                  precioReposicion: numero,
                  monedaReposicion: moneda,
                }),
              `Precio de ${nombre} guardado.`,
            )
          }}
        >
          <Seleccion
            aria-label={`Moneda de ${nombre}`}
            className="w-20"
            valor={moneda}
            alCambiar={(v) => setMoneda(v as Moneda)}
            opciones={[
              { valor: 'PEN', titulo: 'S/' },
              { valor: 'USD', titulo: 'US$' },
            ]}
          />
          <Input
            type="number"
            min="0"
            step="0.01"
            aria-label={`Precio de ${nombre}`}
            className="h-9 w-28 tabular-nums"
            value={monto}
            aria-invalid={!!error || undefined}
            onChange={(e) => setMonto(e.target.value)}
          />
          <Button size="sm" disabled={guardando || !(numero > 0)}>
            Guardar
          </Button>
          {porRevisar && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={guardando}
              onClick={() =>
                void guardar(
                  () => api.patch(`${rutaPrecio(m.modeloId)}-vigente`),
                  `El precio de ${nombre} sigue vigente.`,
                )
              }
            >
              Sigue igual
            </Button>
          )}
          {error && <p className="w-full text-sm text-destructive">{error}</p>}
        </form>
      )}
    </Fila>
  )
}

// ── Fotos ───────────────────────────────────────────────────────────────────

function SubirFoto({ modeloId, nombre }: { modeloId: number; nombre: string }) {
  const { puede } = useSesion()
  const id = useId()
  const { guardando, errores, guardar } = useGuardar()
  if (!puede('inventario.modelos.editar')) return null
  return (
    <div>
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="peer sr-only"
        disabled={guardando}
        onChange={(e) => {
          const archivo = e.target.files?.[0]
          e.target.value = ''
          if (!archivo) return
          const datos = new FormData()
          datos.append('imagen', archivo)
          void guardar(
            () => api.post(`/api/inventario/modelos/${modeloId}/imagen`, datos),
            `Foto de ${nombre} guardada.`,
          )
        }}
      />
      <Button
        asChild
        variant="outline"
        size="sm"
        className="peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50"
      >
        <label htmlFor={id} className={cn('cursor-pointer', guardando && 'opacity-60')}>
          <ImagePlus aria-hidden />
          {guardando ? 'Subiendo…' : 'Subir foto'}
          <span className="sr-only"> de {nombre}</span>
        </label>
      </Button>
      {errores.imagen && <p className="mt-1 text-sm text-destructive">{errores.imagen}</p>}
    </div>
  )
}
