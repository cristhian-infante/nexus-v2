import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Campo, FormularioDePanel } from '@/compartido/panel'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { cn } from '@/lib/utils'
import {
  TAMANOS_ETIQUETA,
  guardarTamano,
  htmlEtiqueta,
  imprimirEtiquetas,
  tamanoGuardado,
  type DatosEtiquetas,
  type EquipoEtiqueta,
} from './etiquetas'

/**
 * Imprimir la etiqueta de uno o varios equipos (los marcados en la lista): el tamaño de la cinta (se recuerda), la
 * vista previa y las copias de cada una
 */
export function ImprimirEtiqueta({
  etiquetas,
  alTerminar,
}: {
  etiquetas: string[]
  alTerminar: () => void
}) {
  const [tamano, setTamano] = useState(tamanoGuardado)
  const [copias, setCopias] = useState(1)
  const [imprimiendo, setImprimiendo] = useState(false)
  const datos = useQuery({
    queryKey: ['equipos', 'etiqueta', etiquetas],
    queryFn: async () => {
      const respuesta = await api.get<DatosEtiquetas>('/api/inventario/equipos/etiquetas', {
        equipos: etiquetas.join(','),
      })
      // El logo registrado viene de la API: lleva su base
      return respuesta.equipos.map((e): EquipoEtiqueta =>
        e.empresa?.logoUrl?.startsWith('/api/')
          ? { ...e, empresa: { ...e.empresa, logoUrl: urlApi(e.empresa.logoUrl) } }
          : e,
      )
    },
  })
  const equipos = datos.data ?? []
  const equipo = equipos[0]

  const imprimir = async () => {
    if (!equipo) {
      return
    }
    setImprimiendo(true)
    try {
      const cuantas = Math.min(20, Math.max(1, Math.trunc(copias) || 1))
      await imprimirEtiquetas(
        equipos.flatMap((e) => Array.from({ length: cuantas }, () => e)),
        tamano,
      )
      alTerminar()
    } catch {
      toast.error('No se pudo abrir la impresión. Inténtalo otra vez.')
    } finally {
      setImprimiendo(false)
    }
  }

  return (
    <FormularioDePanel
      titulo={
        etiquetas.length === 1
          ? `Imprimir etiqueta de ${etiquetas[0]}`
          : `Imprimir ${etiquetas.length} etiquetas`
      }
      descripcion="Una etiqueta por hoja del tamaño elegido, para la etiquetadora."
      alEnviar={imprimir}
      pie={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={alTerminar}>
            Cancelar
          </Button>
          <Button type="submit" className="flex-1" disabled={!equipo || imprimiendo}>
            <Printer aria-hidden />
            Imprimir
          </Button>
        </>
      }
    >
      <Campo etiqueta="Tamaño de la cinta" ayuda="Se recuerda para la próxima vez.">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tamaño de la cinta">
          {TAMANOS_ETIQUETA.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={tamano.id === t.id}
              onClick={() => {
                setTamano(t)
                guardarTamano(t)
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-sm transition-colors',
                tamano.id === t.id
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'hover:bg-muted',
              )}
            >
              {t.nombre}
            </button>
          ))}
        </div>
      </Campo>

      <div className="grid place-items-center overflow-hidden rounded-lg border bg-muted/40 p-4">
        {equipo ? (
          <div
            // zoom (no scale): agranda también su caja, así la vista previa no se sale del panel
            style={{ zoom: 1.4 }}
            className="bg-white shadow-sm ring-1 ring-black/10"
            // La etiqueta se arma con sus textos escapados (htmlEtiqueta)
            dangerouslySetInnerHTML={{ __html: htmlEtiqueta(equipo, tamano) }}
          />
        ) : datos.isError ? (
          <p className="text-sm text-destructive">{ErrorApi.desde(datos.error).message}</p>
        ) : (
          <Skeleton className="h-28 w-56" />
        )}
        {equipos.length > 1 && (
          <p className="mt-3 text-xs text-muted-foreground">
            {equipo?.etiqueta} y {equipos.length - 1} más, una por hoja
          </p>
        )}
      </div>

      <Campo
        etiqueta={equipos.length > 1 ? 'Copias de cada una' : 'Copias'}
        htmlFor="etiqueta-copias"
        ayuda="Hasta 20."
      >
        <Input
          id="etiqueta-copias"
          type="number"
          inputMode="numeric"
          min={1}
          max={20}
          className="w-24 tabular-nums"
          value={copias}
          onChange={(evento) => setCopias(Number(evento.target.value))}
        />
      </Campo>
    </FormularioDePanel>
  )
}
