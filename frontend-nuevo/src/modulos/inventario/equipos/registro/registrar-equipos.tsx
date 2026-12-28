import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ChevronRight, CircleCheck, Printer, ReceiptText, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { FormularioDePanel, PanelLateral } from '@/compartido/panel'
import { PanelCatalogo } from '@/modulos/configuracion/catalogos/catalogos'
import { catalogoDe } from '@/modulos/configuracion/catalogos/definiciones'
import {
  compraParaEnviar,
  compraVacia,
  conCambios,
  faltaEnCompra,
  useContratos,
} from '@/modulos/operaciones/compras/compra-de-equipos'
import { CamposDeCompra, Modalidad } from '@/modulos/operaciones/compras/datos-compra'
import { aNumero } from '@/modulos/operaciones/compras/modelo'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { AsignarEquipo } from '../accion-asignacion'
import { ImprimirEtiqueta } from '../accion-etiqueta'
import { consultaEquipo } from '../consultas'
import { API_EQUIPOS, type OpcionesEquipo } from '../modelo'
import {
  cuantosEquipos,
  equiposDe,
  etiquetaMas,
  faltaEnGrupo,
  grupoNuevo,
  grupoParaEnviar,
  guardarBorrador,
  leerBorrador,
  type Borrador,
  type Grupo,
} from './modelo'
import { PasoCodigos } from './paso-codigos'
import { PasoModelo } from './paso-modelo'

/** Registrar equipos: uno o varios, con su compra o alquiler. Al cerrar se conserva lo avanzado. */
export function PanelDeRegistro({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  return (
    <PanelLateral abierto={abierto} alCerrar={alCerrar} ancho="lg">
      <Registro alCerrar={alCerrar} />
    </PanelLateral>
  )
}

/** Lo que quedó registrado */
interface Registrado {
  etiquetas: string[]
  compra: 'registrada' | 'pendiente'
  alquiler: boolean
  /** Quien registra puede completar la compra después (si no, la completa otra persona) */
  puedeCompletar: boolean
}

function Registro({ alCerrar }: { alCerrar: () => void }) {
  const opciones = useQuery({
    queryKey: ['equipos', 'opciones'],
    queryFn: () => api.get<OpcionesEquipo>(`${API_EQUIPOS}/opciones`),
    staleTime: 5 * 60_000,
  })
  const [registrado, setRegistrado] = useState<Registrado | null>(null)
  const [vez, setVez] = useState(0)

  if (registrado) {
    return (
      <Listo
        registrado={registrado}
        alTerminar={alCerrar}
        alSeguir={() => {
          setRegistrado(null)
          setVez(vez + 1)
        }}
      />
    )
  }
  if (!opciones.data) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <SheetTitle>Registrar equipos</SheetTitle>
        {opciones.isError ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {ErrorApi.desde(opciones.error).message}
          </p>
        ) : (
          <>
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-60 w-full" />
          </>
        )}
      </div>
    )
  }
  return (
    <Pasos key={vez} opciones={opciones.data} alCerrar={alCerrar} alRegistrar={setRegistrado} />
  )
}

/** Los errores de un prefijo, sin él: "grupos.1.equipos.3.numeroSerie" → "3.numeroSerie" */
const bajo = (errores: Record<string, string>, prefijo: string) =>
  Object.fromEntries(
    Object.entries(errores)
      .filter(([campo]) => campo.startsWith(prefijo))
      .map(([campo, mensaje]) => [campo.slice(prefijo.length), mensaje]),
  )

