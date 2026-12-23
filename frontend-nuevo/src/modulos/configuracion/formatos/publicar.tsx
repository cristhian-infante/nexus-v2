import { useState } from 'react'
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
import { Campo } from '@/compartido/panel'
import { hoy, siguienteVersion } from './modelo'

export interface DatosDePublicacion {
  version: string
  aprobacion: string
  nota: string
  codigo: string
}

/** La versión, su fecha y qué cambió: lo que se pide justo al publicar, sea un texto o el Excel de RR.HH. */
export function PublicarVersion({
  nombre,
  versionActual,
  propuesta,
  pideCodigo = false,
  aviso,
  guardando,
  errores,
  alPublicar,
  alCerrar,
}: {
  nombre: string
  versionActual: string
  /** Lo que ya dice el Excel subido */
  propuesta?: Partial<DatosDePublicacion>
  pideCodigo?: boolean
  /** Lo que pasa con los demás formatos al publicar este */
  aviso?: string
  guardando: boolean
  errores: Record<string, string>
  alPublicar: (datos: DatosDePublicacion) => void
  alCerrar: () => void
}) {
  const [datos, setDatos] = useState<DatosDePublicacion>({
    version: propuesta?.version ?? (versionActual ? siguienteVersion(versionActual) : '01'),
    aprobacion: propuesta?.aprobacion ?? hoy(),
    nota: '',
    codigo: propuesta?.codigo ?? '',
  })
  const poner = (cambio: Partial<DatosDePublicacion>) => setDatos((d) => ({ ...d, ...cambio }))
  const completo = Object.entries(datos).every(
    ([campo, valor]) => valor.trim() || (campo === 'codigo' && !pideCodigo),
  )
  // Los que no tienen campo aquí (un texto o el archivo que rechazó el servidor)
  const otro = Object.entries(errores).find(
    ([campo]) =>
      !['version', 'aprobacion', 'nota', 'general'].includes(campo) &&
      !(pideCodigo && campo === 'codigo'),
  )?.[1]

  return (
    <Dialog open onOpenChange={(a) => !a && !guardando && alCerrar()}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (completo) alPublicar(datos)
          }}
        >
          <DialogHeader>
            <DialogTitle>Publicar {nombre}</DialogTitle>
            <DialogDescription className="text-pretty">
              {aviso && `${aviso} `}
              Vale para los documentos que se creen desde ahora: los que ya existen no cambian.
            </DialogDescription>
          </DialogHeader>
          {pideCodigo && (
            <Campo etiqueta="Código" htmlFor="publicar-codigo" error={errores.codigo}>
              <Input
                id="publicar-codigo"
                value={datos.codigo}
                maxLength={40}
                onChange={(e) => poner({ codigo: e.target.value })}
              />
            </Campo>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Versión" htmlFor="publicar-version" error={errores.version}>
              <Input
                id="publicar-version"
                value={datos.version}
                maxLength={20}
                onChange={(e) => poner({ version: e.target.value })}
              />
            </Campo>
            <Campo
              etiqueta="Fecha de aprobación"
              htmlFor="publicar-aprobacion"
              error={errores.aprobacion}
            >
              <Input
                id="publicar-aprobacion"
                type="date"
                value={datos.aprobacion}
                onChange={(e) => poner({ aprobacion: e.target.value })}
              />
            </Campo>
          </div>
          <Campo etiqueta="Qué cambió" htmlFor="publicar-nota" error={errores.nota}>
            <Input
              id="publicar-nota"
              value={datos.nota}
              maxLength={300}
              placeholder={
                versionActual ? 'El plazo de devolución pasa a 48 horas' : 'Primera versión'
              }
              onChange={(e) => poner({ nota: e.target.value })}
            />
          </Campo>
          {otro && (
            <p role="alert" className="text-sm text-destructive">
              {otro}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={guardando} onClick={alCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando || !completo}>
              {guardando ? 'Publicando…' : `Publicar versión ${datos.version}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
