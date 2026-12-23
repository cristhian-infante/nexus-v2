import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { FileSignature, FileText, Headset } from 'lucide-react'
import { IconoDeEquipo } from '@/compartido/icono-equipo'
import { type DocumentoAbierto, VisorDocumento } from '@/compartido/visor-documento'
import { useVistaRapida, type PropsVista } from '@/compartido/vista-rapida'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { API_ACTAS } from '@/modulos/inventario/actas/modelo'
import { NuevoTicket } from '@/modulos/soporte/tickets/nuevo-ticket'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha } from '@/nucleo/formato'
import { useSesion } from '@/nucleo/sesion'
import { nombreDeEquipo, type TicketResumido } from './inicio-modelo'

/** GET /api/panel/equipos/{etiqueta}: lo que puede ver de su equipo quien no es de TI */
interface EquipoPropio {
  id: number
  etiqueta: string
  tipo: string | null
  fabricante: string | null
  modelo: string | null
  numeroSerie: string | null
  color: string | null
  nombrePc: string | null
  sistemaOperativo: string | null
  cpu: string | null
  ramGb: number | null
  imagen: string | null
  /** null: ya no lo tiene a su cargo */
  aCargo: {
    desde: string
    categoria: string
    disco: string | null
    imei2: string | null
    lineaNumero: string | null
    lineaOperador: string | null
    lineaPlan: string | null
    accesorios: string | null
    acta: { id: number; pendiente: boolean } | null
    ultimoMantenimiento: string | null
    proximoMantenimiento: string | null
    tickets: TicketResumido[]
  } | null
}

type Dato = [titulo: string, valor: string | null | undefined | false]

/**
 * Mi equipo (?ver=mi-equipo:ETIQUETA): lo que tiene a su cargo, en palabras de la persona y sin poder cambiarlo. El
 * nombre es el modelo; el código de inventario, la serie y el IMEI van al final, porque solo le sirven a TI.
 */