function Pasos({
  opciones,
  alCerrar,
  alRegistrar,
}: {
  opciones: OpcionesEquipo
  alCerrar: () => void
  alRegistrar: (r: Registrado) => void
}) {
  const queryClient = useQueryClient()
  const { usuario, puede } = useSesion()
  const vacio = (): Borrador => ({
    paso: 1,
    empresaId: '',
    sedeId: '',
    actual: 0,
    grupos: [grupoNuevo(opciones)],
    compra: compraVacia(),
  })
  const [recuperado, setRecuperado] = useState(() => leerBorrador(usuario.id) !== null)
  const [b, setBorrador] = useState<Borrador>(() => leerBorrador(usuario.id) ?? vacio())
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)
  const [creandoModelo, setCreandoModelo] = useState(false)
  useEffect(() => guardarBorrador(usuario.id, b), [usuario.id, b])

  const grupo = b.grupos[b.actual]
  const empresa = opciones.empresas.find((e) => String(e.id) === b.empresaId)
  const alquiler = empresa?.perteneceHolding === false
  // Sin permiso de compras el registro termina en el paso 2: la compra queda para quien la lleva
  const conCompra = puede('operaciones.compras.crear')
  const pasos = conCompra ? 3 : 2
  const { contratos, contrato, cargando } = useContratos(
    b.empresaId,
    alquiler && conCompra,
    b.compra.contrato,
  )

  const cambiar = (cambios: Partial<Borrador>) => {
    setErrores({})
    setBorrador((p) => ({ ...p, ...cambios }))
  }
  const cambiarGrupo = (indice: number, cambios: Partial<Grupo>) => {
    setErrores({})
    setBorrador((p) => ({
      ...p,
      grupos: p.grupos.map((g, i) => (i === indice ? { ...g, ...cambios } : g)),
    }))
  }

  const tipoDe = (g: Grupo) =>
    opciones.modelos.find((m) => String(m.id) === g.modeloId)?.tipoActivoId
  const tipoActivoId = tipoDe(grupo)
  const siguiente = useQuery({
    queryKey: ['equipos', 'siguiente-etiqueta', b.empresaId, String(tipoActivoId ?? '')],
    queryFn: () =>
      api.get<{ etiqueta: string | null; aviso: string | null }>(
        `${API_EQUIPOS}/siguiente-etiqueta`,
        { empresaId: b.empresaId, tipoActivoId },
      ),
    enabled: !!b.empresaId && !!tipoActivoId,
  })
  // Los del mismo tipo en los modelos anteriores toman primero su etiqueta
  const antes = b.grupos
    .slice(0, b.actual)
    .filter((g) => tipoDe(g) === tipoActivoId)
    .reduce((n, g) => n + g.equipos.length, 0)
  const etiquetaDe = (fila: number) =>
    siguiente.data?.etiqueta ? etiquetaMas(siguiente.data.etiqueta, antes + fila) : null

  const total = equiposDe(b.grupos).length
  const modelos = b.grupos.map((g, i) => {
    const modelo = opciones.modelos.find((m) => String(m.id) === g.modeloId)
    return {
      clave: String(i),
      nombre: [modelo?.nombre, b.grupos.length > 1 && g.color].filter(Boolean).join(', '),
      cantidad: g.equipos.length,
      precio: g.precio,
    }
  })

  const seguirACodigos = () => {
    const faltan = faltaEnGrupo(grupo, b, opciones)
    if (Object.keys(faltan).length) {
      setErrores(
        Object.fromEntries(Object.entries(faltan).map(([c, m]) => [`grupos.${b.actual}.${c}`, m])),
      )
      return
    }
    // El aviso de la etiqueta (a la empresa le falta su abreviatura) ya está a la vista
    if (!siguiente.data?.aviso) cambiar({ paso: 2 })
  }

  /** ¿Los códigos están completos y ninguno está ya registrado? Lleva al modelo con el problema */
  const codigosListos = async () => {
    const incompleto = b.grupos.findIndex((g) => g.serieEnEspera || !g.equipos.length)
    if (incompleto >= 0) {
      cambiar({ paso: 2, actual: incompleto })
      const espera = b.grupos[incompleto].serieEnEspera
      toast.error(
        espera
          ? `Falta el segundo código de ${espera}.`
          : 'Agrega al menos un equipo de cada modelo.',
      )
      return false
    }
    const series = equiposDe(b.grupos).flatMap((e) => [e.serie, e.imei2].filter(Boolean))
    try {
      const { registradas } = await api.post<{ registradas: string[] }>(
        `${API_EQUIPOS}/series-registradas`,
        { series },
      )
      const ya: Record<string, string> = {}
      b.grupos.forEach((g, i) =>
        g.equipos.forEach((e, j) => {
          if (registradas.includes(e.serie) || registradas.includes(e.imei2))
            ya[`grupos.${i}.equipos.${j}.numeroSerie`] = 'Ya está registrado en otro equipo.'
        }),
      )
      const primero = Object.keys(ya)[0]
      if (!primero) return true
      cambiar({ paso: 2, actual: Number(primero.split('.')[1]) })
      setErrores(ya)
      toast.error('Quita los que ya están registrados.')
    } catch (e) {
      toast.error(ErrorApi.desde(e).message)
    }
    return false
  }

  /** Lo que rechazó el servidor, en el paso y el modelo donde se corrige */
  const mostrar = (recibidos: Record<string, string>) => {
    const claves = Object.keys(recibidos)
    const deGrupo = claves.map((c) => /^grupos\.(\d+)\.(equipos\.)?/.exec(c)).find(Boolean)
    if (deGrupo) {
      cambiar({ actual: Number(deGrupo[1]), paso: deGrupo[2] ? 2 : 1 })
      setErrores(recibidos)
    } else {
      cambiar({ paso: conCompra ? 3 : 2 })
      setErrores({
        ...bajo(recibidos, 'compra.'),
        ...Object.fromEntries(
          Object.entries(bajo(recibidos, 'precios.')).map(([i, m]) => [`precio.${i}`, m]),
        ),
      })
    }
  }

  const registrar = async (ahora: boolean) => {
    if (ahora) {
      const faltan = faltaEnCompra(b.compra, alquiler, contrato, modelos)
      if (Object.keys(faltan).length) {
        setErrores(faltan)
        toast.error('Revisa los datos marcados.')
        return
      }
    }
    setEnviando(true)
    setErrores({})
    try {
      const { etiquetas } = await api.post<{ etiquetas: string[][] }>(`${API_EQUIPOS}/ingreso`, {
        grupos: b.grupos.map((g) => grupoParaEnviar(g, b, opciones)),
        precios: ahora ? b.grupos.map((g) => aNumero(g.precio)) : [],
        compra: ahora ? compraParaEnviar(b.compra, alquiler, contrato) : null,
      })
      guardarBorrador(usuario.id, null)
      for (const clave of ['equipos', 'compras', 'asignaciones'])
        void queryClient.invalidateQueries({ queryKey: [clave] })
      alRegistrar({
        etiquetas: etiquetas.flat(),
        compra: ahora ? 'registrada' : 'pendiente',
        alquiler,
        puedeCompletar: conCompra,
      })
    } catch (e) {
      const error = ErrorApi.desde(e)
      if (Object.keys(error.errores).length) mostrar(error.errores)
      toast.error(error.message)
    } finally {
      setEnviando(false)
    }
  }

  const seguirDeCodigos = async () => {
    setEnviando(true)
    const listos = await codigosListos()
    setEnviando(false)
    if (!listos) return
    if (conCompra) cambiar({ paso: 3 })
    else await registrar(false)
  }

  const quitarModelo = (indice: number) => {
    const quedan = b.grupos.filter((_, i) => i !== indice)
    cambiar({
      grupos: quedan,
      actual: Math.min(b.actual > indice ? b.actual - 1 : b.actual, quedan.length - 1),
    })
  }

  if (creandoModelo) {
    return (
      <>
        <SheetTitle className="sr-only">Crear un modelo</SheetTitle>
        <SheetDescription className="sr-only">Al crearlo queda elegido.</SheetDescription>
        <PanelCatalogo
          catalogo={catalogoDe('modelos')!}
          fila={null}
          alCerrar={() => setCreandoModelo(false)}
          alCrear={(id) => {
            void queryClient
              .invalidateQueries({ queryKey: ['equipos', 'opciones'] })
              .then(() => id && cambiarGrupo(b.actual, { modeloId: String(id) }))
            setCreandoModelo(false)
          }}
        />
      </>
    )
  }

  const otros = b.grupos.length > 1
  const alAtras =
    b.paso === 3
      ? () => cambiar({ paso: 2 })
      : b.paso === 2
        ? () => cambiar({ paso: 1 })
        : otros && !grupo.equipos.length
          ? () => {
              // Un modelo que se empezó a agregar y no va
              quitarModelo(b.actual)
              cambiar({ paso: 2 })
            }
          : null

  return (
    <FormularioDePanel
      titulo="Registrar equipos"
      descripcion={`Paso ${b.paso} de ${pasos}: ${
        b.paso === 1
          ? 'qué llegó'
          : b.paso === 2
            ? 'los códigos de cada equipo'
            : alquiler
              ? 'los datos del alquiler'
              : 'los datos de la compra'
      }`}
      alEnviar={() => {
        if (enviando) return
        if (b.paso === 1) seguirACodigos()
        else if (b.paso === 2) void seguirDeCodigos()
        else void registrar(true)
      }}
      pie={
        <>
          <Button type="button" variant="outline" disabled={enviando} onClick={alAtras ?? alCerrar}>
            {b.paso === 3 && <ArrowLeft className="sm:hidden" aria-hidden />}
            <span className={b.paso === 3 ? 'max-sm:sr-only' : undefined}>
              {alAtras ? 'Atrás' : 'Cerrar'}
            </span>
          </Button>
          <span className="flex-1" />
          {b.paso === 3 && (
            <Button
              type="button"
              variant="outline"
              disabled={enviando}
              onClick={() => void registrar(false)}
            >
              Completar después
            </Button>
          )}
          <Button type="submit" disabled={enviando || (b.paso === 3 && cargando)}>
            {enviando ? (
              b.paso === 2 && conCompra ? (
                'Revisando…'
              ) : (
                'Registrando…'
              )
            ) : b.paso === 3 || (b.paso === 2 && !conCompra) ? (
              // En el celular los tres botones no caben con la cantidad
              <span>
                Registrar{' '}
                <span className={b.paso === 3 ? 'max-sm:hidden' : undefined}>
                  {cuantosEquipos(total)}
                </span>
              </span>
            ) : (
              'Continuar'
            )}
          </Button>
        </>
      }
    >
      {recuperado && (
        <div className="flex items-center gap-2 rounded-lg bg-muted py-1 pr-1 pl-3 text-sm">
          <span className="flex-1 text-pretty">Sigues donde te quedaste.</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setRecuperado(false)
              cambiar(vacio())
            }}
          >
            Empezar de cero
          </Button>
        </div>
      )}

      {b.paso === 1 && (
        <PasoModelo
          borrador={b}
          grupo={grupo}
          opciones={opciones}
          etiqueta={etiquetaDe(0)}
          aviso={siguiente.data?.aviso ?? null}
          errores={bajo(errores, `grupos.${b.actual}.`)}
          alCambiar={cambiar}
          alCambiarGrupo={(cambios) => cambiarGrupo(b.actual, cambios)}
          alCrearModelo={() => setCreandoModelo(true)}
        />
      )}
      {b.paso === 2 && (
        <PasoCodigos
          key={b.actual}
          borrador={b}
          grupo={grupo}
          indice={b.actual}
          opciones={opciones}
          etiquetaDe={etiquetaDe}
          errores={bajo(errores, `grupos.${b.actual}.equipos.`)}
          alCambiarGrupo={(cambios) => cambiarGrupo(b.actual, cambios)}
          alAgregarModelo={() =>
            cambiar({
              paso: 1,
              actual: b.grupos.length,
              grupos: [...b.grupos, grupoNuevo(opciones)],
            })
          }
          alIrAModelo={(actual) => cambiar({ actual })}
          alQuitarModelo={quitarModelo}
        />
      )}
      {b.paso === 3 && (
        <>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Modalidad alquiler={alquiler} />
            {cuantosEquipos(total)}, {empresa?.nombre}
          </p>
          {cargando ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <CamposDeCompra
              alquiler={alquiler}
              datos={b.compra}
              alCambiar={(cambios) => {
                setErrores({})
                setBorrador((p) => ({ ...p, compra: conCambios(p.compra, cambios) }))
              }}
              modelos={modelos}
              alPrecio={(clave, precio) => cambiarGrupo(Number(clave), { precio })}
              contratos={contratos}
              contrato={contrato}
              errores={errores}
            />
          )}
        </>
      )}
    </FormularioDePanel>
  )
}

