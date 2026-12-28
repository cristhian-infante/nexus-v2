import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CircleCheck, Copy, Download, Mail, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Input } from '@/components/ui/input'
import { useGuardar } from '@/compartido/guardar'
import { Campo, PanelLateral } from '@/compartido/panel'
import { api } from '@/nucleo/api'
import { API_FIRMAS, type DatosFirma, type MiFirma, type PlantillaFirma } from './firma'
import { copiarFirma, descargarFirma, LienzoDeFirma, useFondo } from './lienzo'

/** "Mi firma de correo" en Inicio: con la plantilla de su empresa y sus datos al día. Sin plantilla, no aparece */
export function MiFirmaDeCorreo() {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const [abierta, setAbierta] = useState(false)
  const { data } = useQuery({
    queryKey: ['mi-firma'],
    queryFn: () => api.get<MiFirma>(`${API_FIRMAS}/mia`),
    staleTime: 5 * 60_000,
  })
  const plantilla = data?.disponible ? data.plantilla : null
  const fondo = useFondo(plantilla)
  if (!plantilla || !fondo.data) return null
  const datos = data?.datos ?? null

  return (
    <section className="hoja flex h-full min-w-0 flex-col" aria-labelledby="mi-firma">
      <div className="flex min-h-12 items-center gap-2.5 border-b px-4 py-2">
        <Mail className="size-5.5 shrink-0 text-primary" aria-hidden />
        <h2 id="mi-firma" className="text-base font-bold">
          Mi firma de correo
        </h2>
        <span className="ml-auto flex items-center gap-1 rounded-full bg-chart-3/12 px-2.5 py-1 text-xs font-semibold text-chart-3">
          <CircleCheck className="size-3.5" aria-hidden />
          Lista
        </span>
      </div>
      <div className="flex flex-1 flex-col justify-center gap-3 px-4 py-3">
        <button
          type="button"
          title="Ver tu firma"
          className="mx-auto block w-full max-w-76 overflow-hidden rounded-lg border bg-white"
          onClick={() => setAbierta(true)}
        >
          <LienzoDeFirma
            ref={lienzo}
            fondo={fondo.data}
            campos={plantilla.campos}
            datos={datos}
            ubicaciones={plantilla.ubicaciones}
            limiteTexto={plantilla.limiteTexto}
            titulo="Tu firma de correo"
          />
        </button>
        <div className="flex gap-2">
          <Button
            className="flex-1"
            onClick={() => void copiarFirma(lienzo.current, plantilla.anchoFinal)}
          >
            <Copy aria-hidden />
            Copiar
          </Button>
          <Button
            variant="outline"
            className="flex-1 border-primary text-primary"
            onClick={() => setAbierta(true)}
          >
            Administrar firma
          </Button>
        </div>
      </div>
      <PanelLateral abierto={abierta} alCerrar={() => setAbierta(false)} ancho="lg">
        <SheetHeader className="border-b pr-12">
          <SheetTitle>Mi firma de correo</SheetTitle>
          <SheetDescription>Con la plantilla de {plantilla.empresa}.</SheetDescription>
        </SheetHeader>
        <Administrar plantilla={plantilla} fondo={fondo.data} datos={datos} />
      </PanelLateral>
    </section>
  )
}

/** Verla en grande, copiarla, descargarla y cambiar el nombre con que sale */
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
  const [grande, setGrande] = useState<string | null>(null)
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
      <div className="overflow-y-auto p-4">
        <button
          type="button"
          title="Ver en grande"
          className="block w-full cursor-zoom-in overflow-hidden rounded-lg border bg-white"
          style={{ maxWidth: plantilla.anchoFinal ?? 540 }}
          onClick={() => setGrande(lienzo.current?.toDataURL('image/png') ?? null)}
        >
          <LienzoDeFirma
            ref={lienzo}
            fondo={fondo}
            campos={plantilla.campos}
            datos={datos}
            ubicaciones={plantilla.ubicaciones}
            limiteTexto={plantilla.limiteTexto}
            titulo="Tu firma de correo"
          />
        </button>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void copiarFirma(lienzo.current, plantilla.anchoFinal)}>
            <Copy aria-hidden />
            Copiar imagen
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void descargarFirma(lienzo.current, datos, plantilla.anchoFinal)}
          >
            <Download aria-hidden />
            Descargar
          </Button>
          <Button
            variant="ghost"
            size="sm"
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
            <Button type="submit" size="sm" className="self-start" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar nombre'}
            </Button>
          </form>
        )}
        <p className="mt-3 text-xs text-pretty text-muted-foreground">
          En Outlook: Configuración › Cuentas › Firmas › Nueva firma, y pega la imagen. Si un dato
          está mal, pide a RR.HH. que lo corrija: aquí se actualiza solo.
        </p>
      </div>
      <Dialog open={!!grande} onOpenChange={(abierto) => !abierto && setGrande(null)}>
        <DialogContent className="sm:max-w-5xl">
          <DialogTitle>Tu firma de correo</DialogTitle>
          <DialogDescription>
            En grande. Al copiarla o descargarla sale del tamaño del correo.
          </DialogDescription>
          {grande && (
            <img
              src={grande}
              alt="Tu firma de correo"
              className="w-full rounded-lg border bg-white"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
