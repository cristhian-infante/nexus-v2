import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Bell,
  ChevronDown,
  FileSignature,
  House,
  Laptop,
  Moon,
  ReceiptText,
  Search,
  Settings,
  Sun,
  Ticket,
  type LucideIcon,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { guardarApariencia } from '@/nucleo/apariencia'
import { useAvisos } from '@/nucleo/avisos'
import { nombreApp } from '@/nucleo/marca'
import { useSesion } from '@/nucleo/sesion'
import { PanelDeAvisos } from '@/paginas/lo-que-paso'
import { usePendientes } from '@/paginas/pendientes'
import { Cara } from './cara'
import type { GrupoMenu } from './menu'
import { menuVisible } from './navegacion'

export type HojaAbierta = 'todo' | 'perfil' | null

const ICONO_AREA: Record<string, LucideIcon> = {
  Soporte: Ticket,
  Inventario: Laptop,
  Control: FileSignature,
  Gestión: ReceiptText,
}

const FOCO = 'outline-none focus-visible:ring-2 focus-visible:ring-white'
const BOTON = `grid size-10 shrink-0 place-items-center rounded-xl text-white transition-colors hover:bg-white/15 ${FOCO}`
const AREA = `inline-flex h-10 items-center gap-1 rounded-xl px-2 text-sm lg:px-4 lg:text-[0.95rem] font-medium whitespace-nowrap text-white/90 transition-colors hover:bg-white/15 hover:text-white aria-expanded:bg-white/15 ${FOCO}`
const AREA_ACTIVA =
  'bg-white text-[#0b3fb5] hover:bg-white hover:text-[#0b3fb5] aria-expanded:bg-white'

interface Props {
  /** La ruta del módulo donde se está */
  activa: string | undefined
  hoja: HojaAbierta
  alAbrir: (hoja: HojaAbierta) => void
}

