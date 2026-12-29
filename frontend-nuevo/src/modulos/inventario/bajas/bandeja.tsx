import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { CircleCheck, FileText, Laptop, PackageX, SearchX, X } from 'lucide-react'
import { toast } from 'sonner'
import { SinNadaAun } from '@/compartido/sin-nada-aun'
import { Encabezado } from '@/diseno/encabezado'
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
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Buscador } from '@/compartido/bandeja'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { DialogoFirmar, DialogoRechazar } from '@/compartido/firmar-o-rechazar'
import { usePantallaAncha } from '@/compartido/pantalla'
import { Campo } from '@/compartido/panel'
import { VisorDocumento, type DocumentoAbierto } from '@/compartido/visor-documento'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha, fechaHora } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import {
  API_BAJAS,
  ESTADOS_BAJA,
  bajasDeLaVista,
  cuentasDeBajas,
  type BusquedaBajas,
  type DetalleBaja,
  type ResumenBaja,
  type VistaBajas,
} from './modelo'

const ruta = getRouteApi('/con-sesion/inventario/bajas')
const claveDetalle = (id: number) => ['bajas', 'detalle', id]

/**
 * Informes de baja: TI ve todos y corrige los rechazados; el gerente que debe firmar ve los suyos y los firma o
 * rechaza. Dar de baja se hace desde la ficha del equipo.
 */
