import { useState } from 'react'
import { AtSign, Database, KeyRound, Laptop, Sparkles, type LucideIcon } from 'lucide-react'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { Encabezado } from '@/diseno/encabezado'
import { api } from '@/nucleo/api'
import { useAlMomento, useResponsables } from './datos'
import { API_RESPONSABLES, type ResponsableDeBloque, type Responsable } from './modelo'
import { Contenido } from './piezas'

const BLOQUES: Record<string, { icono: LucideIcon; incluye: string }> = {
  correo: { icono: AtSign, incluye: 'Cuenta de correo y licencias de Microsoft' },
  siga: { icono: Database, incluye: 'Accesos a los módulos de SIGA' },
  sap: { icono: KeyRound, incluye: 'Usuario y accesos de SAP' },
  ia: { icono: Sparkles, incluye: 'Cuentas de herramientas de IA' },
  equipo: { icono: Laptop, incluye: 'Laptops, celulares y otros equipos' },
}

/** Quién atiende las solicitudes ya aprobadas, según lo que piden: un responsable y su suplente */
export function QuienAtiendeSolicitudes() {
  const { data, error } = useResponsables()
  return (
    <>
      <Encabezado titulo="Atención de solicitudes" />
      <section
        aria-label="Quién atiende cada tipo de pedido"
        className="min-h-0 overflow-y-auto rounded-xl border bg-card"
      >
        <Contenido error={error} cargando={!data}>
          <p className="px-4 py-3 text-sm text-pretty text-muted-foreground">
            Cuando una solicitud se aprueba, se les avisa al responsable y al suplente de lo que
            pide. Si pide varias cosas, a los de cada una. Si no eliges a nadie, se avisa a todo TI.
          </p>
          {data?.responsables.map((r) => (
            <Bloque key={r.bloque} bloque={r} tecnicos={data.tecnicos} />
          ))}
        </Contenido>
      </section>
    </>
  )
}

function Bloque({ bloque: b, tecnicos }: { bloque: ResponsableDeBloque; tecnicos: Responsable[] }) {
  const alMomento = useAlMomento()
  const [guardando, setGuardando] = useState(false)
  const { icono: Icono, incluye } = BLOQUES[b.bloque] ?? { icono: KeyRound, incluye: '' }

  const guardar = async (responsableId: number | null, suplenteId: number | null) => {
    setGuardando(true)
    await alMomento(
      () => api.put(API_RESPONSABLES, [{ bloque: b.bloque, responsableId, suplenteId }]),
      responsableId ? 'Guardado' : 'Guardado: se avisa a todo TI',
    )
    setGuardando(false)
  }
  // El elegido que ya no atiende solicitudes se sigue viendo, para poder cambiarlo
  const opciones = (
    nadie: string,
    id: number | null,
    nombre: string | null,
    sin?: number | null,
  ) => [
    { valor: '', titulo: nadie },
    ...(id && !tecnicos.some((t) => t.id === id)
      ? [{ valor: String(id), titulo: `${nombre ?? 'Usuario'} (ya no atiende)` }]
      : []),
    ...tecnicos.filter((t) => t.id !== sin).map((t) => ({ valor: String(t.id), titulo: t.nombre })),
  ]

  return (
    <section
      aria-label={b.titulo}
      className="grid items-center gap-x-5 gap-y-3 border-t p-4 md:grid-cols-[minmax(0,1fr)_15rem_15rem]"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary">
          <Icono className="size-4.5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{b.titulo}</h2>
          <p className="text-sm text-pretty text-muted-foreground">{incluye}</p>
        </div>
      </div>
      <Campo etiqueta="Responsable" htmlFor={`${b.bloque}-responsable`}>
        <Seleccion
          id={`${b.bloque}-responsable`}
          valor={String(b.responsableId ?? '')}
          disabled={guardando}
          opciones={opciones('Todo TI', b.responsableId, b.responsable)}
          alCambiar={(v) => {
            const id = Number(v) || null
            // Sin responsable no hay suplente, y el suplente no puede ser la misma persona
            void guardar(id, id && id !== b.suplenteId ? b.suplenteId : null)
          }}
        />
      </Campo>
      <Campo etiqueta="Suplente" htmlFor={`${b.bloque}-suplente`}>
        <Seleccion
          id={`${b.bloque}-suplente`}
          valor={String(b.suplenteId ?? '')}
          disabled={guardando || !b.responsableId}
          opciones={opciones('Sin suplente', b.suplenteId, b.suplente, b.responsableId)}
          alCambiar={(v) => void guardar(b.responsableId, Number(v) || null)}
        />
      </Campo>
    </section>
  )
}
