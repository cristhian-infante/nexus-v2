import { useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { OpcionFiltro } from './filtro-multiple'

export interface GrupoDeFiltro {
  clave: string
  titulo: string
  opciones: OpcionFiltro[]
  elegidos: string[]
  /** En vez de opciones, un campo propio (una fecha) */
  campo?: React.ReactNode
}

interface Props {
  grupos: GrupoDeFiltro[]
  alCambiar: (clave: string, valores: string[]) => void
}

/** Con más opciones, se ven las más usadas y el resto se busca por su nombre */
const SIN_BUSCADOR = 12
const A_LA_VISTA = 8
const AL_BUSCAR = 20

const sinTildes = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const PILDORA =
  'inline-flex h-10 max-w-full shrink-0 items-center gap-2 rounded-full border bg-card px-3.5 text-sm whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground'

/** Una opción que se prende y se apaga, con su cantidad */
export function Pildora({
  puesta,
  punto,
  cantidad,
  alPulsar,
  children,
}: {
  puesta: boolean
  punto?: string
  cantidad?: number
  alPulsar: () => void
  children: string
}) {
  return (
    <button type="button" aria-pressed={puesta} onClick={alPulsar} className={PILDORA}>
      {punto && <span className={cn('size-2 shrink-0 rounded-full', punto)} aria-hidden />}
      <span className="truncate">{children}</span>
      {cantidad !== undefined && (
        <span className="text-xs tabular-nums opacity-75">{cantidad.toLocaleString('es-PE')}</span>
      )}
    </button>
  )
}

/** En el celular, todos los filtros de una lista en un panel que sube desde abajo */
export function BotonDeFiltros({
  grupos,
  alCambiar,
  alLimpiar,
  resultados: { total, uno, varios },
}: Props & {
  alLimpiar: () => void
  /** Para el botón que cierra: "Ver 57 equipos" */
  resultados: { total: number | undefined; uno: string; varios: string }
}) {
  const [abierto, setAbierto] = useState(false)
  const puestos = grupos.reduce((suma, g) => suma + g.elegidos.length, 0)
  return (
    <Sheet open={abierto} onOpenChange={setAbierto}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={puestos ? `Filtros, ${puestos} puestos` : 'Filtros'}
          className="relative grid size-11.5 shrink-0 place-items-center rounded-full border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-accent md:hidden"
        >
          <SlidersHorizontal className="size-5" aria-hidden />
          {puestos > 0 && (
            <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-primary px-1 text-center text-xs leading-5 font-semibold text-primary-foreground tabular-nums">
              {puestos}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="max-h-[88dvh] gap-0 rounded-t-3xl p-0 outline-none"
        // Que no se abra el teclado: el primer campo es un buscador
        onOpenAutoFocus={(evento) => {
          evento.preventDefault()
          ;(evento.currentTarget as HTMLElement).focus()
        }}
      >
        <div className="flex min-h-14 items-center justify-between gap-3 border-b pr-2 pl-4">
          <SheetTitle className="text-lg font-semibold">Filtros</SheetTitle>
          <SheetDescription className="sr-only">
            La lista cambia al elegir cada filtro
          </SheetDescription>
          {puestos > 0 && (
            <Button variant="ghost" className="h-11 text-primary" onClick={alLimpiar}>
              Quitar todos
            </Button>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
          {grupos.map((g) => (
            <Grupo key={g.clave} grupo={g} alCambiar={(valores) => alCambiar(g.clave, valores)} />
          ))}
        </div>
        <div className="border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <Button className="h-12 w-full rounded-full text-base" onClick={() => setAbierto(false)}>
            {total === undefined
              ? `Ver ${varios}`
              : total === 0
                ? 'Nada coincide'
                : `Ver ${total.toLocaleString('es-PE')} ${total === 1 ? uno : varios}`}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function Grupo({
  grupo: { titulo, opciones, elegidos, campo },
  alCambiar,
}: {
  grupo: GrupoDeFiltro
  alCambiar: (valores: string[]) => void
}) {
  const [texto, setTexto] = useState('')
  // Sin las que no tienen filas, salvo las elegidas (para poder quitarlas); las más usadas, primero
  const conFilas = opciones
    .filter((o) => o.cantidad !== 0 || elegidos.includes(o.valor))
    .sort((a, b) => (b.cantidad ?? 0) - (a.cantidad ?? 0))
  const conBuscador = conFilas.length > SIN_BUSCADOR
  const buscado = sinTildes(texto.trim())
  const visibles = buscado
    ? conFilas.filter((o) => sinTildes(o.etiqueta).includes(buscado)).slice(0, AL_BUSCAR)
    : conFilas.filter((o, i) => !conBuscador || i < A_LA_VISTA || elegidos.includes(o.valor))
  if (campo) {
    return (
      <section aria-label={titulo} className="flex flex-col gap-2.5">
        <h3 className="font-semibold">{titulo}</h3>
        {campo}
      </section>
    )
  }
  if (!conFilas.length) {
    return null
  }
  return (
    <section aria-label={titulo} className="flex flex-col gap-2.5">
      <h3 className="font-semibold">{titulo}</h3>
      {conBuscador && (
        <InputGroup className="h-11 rounded-full">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            className="text-base"
            aria-label={`Buscar en ${titulo}`}
            placeholder={`Buscar entre ${conFilas.length}`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </InputGroup>
      )}
      <div className="flex flex-wrap gap-2">
        {visibles.map((o) => (
          <Pildora
            key={o.valor}
            puesta={elegidos.includes(o.valor)}
            cantidad={o.cantidad}
            alPulsar={() =>
              alCambiar(
                elegidos.includes(o.valor)
                  ? elegidos.filter((v) => v !== o.valor)
                  : [...elegidos, o.valor],
              )
            }
          >
            {o.etiqueta}
          </Pildora>
        ))}
        {!visibles.length && (
          <p className="text-sm text-muted-foreground">Ninguna opción coincide.</p>
        )}
      </div>
    </section>
  )
}

/** Los filtros puestos, cada uno con su ✕ */
export function FiltrosPuestos({ grupos, alCambiar }: Props) {
  const puestos = grupos.flatMap((g) => g.elegidos.map((valor) => ({ g, valor })))
  if (!puestos.length) {
    return null
  }
  return (
    <ul aria-label="Filtros puestos" className="flex w-full flex-wrap gap-2 md:hidden">
      {puestos.map(({ g, valor }) => {
        const nombre = g.opciones.find((o) => o.valor === valor)?.etiqueta ?? g.titulo
        return (
          <li key={`${g.clave}-${valor}`} className="max-w-full">
            <button
              type="button"
              aria-label={`Quitar ${nombre}`}
              onClick={() =>
                alCambiar(
                  g.clave,
                  g.elegidos.filter((v) => v !== valor),
                )
              }
              className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-accent pr-2.5 pl-3.5 text-sm font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="truncate">{nombre}</span>
              <X className="size-4 shrink-0" aria-hidden />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