export function BandejaBajas() {
  useTituloDePantalla('Informes de baja')
  const busqueda = ruta.useSearch() as BusquedaBajas
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const buscador = useRef<HTMLInputElement>(null)
  const { puede } = useSesion()
  const ti = puede('inventario.equipos.ver-detalle')

  const lista = useQuery({
    queryKey: ['bajas', 'lista'],
    queryFn: () => api.get<ResumenBaja[]>(API_BAJAS),
    refetchInterval: 60_000,
  })
  const todos = lista.data ?? []
  const cuentas = cuentasDeBajas(todos)
  const vista: VistaBajas =
    busqueda.vista ?? (!ti && cuentas.POR_FIRMAR > 0 ? 'POR_FIRMAR' : 'TODOS')
  const filas = bajasDeLaVista(todos, vista, busqueda.q)

  const cambiar = (cambios: Partial<BusquedaBajas>, reemplazar = false) =>
    navigate({ search: (previo) => ({ ...previo, ...cambios }), replace: reemplazar })
  const abrir = (b: number | undefined) =>
    navigate({ search: (previo) => ({ ...previo, b }), replace: true, resetScroll: false })

  const vistas: { id: VistaBajas; titulo: string }[] = [
    { id: 'TODOS', titulo: 'Todos' },
    { id: 'POR_FIRMAR', titulo: 'Por firmar' },
    { id: 'RECHAZADO', titulo: 'Rechazados' },
    { id: 'FIRMADO', titulo: 'Firmados' },
    ...(ti ? [{ id: 'REGISTRADO' as const, titulo: 'Sin firma' }] : []),
  ]
  const panel = busqueda.b ? <DetalleDeBaja key={busqueda.b} id={busqueda.b} /> : null

  // No hay ningún informe: sin vistas ni panel vacíos al lado
  const sinNada = lista.data?.length === 0 && !busqueda.b

  return (
    <div
      className={cn(
        'grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))]',
        !sinNada && 'lg:grid-cols-[minmax(0,1fr)_minmax(26rem,32rem)]',
      )}
    >
      <Encabezado titulo="Informes de baja" />
      <section
        aria-label="Informes de baja"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        {!sinNada && (
          <div className="flex flex-col gap-2 border-b p-3">
            <div className="flex flex-wrap items-center gap-2">
              {todos.length > 8 && (
                <Buscador
                  etiqueta="Buscar informes"
                  ejemplo="Código, etiqueta o gerente"
                  ref={buscador}
                  valor={busqueda.q ?? ''}
                  alCambiar={(q) => cambiar({ q: q || undefined }, true)}
                />
              )}
            </div>
            <nav
              aria-label="Vistas"
              className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]"
            >
              {vistas.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-current={vista === v.id ? 'page' : undefined}
                  onClick={() => cambiar({ vista: v.id, b: undefined })}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors',
                    vista === v.id
                      ? 'bg-accent font-medium text-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {v.titulo}
                  {!!cuentas[v.id] && (
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        vista === v.id && 'opacity-80',
                        vista !== v.id &&
                          (v.id === 'POR_FIRMAR' || v.id === 'RECHAZADO') &&
                          'font-semibold text-amber-600',
                      )}
                    >
                      {cuentas[v.id]}
                    </span>
                  )}
                </button>
              ))}
            </nav>
            {!ti && cuentas.POR_FIRMAR > 0 && (
              <p className="flex items-center gap-2.5 rounded-lg bg-amber-500/12 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                <PackageX className="size-4 shrink-0" aria-hidden />
                <span>
                  <span className="font-medium">
                    Tienes {cuentas.POR_FIRMAR}{' '}
                    {cuentas.POR_FIRMAR === 1 ? 'informe de baja' : 'informes de baja'} por firmar.
                  </span>{' '}
                  Revisa el motivo y fírmalo, o recházalo si algo no está bien.
                </span>
              </p>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {lista.isError ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              {ErrorApi.desde(lista.error).message}
            </p>
          ) : !lista.data ? (
            <div className="flex flex-col gap-1 p-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : sinNada ? (
            <SinNadaAun
              icono={PackageX}
              titulo="Aún no hay informes de baja"
              texto={
                ti
                  ? 'Los equipos se dan de baja desde su ficha.'
                  : 'Cuando TI te envíe un informe de baja para firmar, aparecerá aquí.'
              }
            />
          ) : filas.length === 0 ? (
            <Vacio buscando={!!busqueda.q} ti={ti} />
          ) : (
            <ul>
              {filas.map((f) => (
                <Fila key={f.id} f={f} abierta={busqueda.b === f.id} alAbrir={() => abrir(f.id)} />
              ))}
            </ul>
          )}
        </div>
      </section>

      {sinNada ? null : ancha ? (
        <aside
          aria-label="Informe abierto"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
        >
          {panel ?? (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-2">
                <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <PackageX className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-medium">Elige un informe</p>
                <p className="max-w-60 text-xs text-pretty text-muted-foreground">
                  Se abre aquí, con el motivo, las firmas y su historial.
                </p>
              </div>
            </div>
          )}
        </aside>
      ) : (
        <Sheet open={!!busqueda.b} onOpenChange={(a) => !a && abrir(undefined)}>
          <SheetContent side="bottom" className="h-[88dvh] gap-0 rounded-t-2xl p-0">
            <SheetTitle className="sr-only">Informe de baja</SheetTitle>
            <SheetDescription className="sr-only">
              El informe, sus firmas y su historial.
            </SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}

function Fila({ f, abierta, alAbrir }: { f: ResumenBaja; abierta: boolean; alAbrir: () => void }) {
  const estado = ESTADOS_BAJA[f.estado]
  return (
    <li className="border-t first:border-t-0">
      <button
        type="button"
        aria-current={abierta ? 'true' : undefined}
        onClick={alAbrir}
        className={cn(
          'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
          abierta ? 'bg-accent' : 'hover:bg-muted/60',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="shrink-0 font-mono text-xs text-muted-foreground">{f.codigo}</span>
            <span className="truncate text-sm font-medium">
              {f.etiqueta}
              {f.equipo && <span className="font-normal text-muted-foreground"> · {f.equipo}</span>}
            </span>
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {f.estado === 'REGISTRADO'
              ? `Sin firma · ${fecha(f.fechaInforme)}`
              : `${f.firmante ?? 'Sin firmante'} · ${fecha(f.fechaInforme)}`}
          </span>
        </span>
        <span
          className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', estado.tono)}
        >
          {estado.nombre}
        </span>
      </button>
    </li>
  )
}

function Vacio({ buscando, ti }: { buscando: boolean; ti: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        {buscando ? (
          <SearchX className="size-5" aria-hidden />
        ) : (
          <CircleCheck className="size-5" aria-hidden />
        )}
      </span>
      <p className="text-sm font-medium">{buscando ? 'Sin resultados' : 'Nada por aquí'}</p>
      <p className="max-w-xs text-xs text-pretty text-muted-foreground">
        {buscando
          ? 'Nada coincide con la búsqueda.'
          : ti
            ? 'Los equipos se dan de baja desde su ficha.'
            : 'Cuando TI te envíe un informe de baja para firmar, aparecerá aquí.'}
      </p>
    </div>
  )
}

function Firma({
  titulo,
  nombre,
  imagen,
}: {
  titulo: string
  nombre: string | null
  imagen: string | null
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border p-2.5">
      <span className="text-xs text-muted-foreground">{titulo}</span>
      {imagen ? (
        <img
          src={imagen}
          alt={`Firma de ${nombre ?? titulo}`}
          className="h-12 object-contain object-left"
        />
      ) : (
        <span className="grid h-12 place-items-center rounded-md bg-muted/60 text-xs text-muted-foreground">
          Espera su firma
        </span>
      )}
      <span className="truncate text-sm">{nombre ?? '—'}</span>
    </div>
  )
}

function DetalleDeBaja({ id }: { id: number }) {
  const queryClient = useQueryClient()
  const { puede } = useSesion()
  const consulta = useQuery({
    queryKey: claveDetalle(id),
    queryFn: () => api.get<DetalleBaja>(`${API_BAJAS}/${id}`),
  })
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  const [firmando, setFirmando] = useState(false)
  const [rechazando, setRechazando] = useState(false)
  const [corrigiendo, setCorrigiendo] = useState(false)
  const d = consulta.data

  if (consulta.isError) {
    return (
      <p className="p-6 text-sm text-muted-foreground" role="alert">
        {ErrorApi.desde(consulta.error).message}
      </p>
    )
  }
  if (!d) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const actualizar = (nuevo: DetalleBaja) => {
    queryClient.setQueryData(claveDetalle(id), nuevo)
    void queryClient.invalidateQueries({ queryKey: ['bajas', 'lista'] })
    void queryClient.invalidateQueries({ queryKey: ['inicio'] })
  }
  const estado = ESTADOS_BAJA[d.estado]
  const sinFirma = d.estado === 'REGISTRADO'
  const textos: [string, string | null][] = sinFirma
    ? [
        ['Motivo', d.relacionSolicitud],
        ['Por qué', d.detalleRevision],
      ]
    : [
        ['Relación solicitud', d.relacionSolicitud],
        ['Detalle de la revisión', d.detalleRevision],
        ['Concepto técnico', d.conceptoTecnico],
        ['Observaciones del gerente', d.observacionesFirmante],
      ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-start gap-2 border-b px-4 py-3 pr-14 lg:pr-4">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-muted-foreground">{d.codigo}</p>
          <h2 className="text-base font-semibold">
            {d.etiqueta}
            <span className="font-normal text-muted-foreground">
              {' '}
              · {[d.tipo, d.modelo].filter(Boolean).join(' ')}
            </span>
          </h2>
          <p className="text-sm text-muted-foreground">
            {[d.serie && `Serie ${d.serie}`, fecha(d.fechaInforme)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <span
          className={cn(
            'mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
            estado.tono,
          )}
        >
          {estado.nombre}
        </span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {d.puedeFirmar && (
          <p className="rounded-lg bg-amber-500/12 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
            TI te pide firmar la baja de este equipo. Revisa el motivo y el PDF antes de firmar.
          </p>
        )}
        {d.estado === 'RECHAZADO' && d.motivoRechazo && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-pretty text-destructive">
            {d.firmante ?? 'El gerente'} lo rechazó: “{d.motivoRechazo}”
          </p>
        )}
        {!sinFirma && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {[
              ['Sucursal', d.sucursal],
              ['Ubicación', d.ubicacion],
              ['Unidad funcional', d.unidadFuncional],
              ['Usuario', d.usuarioEquipo],
            ].map(([t, v]) => (
              <div key={t} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{t}</dt>
                <dd className="truncate">{v || '—'}</dd>
              </div>
            ))}
          </dl>
        )}
        {textos.map(
          ([titulo, texto]) =>
            texto && (
              <section key={titulo}>
                <h3 className="mb-1 text-xs font-medium text-muted-foreground">{titulo}</h3>
                <p className="text-sm whitespace-pre-line">{texto}</p>
              </section>
            ),
        )}
        {!sinFirma && (
          <div className="grid grid-cols-2 gap-2">
            <Firma
              titulo="TI"
              nombre={d.tecnico}
              imagen={d.firmaTecnico ? urlApi(`${API_BAJAS}/${d.id}/firmas/tecnico/imagen`) : null}
            />
            <Firma
              titulo="Gerente de área"
              nombre={d.firmante}
              imagen={d.firmaGerente ? urlApi(`${API_BAJAS}/${d.id}/firmas/gerente/imagen`) : null}
            />
          </div>
        )}
        {d.historial.length > 0 && (
          <section>
            <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">Historial</h3>
            <ol className="flex flex-col gap-2 border-l pl-3">
              {d.historial.map((p, i) => (
                <li key={i} className="text-sm">
                  <span className="font-medium">{ACCIONES[p.accion] ?? p.accion}</span>
                  <span className="text-muted-foreground">
                    {p.nombre && ` · ${p.nombre}`} · {fechaHora(p.fecha)}
                  </span>
                  {p.comentario && (
                    <p className="text-pretty text-muted-foreground">“{p.comentario}”</p>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <footer className="flex flex-wrap justify-end gap-2 border-t p-3">
        {puede('inventario.equipos.ver-detalle') && (
          <Button variant="ghost" asChild>
            <Link to="/inventario/equipos/$etiqueta" params={{ etiqueta: d.etiqueta }}>
              <Laptop aria-hidden />
              Ver equipo
            </Link>
          </Button>
        )}
        {!sinFirma && (
          <Button
            variant="outline"
            onClick={() =>
              setDocumento({ ruta: `${API_BAJAS}/${d.id}/pdf`, titulo: `Informe ${d.codigo}` })
            }
          >
            <FileText aria-hidden />
            Ver PDF
          </Button>
        )}
        {d.puedeFirmar && (
          <>
            <Button variant="outline" onClick={() => setRechazando(true)}>
              <X aria-hidden />
              Rechazar
            </Button>
            <Button onClick={() => setFirmando(true)}>Firmar</Button>
          </>
        )}
        {d.estado === 'RECHAZADO' && puede('inventario.equipos.dar-baja') && (
          <Button onClick={() => setCorrigiendo(true)}>Corregir y reenviar</Button>
        )}
      </footer>

      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
      {firmando && (
        <DialogoFirmar
          titulo={`Firmar ${d.codigo}`}
          descripcion={`Apruebas la baja de ${d.etiqueta} por el motivo del informe.`}
          alCerrar={() => setFirmando(false)}
          alFirmar={async (firma, observaciones) => {
            actualizar(
              await api.post<DetalleBaja>(`${API_BAJAS}/${d.id}/firmar`, { firma, observaciones }),
            )
            toast.success('Informe firmado.')
          }}
        />
      )}
      {rechazando && (
        <DialogoRechazar
          titulo={`Rechazar ${d.codigo}`}
          descripcion="TI lo corrige con tu motivo y te lo vuelve a enviar."
          alCerrar={() => setRechazando(false)}
          alRechazar={async (motivo) => {
            actualizar(await api.post<DetalleBaja>(`${API_BAJAS}/${d.id}/rechazar`, { motivo }))
            toast.success('Rechazado. TI verá tu motivo.')
          }}
        />
      )}
      {corrigiendo && (
        <Corregir d={d} alCerrar={() => setCorrigiendo(false)} alGuardar={actualizar} />
      )}
    </div>
  )
}

const ACCIONES: Record<string, string> = {
  ENVIADO: 'Enviado a firmar',
  RECHAZADO: 'Rechazado',
  CORREGIDO: 'Corregido y reenviado',
  FIRMADO: 'Firmado',
  REGISTRADO: 'Registrado sin firma',
  ANULADO: 'Anulado al restaurar el equipo',
}

/** Corregir un informe rechazado y reenviarlo (al mismo gerente u otro) */
function Corregir({
  d,
  alCerrar,
  alGuardar,
}: {
  d: DetalleBaja
  alCerrar: () => void
  alGuardar: (nuevo: DetalleBaja) => void
}) {
  const [c, setC] = useState({
    fechaInforme: d.fechaInforme,
    sucursal: d.sucursal ?? '',
    ubicacion: d.ubicacion ?? '',
    unidadFuncional: d.unidadFuncional ?? '',
    usuarioEquipo: d.usuarioEquipo ?? '',
    relacionSolicitud: d.relacionSolicitud ?? '',
    detalleRevision: d.detalleRevision ?? '',
    conceptoTecnico: d.conceptoTecnico ?? '',
    comentario: '',
  })
  const [firmante, setFirmante] = useState<PersonaEncontrada | null>(
    d.firmantePersonaId
      ? {
          id: d.firmantePersonaId,
          nombre: d.firmante ?? '',
          tipoDocumento: null,
          numeroDocumento: d.firmanteDocumento,
          empresa: null,
          sede: null,
          cargo: null,
        }
      : null,
  )
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)
  const poner = (campo: keyof typeof c) => (e: { target: { value: string } }) => {
    setC((p) => ({ ...p, [campo]: e.target.value }))
    setErrores({})
  }

  const guardar = async () => {
    setGuardando(true)
    try {
      const nuevo = await api.put<DetalleBaja>(`${API_BAJAS}/${d.id}`, {
        ...c,
        fechaInforme: c.fechaInforme || null,
        firmantePersonaId: firmante?.id ?? null,
      })
      alGuardar(nuevo)
      toast.success(`Corregido y reenviado a ${nuevo.firmante ?? 'firmar'}.`)
      alCerrar()
    } catch (e) {
      const err = ErrorApi.desde(e)
      if (Object.keys(err.errores).length) setErrores(err.errores)
      else toast.error(err.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Corregir {d.codigo}</DialogTitle>
          <DialogDescription className="text-pretty">
            Lo rechazó {d.firmante ?? 'el gerente'}: “{d.motivoRechazo}”
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 overflow-y-auto sm:grid-cols-2">
          <Campo etiqueta="Sucursal" htmlFor="corregir-sucursal">
            <Input id="corregir-sucursal" value={c.sucursal} onChange={poner('sucursal')} />
          </Campo>
          <Campo etiqueta="Fecha de informe" htmlFor="corregir-fecha" error={errores.fechaInforme}>
            <Input
              id="corregir-fecha"
              type="date"
              value={c.fechaInforme}
              onChange={poner('fechaInforme')}
            />
          </Campo>
          <Campo etiqueta="Ubicación" htmlFor="corregir-ubicacion">
            <Input id="corregir-ubicacion" value={c.ubicacion} onChange={poner('ubicacion')} />
          </Campo>
          <Campo etiqueta="Unidad funcional" htmlFor="corregir-unidad">
            <Input
              id="corregir-unidad"
              value={c.unidadFuncional}
              onChange={poner('unidadFuncional')}
            />
          </Campo>
          <Campo etiqueta="Usuario" htmlFor="corregir-usuario">
            <Input
              id="corregir-usuario"
              value={c.usuarioEquipo}
              onChange={poner('usuarioEquipo')}
            />
          </Campo>
          <Campo
            etiqueta="Relación solicitud"
            htmlFor="corregir-relacion"
            error={errores.relacionSolicitud}
          >
            <Input
              id="corregir-relacion"
              value={c.relacionSolicitud}
              onChange={poner('relacionSolicitud')}
            />
          </Campo>
          <div className="sm:col-span-2">
            <Campo
              etiqueta="Detalle de la revisión"
              htmlFor="corregir-detalle"
              error={errores.detalleRevision}
            >
              <Textarea
                id="corregir-detalle"
                rows={3}
                value={c.detalleRevision}
                onChange={poner('detalleRevision')}
              />
            </Campo>
          </div>
          <div className="sm:col-span-2">
            <Campo
              etiqueta="Concepto técnico"
              htmlFor="corregir-concepto"
              error={errores.conceptoTecnico}
            >
              <Textarea
                id="corregir-concepto"
                rows={2}
                value={c.conceptoTecnico}
                onChange={poner('conceptoTecnico')}
              />
            </Campo>
          </div>
          <div className="sm:col-span-2">
            <Campo
              etiqueta="Gerente que firma"
              htmlFor="corregir-firmante"
              error={errores.firmantePersonaId}
            >
              <BuscarPersona
                id="corregir-firmante"
                elegida={firmante}
                alElegir={setFirmante}
                invalido={!!errores.firmantePersonaId}
              />
            </Campo>
          </div>
          <div className="sm:col-span-2">
            <Campo
              etiqueta="Qué corregiste"
              htmlFor="corregir-comentario"
              error={errores.comentario}
              ayuda="Queda en el historial y lo lee el gerente."
            >
              <Textarea
                id="corregir-comentario"
                rows={2}
                maxLength={1000}
                value={c.comentario}
                aria-invalid={!!errores.comentario || undefined}
                onChange={poner('comentario')}
              />
            </Campo>
          </div>
        </div>
        {errores.general && <p className="text-sm text-destructive">{errores.general}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button disabled={guardando} onClick={() => void guardar()}>
            {guardando ? 'Enviando…' : 'Reenviar a firmar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