export function VistaMiEquipo({ id: etiqueta }: PropsVista) {
  const { puede } = useSesion()
  const { abrir } = useVistaRapida()
  const [reportando, setReportando] = useState(false)
  const [documento, setDocumento] = useState<DocumentoAbierto | null>(null)
  const consulta = useQuery({
    queryKey: ['mi-equipo', etiqueta],
    queryFn: () => api.get<EquipoPropio>(`/api/panel/equipos/${encodeURIComponent(etiqueta)}`),
  })
  const e = consulta.data
  const mio = e?.aCargo

  if (!e || !mio) {
    return (
      <>
        <SheetHeader className="border-b pr-12">
          <SheetTitle>Tu equipo</SheetTitle>
          <SheetDescription className="sr-only">Los datos de tu equipo</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 p-4">
          {consulta.isPending ? (
            Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)
          ) : (
            <p role="alert" className="text-sm text-muted-foreground">
              {consulta.isError
                ? ErrorApi.desde(consulta.error).message
                : 'Este equipo ya no está a tu cargo.'}
            </p>
          )}
        </div>
      </>
    )
  }

  const movil = mio.categoria === 'MOVIL'
  const computo = mio.categoria === 'COMPUTO'
  const datos: Dato[] = [
    ['Número', mio.lineaNumero],
    ['Operador', mio.lineaOperador],
    ['Plan', mio.lineaPlan],
    ['Procesador', e.cpu],
    ['Memoria', !!e.ramGb && `${e.ramGb} GB`],
    ['Disco', mio.disco],
    ['Sistema', e.sistemaOperativo],
    ['Color', e.color],
  ]
  const paraTi: Dato[] = [
    ['Código de inventario', e.etiqueta],
    [movil ? 'IMEI' : 'Serie', e.numeroSerie],
    ['IMEI 2', movil && mio.imei2],
    ['Nombre en la red', computo && e.nombrePc],
  ]
  const acta = mio.acta
  const nombre = nombreDeEquipo(e)

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <div className="flex items-center gap-4">
          <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-accent text-primary">
            {e.imagen ? (
              <img
                src={urlApi(e.imagen)}
                alt=""
                className="size-full bg-white object-contain p-1"
              />
            ) : (
              <IconoDeEquipo tipo={e.tipo} alAbrir className="size-9" />
            )}
          </span>
          <div className="min-w-0">
            <SheetTitle className="text-lg leading-tight font-semibold text-balance">
              {nombre}
            </SheetTitle>
            <SheetDescription>
              {[e.tipo !== nombre && e.tipo, `a tu cargo desde el ${fecha(mio.desde)}`]
                .filter(Boolean)
                .join(', ')
                .replace(/^a/, 'A')}
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
        <Datos titulo="Datos del equipo" datos={datos} />

        {(acta || mio.accesorios) && (
          <Seccion titulo="Lo que recibiste">
            {mio.accesorios && (
              <p className="mb-2.5 text-sm text-pretty whitespace-pre-line">
                <span className="text-muted-foreground">Con el equipo: </span>
                {mio.accesorios}
              </p>
            )}
            {acta?.pendiente ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/8 p-3">
                <p className="text-sm font-medium">Falta tu firma en el acta de entrega</p>
                <Button asChild size="sm">
                  <Link to="/inventario/actas" search={{ a: acta.id }}>
                    <FileSignature aria-hidden />
                    Firmar acta
                  </Link>
                </Button>
              </div>
            ) : (
              acta &&
              puede('inventario.actas.descargar-pdf') && (
                <Button
                  variant="outline"
                  className="h-11"
                  onClick={() =>
                    setDocumento({
                      ruta: `${API_ACTAS}/${acta.id}/pdf`,
                      titulo: `Acta de entrega, ${nombre}`,
                    })
                  }
                >
                  <FileText aria-hidden />
                  Ver acta de entrega
                </Button>
              )
            )}
          </Seccion>
        )}

        <Datos
          titulo="Mantenimiento"
          datos={[
            ['Último', mio.ultimoMantenimiento && fecha(mio.ultimoMantenimiento)],
            ['Próximo', mio.proximoMantenimiento && fecha(mio.proximoMantenimiento)],
          ]}
        />

        {mio.tickets.length > 0 && (
          <Seccion titulo="Tus tickets de este equipo">
            <ul className="divide-y rounded-xl border">
              {mio.tickets.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => abrir('ticket', String(t.id))}
                    className="flex min-h-13 w-full items-center gap-3 rounded-xl px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.titulo}</span>
                      <span className="block text-xs text-muted-foreground">
                        {fecha(t.actualizadoAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {t.estadoEtiqueta}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Seccion>
        )}

        <Datos titulo="Si TI te lo pide" datos={paraTi} suave />
      </div>

      {puede('soporte.tickets.crear') && (
        <SheetFooter className="border-t">
          <Button className="h-11" onClick={() => setReportando(true)}>
            <Headset aria-hidden />
            Reportar un problema
          </Button>
        </SheetFooter>
      )}

      <NuevoTicket
        abierto={reportando}
        equipo={e.id}
        alCerrar={() => {
          setReportando(false)
          void consulta.refetch()
        }}
        alVer={(id) => abrir('ticket', String(id))}
      />
      <VisorDocumento documento={documento} alCerrar={() => setDocumento(null)} />
    </>
  )
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section aria-label={titulo}>
      <h3 className="mb-2.5 font-semibold">{titulo}</h3>
      {children}
    </section>
  )
}

/** Solo los que tienen valor; si no hay ninguno, la sección no sale */
function Datos({ titulo, datos, suave }: { titulo: string; datos: Dato[]; suave?: boolean }) {
  const conValor = datos.filter(([, valor]) => valor)
  if (!conValor.length) {
    return null
  }
  return (
    <Seccion titulo={titulo}>
      <dl
        className={
          suave
            ? 'grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-muted/60 p-3 text-sm'
            : 'grid grid-cols-2 gap-x-4 gap-y-3 text-sm'
        }
      >
        {conValor.map(([nombre, valor]) => (
          <div key={nombre} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{nombre}</dt>
            <dd className="font-medium break-words">{valor}</dd>
          </div>
        ))}
      </dl>
    </Seccion>
  )
}
