import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, Plus, Search, Trash2, UserPlus, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { api, ErrorApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { cn } from '@/lib/utils'
import {
  API_SOLICITUDES,
  BLOQUES,
  LISTA_BLOQUES,
  type Bloque,
  type FormularioSolicitud,
  type Opcion,
} from './modelo'

type Paso = 1 | 2 | 3 | 4

interface Creada {
  id: number
  codigo: string
  autoaprobada: boolean
  mensaje: string
}

/** Lo que RR.HH. (Planillas) tiene de un documento (GET /api/organizacion/personas/rrhh/{documento}) */
interface DeRrhh {
  encontrado: boolean
  nombres: string | null
  apellidos: string | null
  empresaId: number | null
  sedeId: number | null
  cargo: string | null
}

interface AccesoSiga {
  moduloSigaId: number | null
  permiso: string
}

/**
 * Nueva solicitud en tres pasos, sin salir de la bandeja: para quién (uno mismo o alguien que ingresa, con sus datos
 * de Planillas), qué necesita (correo, SIGA, SAP, IA, equipos) y revisar quién la aprueba antes de enviar.
 */
export function NuevaSolicitud({
  abierta,
  alCerrar,
  alVer,
}: {
  abierta: boolean
  alCerrar: () => void
  /** Abre la solicitud recién enviada */
  alVer: (id: number) => void
}) {
  const formulario = useQuery({
    queryKey: ['solicitudes', 'formulario'],
    queryFn: () => api.get<FormularioSolicitud>(`${API_SOLICITUDES}/formulario`),
    enabled: abierta,
    staleTime: 5 * 60_000,
  })

  return (
    <Dialog open={abierta} onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto sm:max-w-xl">
        {formulario.data ? (
          <Formulario f={formulario.data} alCerrar={alCerrar} alVer={alVer} />
        ) : (
          <DialogHeader>
            <DialogTitle>Nueva solicitud</DialogTitle>
            <DialogDescription>
              {formulario.isError ? ErrorApi.desde(formulario.error).message : 'Cargando…'}
            </DialogDescription>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** "MARÍA QUISPE" (como viene de Planillas) → "María Quispe" */
const nombrePropio = (texto: string) =>
  texto
    .toLocaleLowerCase('es')
    .replace(
      /(^|\s)(\p{L})/gu,
      (_, espacio: string, letra: string) => espacio + letra.toLocaleUpperCase('es'),
    )

const BLOQUE_DEL_CAMPO = (campo: string): boolean =>
  campo === 'bloques' || LISTA_BLOQUES.some((b) => campo === b || campo.startsWith(`${b}.`))

const nombreEmpresa = (e: { razonSocial: string; abreviatura: string | null }) =>
  e.abreviatura || e.razonSocial

function Formulario({
  f,
  alCerrar,
  alVer,
}: {
  f: FormularioSolicitud
  alCerrar: () => void
  alVer: (id: number) => void
}) {
  const queryClient = useQueryClient()
  const [paso, setPaso] = useState<Paso>(1)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)
  const [creada, setCreada] = useState<Creada | null>(null)

  // Paso 1: para quién
  const [paraQuien, setParaQuien] = useState<'para_mi' | 'ingreso_nuevo'>('para_mi')
  const [documento, setDocumento] = useState('')
  const [nombre, setNombre] = useState('')
  const [fechaIngreso, setFechaIngreso] = useState('')
  const [cargo, setCargo] = useState('')
  const [empresaId, setEmpresaId] = useState<number | null>(null)
  const [sedeId, setSedeId] = useState<number | null>(null)
  const [areaId, setAreaId] = useState<number | null>(f.areaSugerida)
  const [supervisor, setSupervisor] = useState('')
  const [contacto, setContacto] = useState('')

  // Paso 2: qué necesita
  const [bloques, setBloques] = useState<ReadonlySet<Bloque>>(() => new Set())
  const [tipoCorreo, setTipoCorreo] = useState('personal')
  const [licencias, setLicencias] = useState<string[]>([])
  const empresaPropia = paraQuien === 'para_mi' ? f.yo.empresaId : empresaId
  const [empresasSiga, setEmpresasSiga] = useState<number[] | null>(null)
  const [accesos, setAccesos] = useState<AccesoSiga[]>([{ moduloSigaId: null, permiso: 'lectura' }])
  const [empresasSap, setEmpresasSap] = useState<number[] | null>(null)
  const [modoSap, setModoSap] = useState('lectura')
  const [herramientas, setHerramientas] = useState<string[]>([])
  const [equipos, setEquipos] = useState<string[]>([])
  const [telefonia, setTelefonia] = useState('ninguna')
  const [detalles, setDetalles] = useState<Partial<Record<Bloque, string>>>({})

  // Las empresas de SIGA y SAP empiezan con la de la persona, si aplica
  const propiaSi = (aplica: 'aplicaSiga' | 'aplicaSap') =>
    f.empresas.some((e) => e.id === empresaPropia && e[aplica]) ? [empresaPropia!] : []
  const sigaEmpresas = empresasSiga ?? propiaSi('aplicaSiga')
  const sapEmpresas = empresasSap ?? propiaSi('aplicaSap')

  const ingreso = paraQuien === 'ingreso_nuevo'
  // El área de quien pide sale de RR.HH. o Microsoft; solo la elige si no la tienen (el servidor ignora otra)
  const eligeSuArea = f.areaSugerida === null && !f.yo.areaAd
  const idDelArea = ingreso || eligeSuArea ? areaId : f.areaSugerida
  const area = f.areas.find((a) => a.id === idDelArea)
  // Lo de uno lo aprueba su gerente de RR.HH.; un ingreso, el del área a la que entra. El otro es el de reserva.
  const gerente = ingreso
    ? (area?.gerente ?? f.yo.gerente)
    : (f.yo.gerente ?? area?.gerente ?? null)

  // Planillas: al escribir el documento de quien ingresa se llenan sus datos
  const documentoListo = /^[A-Za-z0-9]{8,12}$/.test(documento.trim())
  const rrhh = useQuery({
    queryKey: ['personas', 'rrhh', documento.trim()],
    queryFn: async () => {
      const r = await api.get<DeRrhh>(
        `/api/organizacion/personas/rrhh/${encodeURIComponent(documento.trim())}`,
      )
      if (r.encontrado) {
        const completo = nombrePropio([r.nombres, r.apellidos].filter(Boolean).join(' '))
        if (completo) setNombre(completo)
        if (r.cargo) setCargo(r.cargo)
        if (r.empresaId) setEmpresaId(r.empresaId)
        if (r.sedeId) setSedeId(r.sedeId)
      }
      return r
    },
    enabled: ingreso && documentoListo,
    // Sin guardarla: al volver a abrir el formulario, el mismo documento vuelve a llenar los datos
    gcTime: 0,
    retry: false,
  })

  const limpiarError = (...campos: string[]) =>
    setErrores((e) => {
      const nuevos = { ...e }
      for (const c of campos) delete nuevos[c]
      delete nuevos.general
      return nuevos
    })

  const revisarPaso1 = () => {
    if (!ingreso) {
      if (eligeSuArea && !area) {
        setErrores({ areaId: 'Elige tu área: de ella salen quienes aprueban.' })
        return false
      }
      return true
    }
    const faltan: Record<string, string> = {}
    if (!documento.trim()) faltan.documento = 'Escribe su documento.'
    if (!nombre.trim()) faltan.personaNombre = 'Escribe su nombre.'
    if (!fechaIngreso) faltan.fechaIngreso = 'Elige cuándo ingresa.'
    if (!cargo.trim()) faltan.cargo = 'Escribe su cargo.'
    if (!empresaId) faltan.empresaId = 'Elige su empresa.'
    if (!sedeId) faltan.sedeId = 'Elige su sede.'
    if (!areaId) faltan.areaId = 'Elige su área: de ella salen quienes aprueban.'
    setErrores(faltan)
    return Object.keys(faltan).length === 0
  }

  const revisarPaso2 = () => {
    const faltan: Record<string, string> = {}
    if (!bloques.size) faltan.bloques = 'Elige al menos una cosa para pedir.'
    if (bloques.has('siga')) {
      if (!sigaEmpresas.length) faltan['siga.empresas'] = 'Elige al menos una empresa.'
      if (accesos.some((a) => !a.moduloSigaId)) faltan['siga.accesos'] = 'Elige el módulo.'
    }
    if (bloques.has('sap') && !sapEmpresas.length) {
      faltan['sap.empresas'] = 'Elige al menos una sociedad.'
    }
    if (bloques.has('ia') && !herramientas.length) faltan.ia = 'Elige al menos una herramienta.'
    if (bloques.has('equipo') && !equipos.length && telefonia === 'ninguna') {
      faltan.equipo = 'Marca al menos un equipo o la telefonía que necesita.'
    }
    setErrores(faltan)
    return Object.keys(faltan).length === 0
  }

  const detalle = (b: Bloque) => detalles[b]?.trim() || null

  const enviar = async () => {
    setEnviando(true)
    setErrores({})
    try {
      const respuesta = await api.post<Creada>(API_SOLICITUDES, {
        paraQuien,
        personaNombre: ingreso ? nombre.trim() : null,
        fechaIngreso: ingreso ? fechaIngreso : null,
        documento: ingreso ? documento.trim() : null,
        cargo: ingreso ? cargo.trim() : null,
        empresaId: ingreso ? empresaId : null,
        areaId: idDelArea,
        sedeId: ingreso ? sedeId : null,
        supervisor: ingreso ? supervisor.trim() || null : null,
        contacto: ingreso ? contacto.trim() || null : null,
        correo: bloques.has('correo')
          ? { tipo: tipoCorreo, licencias, detalle: detalle('correo') }
          : null,
        siga: bloques.has('siga')
          ? { empresas: sigaEmpresas, accesos, detalle: detalle('siga') }
          : null,
        sap: bloques.has('sap')
          ? { empresas: sapEmpresas, modo: modoSap, detalle: detalle('sap') }
          : null,
        ia: bloques.has('ia') ? { herramientas, detalle: detalle('ia') } : null,
        equipo: bloques.has('equipo') ? { equipos, telefonia, detalle: detalle('equipo') } : null,
      })
      setCreada(respuesta)
      setPaso(4)
      void queryClient.invalidateQueries({ queryKey: ['solicitudes', 'bandeja'] })
    } catch (e) {
      const error = ErrorApi.desde(e)
      if (Object.keys(error.errores).length) {
        setErrores(error.errores)
        setPaso(Object.keys(error.errores).every(BLOQUE_DEL_CAMPO) ? 2 : 1)
      } else {
        setErrores({ general: error.message })
      }
    } finally {
      setEnviando(false)
    }
  }

  const siguiente = () => {
    if (paso === 1 && revisarPaso1()) setPaso(2)
    else if (paso === 2 && revisarPaso2()) setPaso(3)
    else if (paso === 3) void enviar()
  }

  const otra = () => {
    setBloques(new Set())
    setLicencias([])
    setHerramientas([])
    setEquipos([])
    setTelefonia('ninguna')
    setAccesos([{ moduloSigaId: null, permiso: 'lectura' }])
    setEmpresasSiga(null)
    setEmpresasSap(null)
    setDetalles({})
    setDocumento('')
    setNombre('')
    setFechaIngreso('')
    setCargo('')
    setEmpresaId(null)
    setSedeId(null)
    setSupervisor('')
    setContacto('')
    setErrores({})
    setCreada(null)
    setPaso(1)
  }

  const alternar = (b: Bloque) => {
    setBloques((previo) => {
      const nuevo = new Set(previo)
      if (nuevo.has(b)) nuevo.delete(b)
      else nuevo.add(b)
      return nuevo
    })
    limpiarError('bloques')
  }

  const etiqueta = (lista: Opcion[], valor: string) =>
    lista.find((o) => o.valor === valor)?.etiqueta ?? valor

  return (
    <div
      className="flex flex-col"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && paso < 4) {
          e.preventDefault()
          siguiente()
        }
      }}
    >
      <DialogHeader className="flex-row items-center justify-between gap-2 space-y-0 pr-8">
        <DialogTitle>Nueva solicitud</DialogTitle>
        <DialogDescription className="text-xs tabular-nums">
          {paso < 4 ? `Paso ${paso} de 3` : 'Listo'}
        </DialogDescription>
      </DialogHeader>
      <div className="mt-3 mb-4 flex gap-1.5" aria-hidden>
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors',
              n <= paso ? 'bg-primary' : 'bg-muted',
            )}
          />
        ))}
      </div>

      {paso === 1 && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">¿Para quién es?</p>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Para quién">
            {(
              [
                {
                  valor: 'para_mi',
                  titulo: 'Para mí',
                  detalle: 'Accesos o equipos que necesito.',
                  icono: UserRound,
                },
                {
                  valor: 'ingreso_nuevo',
                  titulo: 'Alguien que ingresa',
                  detalle: 'Todo lo que necesita desde su primer día.',
                  icono: UserPlus,
                },
              ] as const
            ).map((o) => (
              <button
                key={o.valor}
                type="button"
                role="radio"
                aria-checked={paraQuien === o.valor}
                onClick={() => {
                  setParaQuien(o.valor)
                  setErrores({})
                }}
                className={cn(
                  'flex items-start gap-3 rounded-lg border p-3 text-left transition-colors',
                  paraQuien === o.valor
                    ? 'border-primary bg-primary/5 ring-1 ring-primary'
                    : 'hover:bg-muted/60',
                )}
              >
                <o.icono className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span>
                  <span className="block text-sm font-medium">{o.titulo}</span>
                  <span className="block text-xs text-muted-foreground">{o.detalle}</span>
                </span>
              </button>
            ))}
          </div>

          {!ingreso ? (
            <div className="flex flex-col gap-3 rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
              <p>
                <span className="font-medium">{f.yo.nombre}</span>
                <span className="text-muted-foreground">
                  {[f.yo.cargo, f.yo.areaAd].filter(Boolean).length
                    ? ` · ${[f.yo.cargo, f.yo.areaAd].filter(Boolean).join(' · ')}`
                    : ''}
                </span>
              </p>
              {eligeSuArea ? (
                <ElegirLista
                  id="ns-area-mia"
                  etiqueta="Tu área"
                  vacio="Elige tu área"
                  opciones={f.areas.map((a) => ({ id: a.id, nombre: a.nombre }))}
                  valor={areaId}
                  error={errores.areaId}
                  alElegir={(v) => {
                    setAreaId(v)
                    limpiarError('areaId')
                  }}
                />
              ) : (
                errores.areaId && (
                  <p className="text-sm text-pretty text-destructive" role="alert">
                    {errores.areaId}
                  </p>
                )
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo id="ns-documento" etiqueta="DNI o documento" error={errores.documento}>
                <div className="relative">
                  <Input
                    id="ns-documento"
                    inputMode="numeric"
                    maxLength={12}
                    autoFocus
                    value={documento}
                    aria-invalid={!!errores.documento || undefined}
                    onChange={(e) => {
                      setDocumento(e.target.value)
                      limpiarError('documento')
                    }}
                  />
                  <Search
                    className="absolute top-2.5 right-2.5 size-4 text-muted-foreground"
                    aria-hidden
                  />
                </div>
                {documentoListo && (
                  <p className="text-xs text-muted-foreground" role="status">
                    {rrhh.isFetching
                      ? 'Buscando en Planillas…'
                      : rrhh.data?.encontrado
                        ? 'Datos traídos de Planillas.'
                        : rrhh.data
                          ? 'No está en Planillas: llena sus datos.'
                          : ''}
                  </p>
                )}
              </Campo>
              <Campo id="ns-nombre" etiqueta="Nombre completo" error={errores.personaNombre}>
                <Input
                  id="ns-nombre"
                  maxLength={150}
                  value={nombre}
                  aria-invalid={!!errores.personaNombre || undefined}
                  onChange={(e) => {
                    setNombre(e.target.value)
                    limpiarError('personaNombre')
                  }}
                />
              </Campo>
              <Campo id="ns-fecha" etiqueta="Ingresa el" error={errores.fechaIngreso}>
                <Input
                  id="ns-fecha"
                  type="date"
                  value={fechaIngreso}
                  aria-invalid={!!errores.fechaIngreso || undefined}
                  onChange={(e) => {
                    setFechaIngreso(e.target.value)
                    limpiarError('fechaIngreso')
                  }}
                />
              </Campo>
              <Campo id="ns-cargo" etiqueta="Cargo" error={errores.cargo}>
                <Input
                  id="ns-cargo"
                  maxLength={150}
                  value={cargo}
                  aria-invalid={!!errores.cargo || undefined}
                  onChange={(e) => {
                    setCargo(e.target.value)
                    limpiarError('cargo')
                  }}
                />
              </Campo>
              <ElegirLista
                id="ns-empresa"
                etiqueta="Empresa"
                vacio="Elige la empresa"
                opciones={f.empresas.map((e) => ({ id: e.id, nombre: nombreEmpresa(e) }))}
                valor={empresaId}
                error={errores.empresaId}
                alElegir={(v) => {
                  setEmpresaId(v)
                  limpiarError('empresaId')
                }}
              />
              <ElegirLista
                id="ns-sede"
                etiqueta="Sede"
                vacio="Elige la sede"
                opciones={f.sedes}
                valor={sedeId}
                error={errores.sedeId}
                alElegir={(v) => {
                  setSedeId(v)
                  limpiarError('sedeId')
                }}
              />
              <ElegirLista
                id="ns-area"
                etiqueta="Área"
                vacio="Elige el área"
                opciones={f.areas.map((a) => ({ id: a.id, nombre: a.nombre }))}
                valor={areaId}
                error={errores.areaId}
                alElegir={(v) => {
                  setAreaId(v)
                  limpiarError('areaId')
                }}
              />
              <Campo
                id="ns-supervisor"
                etiqueta="Jefe inmediato (opcional)"
                error={errores.supervisor}
              >
                <Input
                  id="ns-supervisor"
                  maxLength={150}
                  value={supervisor}
                  onChange={(e) => setSupervisor(e.target.value)}
                />
              </Campo>
              <Campo
                id="ns-contacto"
                etiqueta="Celular o correo personal (opcional)"
                error={errores.contacto}
                className="sm:col-span-2"
              >
                <Input
                  id="ns-contacto"
                  maxLength={150}
                  value={contacto}
                  onChange={(e) => setContacto(e.target.value)}
                />
              </Campo>
            </div>
          )}
        </div>
      )}

      {paso === 2 && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            ¿Qué necesita{ingreso && nombre ? ` ${nombre.split(' ')[0]}` : ''}? Marca todo lo que
            haga falta.
          </p>
          {errores.bloques && <p className="text-sm text-destructive">{errores.bloques}</p>}
          {LISTA_BLOQUES.map((b) => {
            const { titulo, descripcion, icono: Icono } = BLOQUES[b]
            const elegido = bloques.has(b)
            return (
              <section
                key={b}
                className={cn(
                  'rounded-lg border transition-colors',
                  elegido && 'border-primary/60 bg-primary/[0.03]',
                )}
              >
                <label className="flex cursor-pointer items-center gap-3 p-3">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={elegido}
                    onChange={() => alternar(b)}
                  />
                  <Icono className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{titulo}</span>
                    <span className="block text-xs text-muted-foreground">{descripcion}</span>
                  </span>
                </label>
                {elegido && (
                  <div className="flex flex-col gap-3 border-t px-3 pt-3 pb-3">
                    {b === 'correo' && (
                      <>
                        <Chips
                          etiqueta="Tipo de cuenta"
                          unica
                          opciones={f.opciones.tiposCorreo}
                          elegidos={[tipoCorreo]}
                          alCambiar={(v) => setTipoCorreo(v[0] ?? 'personal')}
                          error={errores['correo.tipo']}
                        />
                        {f.opciones.licencias.length > 0 && (
                          <Chips
                            etiqueta="Licencias (opcional)"
                            opciones={f.opciones.licencias}
                            elegidos={licencias}
                            alCambiar={setLicencias}
                            error={errores['correo.licencias']}
                          />
                        )}
                      </>
                    )}
                    {b === 'siga' && (
                      <>
                        <Chips
                          etiqueta="Empresas"
                          opciones={f.empresas
                            .filter((e) => e.aplicaSiga)
                            .map((e) => ({ valor: String(e.id), etiqueta: nombreEmpresa(e) }))}
                          elegidos={sigaEmpresas.map(String)}
                          alCambiar={(v) => {
                            setEmpresasSiga(v.map(Number))
                            limpiarError('siga.empresas')
                          }}
                          error={errores['siga.empresas']}
                        />
                        <AccesosSiga
                          accesos={accesos}
                          modulos={f.modulosSiga}
                          permisos={f.opciones.permisosSiga}
                          alCambiar={(a) => {
                            setAccesos(a)
                            limpiarError('siga.accesos')
                          }}
                          error={errores['siga.accesos']}
                        />
                      </>
                    )}
                    {b === 'sap' && (
                      <>
                        <Chips
                          etiqueta="Sociedades"
                          opciones={f.empresas
                            .filter((e) => e.aplicaSap)
                            .map((e) => ({ valor: String(e.id), etiqueta: nombreEmpresa(e) }))}
                          elegidos={sapEmpresas.map(String)}
                          alCambiar={(v) => {
                            setEmpresasSap(v.map(Number))
                            limpiarError('sap.empresas')
                          }}
                          error={errores['sap.empresas']}
                        />
                        <Chips
                          etiqueta="Modo"
                          unica
                          opciones={f.opciones.modosSap}
                          elegidos={[modoSap]}
                          alCambiar={(v) => setModoSap(v[0] ?? 'lectura')}
                          error={errores['sap.modo']}
                        />
                      </>
                    )}
                    {b === 'ia' && (
                      <Chips
                        etiqueta="Herramientas"
                        opciones={f.opciones.herramientasIa}
                        elegidos={herramientas}
                        alCambiar={(v) => {
                          setHerramientas(v)
                          limpiarError('ia', 'ia.herramientas')
                        }}
                        error={errores.ia ?? errores['ia.herramientas']}
                      />
                    )}
                    {b === 'equipo' && (
                      <>
                        <Chips
                          etiqueta="Equipos"
                          opciones={f.opciones.equipos}
                          elegidos={equipos}
                          alCambiar={(v) => {
                            setEquipos(v)
                            limpiarError('equipo')
                          }}
                          error={errores.equipo}
                        />
                        <Chips
                          etiqueta="Telefonía"
                          unica
                          opciones={f.opciones.telefonia}
                          elegidos={[telefonia]}
                          alCambiar={(v) => {
                            setTelefonia(v[0] ?? 'ninguna')
                            limpiarError('equipo')
                          }}
                          error={errores['equipo.telefonia']}
                        />
                      </>
                    )}
                    <Input
                      aria-label={`Comentario para ${titulo}`}
                      placeholder="Comentario para TI (opcional)"
                      maxLength={2000}
                      value={detalles[b] ?? ''}
                      onChange={(e) => setDetalles((d) => ({ ...d, [b]: e.target.value }))}
                    />
                    {errores[`${b}.detalle`] && (
                      <p className="text-sm text-destructive">{errores[`${b}.detalle`]}</p>
                    )}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      {paso === 3 && (
        <div className="flex flex-col gap-4">
          <div className="rounded-lg border p-3 text-sm">
            <p className="font-medium">
              {ingreso ? `Ingreso de ${nombre}` : `Para ${f.yo.nombre}`}
            </p>
            <p className="text-xs text-muted-foreground">
              {ingreso
                ? [
                    `Ingresa el ${fecha(fechaIngreso)}`,
                    cargo,
                    area?.nombre,
                    f.sedes.find((s) => s.id === sedeId)?.nombre,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : (area?.nombre ?? f.yo.areaAd)}
            </p>
            <ul className="mt-2.5 flex flex-col gap-1.5">
              {LISTA_BLOQUES.filter((b) => bloques.has(b)).map((b) => {
                const Icono = BLOQUES[b].icono
                const partes =
                  b === 'correo'
                    ? [
                        `Cuenta ${etiqueta(f.opciones.tiposCorreo, tipoCorreo).toLowerCase()}`,
                        ...licencias.map((l) => etiqueta(f.opciones.licencias, l)),
                      ]
                    : b === 'siga'
                      ? accesos.map(
                          (a) =>
                            `${f.modulosSiga.find((m) => m.id === a.moduloSigaId)?.nombre ?? '—'} (${etiqueta(f.opciones.permisosSiga, a.permiso).toLowerCase()})`,
                        )
                      : b === 'sap'
                        ? [
                            ...sapEmpresas.map((id) => {
                              const e = f.empresas.find((x) => x.id === id)
                              return e ? nombreEmpresa(e) : ''
                            }),
                            etiqueta(f.opciones.modosSap, modoSap),
                          ]
                        : b === 'ia'
                          ? herramientas.map((h) => etiqueta(f.opciones.herramientasIa, h))
                          : [
                              ...equipos.map((e) => etiqueta(f.opciones.equipos, e)),
                              ...(telefonia !== 'ninguna'
                                ? [etiqueta(f.opciones.telefonia, telefonia)]
                                : []),
                            ]
                return (
                  <li key={b} className="flex items-start gap-2">
                    <Icono className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span>
                      <span className="font-medium">{BLOQUES[b].titulo}: </span>
                      {partes.filter(Boolean).join(', ')}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">Quién la aprueba</p>
            <ol className="flex flex-wrap items-center gap-1.5 text-sm" aria-label="Recorrido">
              {[
                area?.filtro ? `${area.filtro} (filtro)` : null,
                gerente ? `${gerente} (gerente)` : 'Tu gerente',
                'TI la atiende',
              ]
                .filter((x): x is string => !!x)
                .map((p, i) => (
                  <li key={p} className="flex items-center gap-1.5">
                    {i > 0 && <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />}
                    <span className="rounded-full bg-muted px-2.5 py-0.5">{p}</span>
                  </li>
                ))}
            </ol>
            <p className="text-xs text-pretty text-muted-foreground">
              {gerente
                ? 'Te avisamos por correo y Teams en cada paso.'
                : 'Aún no sabemos quién es tu gerente: al enviar se busca en RR.HH. Si no está, TI tiene que indicarlo.'}
            </p>
          </div>
          {errores.general && (
            <p className="text-sm text-destructive" role="alert">
              {errores.general}
            </p>
          )}
        </div>
      )}

      {paso === 4 && creada && (
        <div className="flex flex-col items-center gap-1 py-4 text-center" role="status">
          <span className="mb-2 grid size-11 place-items-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
            <Check className="size-5" aria-hidden />
          </span>
          <p className="font-medium">{creada.codigo} enviada</p>
          <p className="max-w-sm text-sm text-pretty text-muted-foreground">{creada.mensaje}</p>
          <p className="text-sm text-muted-foreground">
            Te avisamos por correo y Teams en cada paso.
          </p>
          <div className="mt-4 flex gap-2">
            <Button variant="outline" onClick={otra}>
              Crear otra
            </Button>
            <Button
              onClick={() => {
                alCerrar()
                alVer(creada.id)
              }}
            >
              Ver mi solicitud
            </Button>
          </div>
        </div>
      )}

      {paso !== 4 && (
        <div className="mt-5 flex items-center justify-between gap-2 border-t pt-4">
          <Button
            variant="outline"
            className={cn(paso === 1 && 'invisible')}
            onClick={() => setPaso((paso - 1) as Paso)}
          >
            Atrás
          </Button>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {paso === 3 ? 'Ctrl+Enter para enviar' : 'Ctrl+Enter para seguir'}
          </span>
          <Button disabled={enviando} onClick={siguiente}>
            {paso === 3 ? (enviando ? 'Enviando…' : 'Enviar solicitud') : 'Siguiente'}
          </Button>
        </div>
      )}
    </div>
  )
}

function Campo({
  id,
  etiqueta,
  error,
  className,
  children,
}: {
  id: string
  etiqueta: string
  error?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{etiqueta}</Label>
      {children}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

function ElegirLista({
  id,
  etiqueta,
  vacio,
  opciones,
  valor,
  error,
  alElegir,
}: {
  id: string
  etiqueta: string
  vacio: string
  opciones: { id: number; nombre: string }[]
  valor: number | null
  error?: string
  alElegir: (valor: number) => void
}) {
  return (
    <Campo id={id} etiqueta={etiqueta} error={error}>
      <Select value={valor ? String(valor) : ''} onValueChange={(v) => alElegir(Number(v))}>
        <SelectTrigger id={id} className="w-full" aria-invalid={!!error || undefined}>
          <SelectValue placeholder={vacio} />
        </SelectTrigger>
        <SelectContent>
          {opciones.map((o) => (
            <SelectItem key={o.id} value={String(o.id)}>
              {o.nombre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Campo>
  )
}

/** Opciones como fichas: varias a la vez, o una sola con "unica" */
function Chips({
  etiqueta,
  opciones,
  elegidos,
  alCambiar,
  unica = false,
  error,
}: {
  etiqueta: string
  opciones: Opcion[]
  elegidos: string[]
  alCambiar: (elegidos: string[]) => void
  unica?: boolean
  error?: string
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-xs text-muted-foreground">{etiqueta}</legend>
      <div className="flex flex-wrap gap-1.5">
        {opciones.map((o) => {
          const activo = elegidos.includes(o.valor)
          return (
            <button
              key={o.valor}
              type="button"
              role={unica ? 'radio' : 'checkbox'}
              aria-checked={activo}
              onClick={() =>
                alCambiar(
                  unica
                    ? [o.valor]
                    : activo
                      ? elegidos.filter((v) => v !== o.valor)
                      : [...elegidos, o.valor],
                )
              }
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors',
                activo ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
              )}
            >
              {activo && !unica && <Check className="size-3" aria-hidden />}
              {o.etiqueta}
            </button>
          )
        })}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </fieldset>
  )
}

/** Los módulos de SIGA, cada uno con su permiso */
function AccesosSiga({
  accesos,
  modulos,
  permisos,
  alCambiar,
  error,
}: {
  accesos: AccesoSiga[]
  modulos: { id: number; nombre: string }[]
  permisos: Opcion[]
  alCambiar: (accesos: AccesoSiga[]) => void
  error?: string
}) {
  const cambiar = (i: number, cambio: Partial<AccesoSiga>) =>
    alCambiar(accesos.map((a, j) => (j === i ? { ...a, ...cambio } : a)))
  const usados = new Set(accesos.map((a) => a.moduloSigaId))
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-xs text-muted-foreground">Módulos y permiso</legend>
      {accesos.map((a, i) => (
        <div key={i} className="flex items-center gap-2">
          <Select
            value={a.moduloSigaId ? String(a.moduloSigaId) : ''}
            onValueChange={(v) => cambiar(i, { moduloSigaId: Number(v) })}
          >
            <SelectTrigger
              className="min-w-0 flex-1"
              aria-label="Módulo"
              aria-invalid={(!!error && !a.moduloSigaId) || undefined}
            >
              <SelectValue placeholder="Elige el módulo" />
            </SelectTrigger>
            <SelectContent>
              {modulos
                .filter((m) => m.id === a.moduloSigaId || !usados.has(m.id))
                .map((m) => (
                  <SelectItem key={m.id} value={String(m.id)}>
                    {m.nombre}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Select value={a.permiso} onValueChange={(v) => cambiar(i, { permiso: v })}>
            <SelectTrigger className="w-32" aria-label="Permiso">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {permisos.map((p) => (
                <SelectItem key={p.valor} value={p.valor}>
                  {p.etiqueta}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Quitar módulo"
            disabled={accesos.length === 1}
            onClick={() => alCambiar(accesos.filter((_, j) => j !== i))}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      ))}
      {accesos.length < modulos.length && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => alCambiar([...accesos, { moduloSigaId: null, permiso: 'lectura' }])}
        >
          <Plus aria-hidden />
          Otro módulo
        </Button>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </fieldset>
  )
}