/** Registrados: sus etiquetas y lo que suele seguir, en este mismo panel */
function Listo({
  registrado: { etiquetas, compra, alquiler, puedeCompletar },
  alTerminar,
  alSeguir,
}: {
  registrado: Registrado
  alTerminar: () => void
  alSeguir: () => void
}) {
  const { puede } = useSesion()
  const [vista, setVista] = useState<'listo' | 'imprimir' | 'entregar'>('listo')
  const uno = etiquetas.length === 1
  const equipo = useQuery({ ...consultaEquipo(etiquetas[0]), enabled: vista === 'entregar' })

  if (vista === 'imprimir')
    return <ImprimirEtiqueta etiquetas={etiquetas} alTerminar={() => setVista('listo')} />
  if (vista === 'entregar' && equipo.data)
    return <AsignarEquipo e={equipo.data} alTerminar={alTerminar} />

  const que = alquiler ? 'el alquiler' : 'la compra'
  const seguir = [
    {
      icono: Printer,
      titulo: uno ? 'Imprimir su etiqueta' : `Imprimir las ${etiquetas.length} etiquetas`,
      hacer: () => setVista('imprimir'),
      visible: true,
    },
    {
      icono: UserPlus,
      titulo: 'Entregar a una persona',
      hacer: () => setVista('entregar'),
      visible:
        uno && puede('inventario.asignaciones.asignar') && puede('inventario.equipos.ver-detalle'),
    },
  ].filter((s) => s.visible)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SheetHeader className="border-b pr-14">
        <SheetTitle className="flex items-center gap-2">
          <CircleCheck className="size-5 text-emerald-600 dark:text-emerald-400" aria-hidden />
          {uno ? 'Equipo registrado' : `${etiquetas.length} equipos registrados`}
        </SheetTitle>
        <SheetDescription>{uno ? 'Ya está disponible.' : 'Ya están disponibles.'}</SheetDescription>
      </SheetHeader>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        <ul aria-label="Etiquetas" className="flex flex-wrap gap-1.5">
          {etiquetas.map((e) => (
            <li
              key={e}
              className="rounded-md bg-accent px-2 py-0.5 font-mono text-sm font-medium text-accent-foreground"
            >
              {e}
            </li>
          ))}
        </ul>
        <p className="flex gap-2 rounded-lg bg-muted p-3 text-sm text-pretty">
          <ReceiptText className="mt-0.5 size-4 shrink-0" aria-hidden />
          {compra === 'registrada'
            ? `También se registró ${que}.`
            : `Falta ${que}. ${puedeCompletar ? 'Complétala' : 'Quien lleva las compras la completa'} en Compras, en "Por completar".`}
        </p>
        <ul className="divide-y overflow-hidden rounded-lg border">
          {seguir.map(({ icono: Icono, titulo, hacer }) => (
            <li key={titulo}>
              <button
                type="button"
                onClick={hacer}
                className="flex w-full items-center gap-3 px-3 py-3 text-left text-sm font-medium outline-none hover:bg-muted/60 focus-visible:bg-muted"
              >
                <Icono className="size-4" aria-hidden />
                <span className="flex-1">{titulo}</span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        {vista === 'entregar' && equipo.isError && (
          <p role="alert" className="text-sm text-destructive">
            {ErrorApi.desde(equipo.error).message}
          </p>
        )}
      </div>
      <SheetFooter className="flex-row border-t">
        <Button variant="outline" className="flex-1" onClick={alSeguir}>
          Registrar más
        </Button>
        <Button className="flex-1" onClick={alTerminar}>
          Terminar
        </Button>
      </SheetFooter>
    </div>
  )
}
