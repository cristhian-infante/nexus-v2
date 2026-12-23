import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Eye } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ErrorApi, urlApi } from '@/nucleo/api'
import { fecha, fechaHora } from '@/nucleo/formato'
import { Hoja } from './hoja'
import { API_FORMATOS, type DetalleDeFormato, type VersionPublicada } from './modelo'

/** Todas las versiones de un formato, de la que se usa hoy a la de origen */
export function Versiones({ formato }: { formato: DetalleDeFormato }) {
  const [viendo, setViendo] = useState<VersionPublicada | null>(null)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-pretty text-muted-foreground">
        Cada documento se abre siempre con la versión que se usaba cuando se creó.
      </p>
      <ul className="divide-y">
        {formato.versiones.map((v, i) => (
          <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-52">
              <p className="flex items-center gap-2 font-medium">
                Versión {v.version}
                {i === 0 && formato.estado === 'EN_USO' && (
                  <Badge variant="secondary">En uso</Badge>
                )}
              </p>
              <p className="text-sm break-words">{v.nota}</p>
              <p className="text-xs text-muted-foreground">
                {v.aprobacion && `Aprobada el ${fecha(v.aprobacion)}. `}
                {v.desde && `Publicada el ${fechaHora(v.desde)}`}
                {v.publicadoPor && ` por ${v.publicadoPor}`}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setViendo(v)}>
              <Eye aria-hidden />
              Ver
            </Button>
            {formato.excel && (
              <Button size="sm" variant="outline" asChild>
                <a href={urlApi(`${API_FORMATOS}/vacaciones/versiones/${v.id}/excel`)} download>
                  <Download aria-hidden />
                  Descargar
                </a>
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Dialog open={!!viendo} onOpenChange={(a) => !a && setViendo(null)}>
        <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-4xl">
          {viendo && <VerVersion formato={formato} version={viendo} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function VerVersion({
  formato,
  version,
}: {
  formato: DetalleDeFormato
  version: VersionPublicada
}) {
  const { data, error } = useQuery({
    queryKey: ['formato-version', formato.clave, version.id],
    queryFn: () =>
      api.get<{ html: string }>(`${API_FORMATOS}/${formato.clave}/versiones/${version.id}/vista`),
  })
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {formato.nombre}, versión {version.version}
        </DialogTitle>
        <DialogDescription>Con datos de ejemplo.</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg bg-muted p-3">
        {error ? (
          <p role="alert" className="p-6 text-center text-sm">
            {ErrorApi.desde(error).message}
          </p>
        ) : data ? (
          <Hoja html={data.html} titulo={`Versión ${version.version}`} />
        ) : (
          <Skeleton className="h-96" />
        )}
      </div>
    </>
  )
}