/** La barra de vidrio de arriba: el logo, las áreas con sus módulos, buscar, el tema, los avisos y Mi perfil. */
export function Barra({ activa, hoja, alAbrir }: Props) {
  const { usuario, puede } = useSesion()
  const { sinLeer } = useAvisos()
  const [avisos, setAvisos] = useState(false)
  const [oscuro, setOscuro] = useState(() => document.documentElement.classList.contains('dark'))
  const areas = menuVisible(puede).filter((g) => g.titulo)
  const cerrar = () => alAbrir(null)

  return (
    <header className="pointer-events-none sticky top-0 z-40 px-3 pt-2.5 md:px-6 md:pt-3.5 print:hidden">
      <div
        data-barra
        className="vidrio-azul pointer-events-auto grid h-14 grid-cols-[1fr_auto] items-center rounded-2xl pr-2 pl-3.5 md:h-15 md:grid-cols-[auto_1fr_auto] lg:grid-cols-[1fr_auto_1fr] md:rounded-[1.25rem] md:pl-4.5"
      >
        <Link to="/" onClick={cerrar} className={cn('justify-self-start rounded-md', FOCO)}>
          <img
            src="/images/marca/logo-horizontal.png"
            alt={nombreApp()}
            className="h-7.5 w-auto brightness-0 invert md:h-8.5"
          />
        </Link>
        <nav aria-label="Navegación principal" className="hidden justify-center md:flex lg:gap-1">
          <Link
            to="/"
            onClick={cerrar}
            aria-current={activa === '/' ? 'page' : undefined}
            className={cn(AREA, activa === '/' && AREA_ACTIVA)}
          >
            Inicio
          </Link>
          {areas.map((area) => (
            <MenuDeArea key={area.titulo} area={area} activa={activa}>
              <button
                type="button"
                onClick={cerrar}
                className={cn(AREA, contiene(area, activa) && AREA_ACTIVA)}
              >
                {area.titulo}
                <ChevronDown className="hidden size-4 opacity-70 lg:block" aria-hidden />
              </button>
            </MenuDeArea>
          ))}
        </nav>
        <div className="flex items-center gap-0.5 justify-self-end">
          <button
            type="button"
            aria-label="Buscar en todo el sistema (Ctrl+K)"
            title="Buscar (Ctrl+K)"
            aria-expanded={hoja === 'todo'}
            onClick={() => alAbrir(hoja === 'todo' ? null : 'todo')}
            className={BOTON}
          >
            <Search className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={oscuro ? 'Usar el tema claro' : 'Usar el tema oscuro'}
            title={oscuro ? 'Tema claro' : 'Tema oscuro'}
            onClick={() => {
              guardarApariencia(oscuro ? 'light' : 'dark')
              setOscuro(!oscuro)
            }}
            className={cn(BOTON, 'max-sm:hidden')}
          >
            {oscuro ? (
              <Sun className="size-5" aria-hidden />
            ) : (
              <Moon className="size-5" aria-hidden />
            )}
          </button>
          <button
            type="button"
            aria-label={sinLeer ? `Avisos: ${sinLeer} sin leer` : 'Avisos'}
            title="Avisos"
            onClick={() => {
              cerrar()
              setAvisos(true)
            }}
            className={cn(BOTON, 'relative')}
          >
            <Bell className="size-5" aria-hidden />
            {sinLeer > 0 && (
              <span className="absolute top-1 right-0.5 min-w-4.5 rounded-full bg-[#e5394a] px-1 text-center text-[11px] leading-4.5 font-semibold text-white tabular-nums">
                {sinLeer > 99 ? '99+' : sinLeer}
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label="Mi perfil"
            title="Mi perfil"
            aria-expanded={hoja === 'perfil'}
            onClick={() => alAbrir(hoja === 'perfil' ? null : 'perfil')}
            className={cn('ml-1.5 rounded-xl', FOCO)}
          >
            <Cara
              usuario={usuario}
              className="size-10 rounded-xl bg-white from-white to-white text-[#0b3fb5]"
            />
          </button>
        </div>
      </div>
      <PanelDeAvisos abierto={avisos} alCerrar={() => setAvisos(false)} />
    </header>
  )
}

/** En el celular las áreas van abajo, al alcance del pulgar */
export function BarraMovil({ activa, alAbrir }: Omit<Props, 'hoja'>) {
  const { puede } = useSesion()
  const areas = menuVisible(puede).filter((g) => g.titulo)
  const boton =
    'flex h-13 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent'
  const elegido = 'bg-primary text-primary-foreground aria-expanded:bg-primary'
  return (
    <nav
      data-barra
      aria-label="Navegación del celular"
      className="vidrio pointer-events-auto fixed inset-x-2.5 bottom-[calc(0.625rem+env(safe-area-inset-bottom))] z-40 flex gap-0.5 rounded-2xl p-1.5 md:hidden print:hidden"
    >
      <Link
        to="/"
        onClick={() => alAbrir(null)}
        aria-current={activa === '/' ? 'page' : undefined}
        className={cn(boton, activa === '/' && elegido)}
      >
        <House className="size-5" aria-hidden />
        Inicio
      </Link>
      {areas.map((area) => {
        const Icono = ICONO_AREA[area.titulo!] ?? Settings
        return (
          <MenuDeArea key={area.titulo} area={area} activa={activa} arriba>
            <button
              type="button"
              onClick={() => alAbrir(null)}
              className={cn(boton, contiene(area, activa) && elegido)}
            >
              <Icono className="size-5" aria-hidden />
              {area.titulo}
            </button>
          </MenuDeArea>
        )
      })}
    </nav>
  )
}

const contiene = (area: GrupoMenu, ruta: string | undefined) =>
  area.items.some((item) => item.ruta === ruta)

/** Los módulos de un área; cada uno dice lo más urgente que hay por hacer en él */
function MenuDeArea({
  area,
  activa,
  arriba = false,
  children,
}: {
  area: GrupoMenu
  activa: string | undefined
  arriba?: boolean
  children: React.ReactElement
}) {
  const { tareas } = usePendientes()
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        side={arriba ? 'top' : 'bottom'}
        sideOffset={12}
        collisionPadding={10}
        className="w-66 rounded-2xl p-2 shadow-2xl"
      >
        {area.items.map((item) => {
          const Icono = item.icono
          const pendiente = tareas.find((t) => t.destino.to === item.ruta)
          return (
            <DropdownMenuItem key={item.ruta} asChild className="rounded-xl p-0">
              <Link
                to={item.ruta}
                aria-current={item.ruta === activa ? 'page' : undefined}
                className="flex min-h-11 w-full items-center gap-3 px-3 py-1.5 aria-[current=page]:bg-accent"
              >
                {Icono && <Icono className="size-5 shrink-0 text-primary" aria-hidden />}
                <span className="min-w-0">
                  <span className="block leading-tight font-medium">{item.titulo}</span>{' '}
                  {pendiente && (
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {pendiente.titulo}: {pendiente.cantidad}
                    </span>
                  )}
                </span>
              </Link>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
