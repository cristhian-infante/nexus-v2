import { useRef, useState } from 'react'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { Copy, Download, Mail, Pencil, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useGuardar } from '@/compartido/guardar'
import { Campo, PanelLateral } from '@/compartido/panel'
import { api, ErrorApi } from '@/nucleo/api'
import { API_FIRMAS, type DatosFirma, type MiFirma, type PlantillaFirma } from './firma'
import { copiarFirma, descargarFirma, LienzoDeFirma, useFondo } from './lienzo'

const consultaMiFirma = queryOptions({
  queryKey: ['mi-firma'],
  queryFn: () => api.get<MiFirma>(`${API_FIRMAS}/mia`),
  staleTime: 5 * 60_000,
})

/** La misma firma, abierta desde el aviso de Inicio */
function PanelDeFirma({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  return (
    <PanelLateral ajustado abierto={abierto} alCerrar={alCerrar} ancho="lg">
      <SheetHeader className="pr-14 pb-0">
        <SheetTitle className="text-base font-semibold">Mi firma de correo</SheetTitle>
        <SheetDescription className="sr-only">La que va al pie de tus correos</SheetDescription>
      </SheetHeader>
      <div className="min-h-0 overflow-y-auto px-3.5 pb-3.5">
        <ContenidoDeFirma />
      </div>
    </PanelLateral>
  )
}

/** "Mi firma de correo": con la plantilla de su empresa y sus datos al día */
export function ContenidoDeFirma() {
  const { data, error } = useQuery(consultaMiFirma)
  const plantilla = data?.disponible ? data.plantilla : null
  const fondo = useFondo(plantilla)
  const falla = error ?? fondo.error
  if (falla)
    return (
      <p role="alert" className="px-2.5 pb-2 text-sm text-muted-foreground">
        {ErrorApi.desde(falla).message}
      </p>
    )
  if (data && !plantilla)
    return (
      <p className="px-2.5 pb-2 text-sm text-muted-foreground">
        {data.motivo ?? 'Tu empresa aún no tiene una firma de correo.'}
      </p>
    )
  if (!plantilla || !fondo.data) return <Skeleton className="h-64 rounded-2xl" />
  return <Administrar plantilla={plantilla} fondo={fondo.data} datos={data?.datos ?? null} />
}

/** En Inicio, solo cuando su firma es nueva o cambió (la plantilla o sus datos): al verla u ocultarlo, no vuelve */
export function AvisoDeFirma({ usuario }: { usuario: number }) {
  const { data } = useQuery(consultaMiFirma)
  const [abierta, setAbierta] = useState(false)
  const [, repintar] = useState(0)
  const clave = `firma-vista:${usuario}`
  const actual =
    data?.disponible && data.plantilla ? versionDeFirma(data.plantilla, data.datos) : null
  const vista = leer(clave)
  const marcar = () => {
    if (actual) recordar(clave, actual)
    repintar((n) => n + 1)
  }
  return (
    <>
      {actual && actual !== vista && (
        <div className="hoja flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-1.5 text-sm">
          <Mail className="size-5 shrink-0 text-primary" aria-hidden />
          <p className="min-w-0 flex-1 basis-48">
            <b className="font-semibold">
              {vista ? 'Tu firma de correo cambió.' : 'Tu firma de correo está lista.'}
            </b>{' '}
            <span className="text-muted-foreground">
              Cópiala en Outlook. Siempre la tienes en Configuración, en el menú de tu foto.
            </span>
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setAbierta(true)
              marcar()
            }}
          >
            Ver mi firma
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Ocultar este aviso" onClick={marcar}>
            <X aria-hidden />
          </Button>
        </div>
      )}
      <PanelDeFirma abierto={abierta} alCerrar={() => setAbierta(false)} />
    </>
  )
}

const versionDeFirma = (plantilla: PlantillaFirma, datos: DatosFirma | null) =>
  [plantilla.empresaId, plantilla.actualizadoEn, datos?.cargo, datos?.celular, datos?.sedeId].join(
    '|',
  )

// Sin almacenamiento (ventana privada) el aviso vuelve a salir
function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}

function recordar(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor)
  } catch {
    // Igual se usa
  }
}

/** Verla como quedará en un correo, copiarla, descargarla y cambiar el nombre con que sale */
function Administrar({
  plantilla,
  fondo,
  datos,
}: {
  plantilla: PlantillaFirma
  fondo: HTMLImageElement
  datos: DatosFirma | null
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const [nombre, setNombre] = useState<string | null>(null)
  const { guardando, errores, guardar } = useGuardar('mi-firma')
  const guardarNombre = async () => {
    const listo = await guardar(
      () => api.put(`${API_FIRMAS}/mia/nombre`, { nombre }),
      'Listo: tu firma ya sale con ese nombre.',
    )
    if (listo) setNombre(null)
  }

  return (
    <>
      <figure className="rounded-2xl bg-foreground/5 p-3">
        <figcaption className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden className="mr-1 flex gap-1.5">
            <i className="size-2 rounded-full bg-foreground/15" />
            <i className="size-2 rounded-full bg-foreground/15" />
            <i className="size-2 rounded-full bg-foreground/15" />
          </span>
          Así se verá al final de tus correos
        </figcaption>
        <div aria-hidden className="mt-3 mb-3.5 space-y-2">
          <div className="h-1.5 w-2/5 rounded-full bg-foreground/10" />
          <div className="h-1.5 w-3/4 rounded-full bg-foreground/10" />
        </div>
        <div className="overflow-hidden rounded-xl bg-white">
          <LienzoDeFirma
            ref={lienzo}
            fondo={fondo}
            campos={plantilla.campos}
            datos={datos}
            ubicaciones={plantilla.ubicaciones}
            limiteTexto={plantilla.limiteTexto}
            titulo="Tu firma de correo"
          />
        </div>
      </figure>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          className="rounded-full px-4"
          onClick={() => void copiarFirma(lienzo.current, plantilla.anchoFinal)}
        >
          <Copy aria-hidden />
          Copiar firma
        </Button>
        <Button
          variant="secondary"
          className="rounded-full px-4"
          onClick={() => void descargarFirma(lienzo.current, datos, plantilla.anchoFinal)}
        >
          <Download aria-hidden />
          Descargar
        </Button>
        <Button
          variant="secondary"
          className="rounded-full px-4"
          aria-expanded={nombre !== null}
          onClick={() => setNombre(nombre === null ? (datos?.nombreFirma ?? '') : null)}
        >
          <Pencil aria-hidden />
          Cambiar nombre
        </Button>
      </div>
      {nombre !== null && (
        <form
          noValidate
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void guardarNombre()
          }}
        >
          <Campo
            etiqueta="Nombre en tu firma"
            htmlFor="mi-firma-nombre"
            error={errores.nombre}
            ayuda="Por ejemplo, un nombre y un apellido. Vacío usa tu nombre completo."
          >
            <Input
              id="mi-firma-nombre"
              maxLength={100}
              placeholder={`${datos?.nombres ?? ''} ${datos?.apellidos ?? ''}`.trim()}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </Campo>
          <Button type="submit" className="self-start rounded-full px-4" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar nombre'}
          </Button>
        </form>
      )}
      <p className="mt-3 text-xs text-pretty text-muted-foreground">
        En Outlook: Configuración › Cuentas › Firmas › Nueva firma, y pégala. Si un dato está mal,
        pide a RR.HH. que lo corrija: aquí se actualiza solo.
      </p>
    </>
  )
}
