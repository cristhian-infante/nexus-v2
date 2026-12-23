import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  Bell,
  ChevronDown,
  ChevronRight,
  FileSignature,
  House,
  Laptop,
  LogOut,
  Moon,
  ReceiptText,
  Search,
  Settings,
  Ticket,
  type LucideIcon,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { guardarApariencia } from '@/nucleo/apariencia'
import { useAvisos } from '@/nucleo/avisos'
import { nombreApp } from '@/nucleo/marca'
import { useSesion } from '@/nucleo/sesion'
import { MenuDeAvisos } from '@/paginas/lo-que-paso'
import { usePendientes } from '@/paginas/pendientes'
import { Cara } from './cara'
import type { GrupoMenu } from './menu'
import { menuVisible } from './navegacion'
import { salir, usePerfil } from './perfil'

export type HojaAbierta = 'todo' | 'perfil' | null

const ICONO_AREA: Record<string, LucideIcon> = {
  Soporte: Ticket,
  Inventario: Laptop,
  Control: FileSignature,
  Gestión: ReceiptText,
}

const FOCO = 'outline-none focus-visible:ring-2 focus-visible:ring-white'
const BOTON = `grid size-10 shrink-0 place-items-center rounded-lg text-white transition-colors hover:bg-white/10 aria-expanded:bg-white/16 ${FOCO}`
const AREA = `inline-flex h-9.5 items-center gap-1 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap text-[#c9d8f0] transition-colors hover:bg-white/10 hover:text-white aria-expanded:bg-white/10 aria-expanded:text-white lg:px-3.5 ${FOCO}`
const AREA_ACTIVA = 'bg-white/16 text-white hover:bg-white/16 aria-expanded:bg-white/16'

interface Props {
  /** La ruta del módulo donde se está */
  activa: string | undefined
  alAbrir: (hoja: HojaAbierta) => void
}

/** La barra de arriba: el logo, las áreas con sus módulos, el buscador, los avisos y el menú de quien ingresó. */
export function Barra({ activa, alAbrir }: Props) {
  const { puede } = useSesion()
  const { sinLeer } = useAvisos()
  const [avisos, setAvisos] = useState(false)
  const areas = menuVisible(puede).filter((g) => g.titulo)

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-white/14 bg-(--barra) px-3.5 backdrop-blur-lg backdrop-saturate-150 md:gap-4 md:px-6 print:hidden">
      <Link to="/" className={cn('shrink-0 rounded-md', FOCO)}>
        <img
          src="/images/marca/logo-horizontal.png"
          alt={nombreApp()}
          className="h-7.5 w-auto brightness-0 invert"
        />
      </Link>
      <nav aria-label="Navegación principal" className="hidden gap-0.5 md:flex">
        <Link
          to="/"
          aria-current={activa === '/' ? 'page' : undefined}
          className={cn(AREA, activa === '/' && AREA_ACTIVA)}
        >
          Inicio
        </Link>
        {areas.map((area) => (
          <MenuDeArea key={area.titulo} area={area} activa={activa}>
            <button
              type="button"
              className={cn(AREA, 'group', contiene(area, activa) && AREA_ACTIVA)}
            >
              {area.titulo}
              <ChevronDown
                className="hidden size-3.5 transition-transform group-aria-expanded:rotate-180 lg:block"
                aria-hidden
              />
            </button>
          </MenuDeArea>
        ))}
      </nav>
      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1">
        <button
          type="button"
          aria-label="Buscar en todo el sistema (Ctrl+K)"
          onClick={() => alAbrir('todo')}
          className={cn(
            'grid size-10 place-items-center rounded-lg text-white hover:bg-white/15 lg:mr-2 lg:flex lg:h-9 lg:w-full lg:max-w-78 lg:min-w-0 lg:gap-2.5 lg:border lg:border-white/26 lg:bg-white/8 lg:px-2.5 lg:text-sm lg:text-[#c9d8f0]',
            FOCO,
          )}
        >
          <Search className="size-5 shrink-0 lg:size-4.5" aria-hidden />
          <span className="hidden flex-1 truncate text-left lg:block">
            Buscar equipo, persona o ticket
          </span>
          <kbd className="hidden rounded border border-white/30 px-1.5 font-sans text-xs whitespace-nowrap xl:block">
            Ctrl K
          </kbd>
        </button>
        <Popover open={avisos} onOpenChange={setAvisos}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={sinLeer ? `Avisos: ${sinLeer} sin leer` : 'Avisos'}
              className={cn(BOTON, 'relative')}
            >
              <Bell className="size-5" aria-hidden />
              {sinLeer > 0 && (
                <span className="absolute top-0.5 right-0 min-w-4.5 rounded-full bg-[#c9302a] px-1 text-center text-[11px] leading-4.5 font-semibold text-white">
                  {sinLeer > 99 ? '99+' : sinLeer}
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent
            aria-label="Avisos"
            align="end"
            sideOffset={10}
            collisionPadding={10}
            className="w-[min(25rem,calc(100vw-1.25rem))] gap-0 p-2"
          >
            <MenuDeAvisos alAbrir={() => setAvisos(false)} />
          </PopoverContent>
        </Popover>
        <MenuDePerfil alVerPerfil={() => alAbrir('perfil')} />
      </div>
    </header>
  )
}

/** Quien ingresó: su ficha, el tema, la configuración y salir */
function MenuDePerfil({ alVerPerfil }: { alVerPerfil: () => void }) {
  const { usuario } = useSesion()
  const ficha = usePerfil().data?.ficha
  const navigate = useNavigate()
  const [oscuro, setOscuro] = useState(() => document.documentElement.classList.contains('dark'))
  const opcion = 'min-h-11 gap-3 rounded-[0.625rem] px-2.5 font-medium'
  const icono = 'size-5! text-primary!'
  return (
    <DropdownMenu
      modal={false}
      // El tema también se cambia en Configuración: al abrir, el interruptor dice el que está puesto
      onOpenChange={(abre) =>
        abre && setOscuro(document.documentElement.classList.contains('dark'))
      }
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Tu perfil y opciones"
          className={cn(
            'group flex shrink-0 items-center gap-2.5 rounded-lg p-1 text-left leading-tight whitespace-nowrap text-white hover:bg-white/10 xl:pr-2.5',
            FOCO,
          )}
        >
          <Cara
            usuario={usuario}
            className="size-8.5 bg-[#6db1ff] text-[0.8rem] text-[#0a2550] transition-shadow group-aria-expanded:ring-2 group-aria-expanded:ring-white group-aria-expanded:ring-offset-2 group-aria-expanded:ring-offset-[#0d2c62]"
          />
          <span className="hidden text-sm xl:block">
            <span className="block max-w-44 truncate font-medium">{usuario.nombre}</span>
            {ficha?.area && (
              <span className="block max-w-44 truncate text-xs text-[#b9c8e0]">{ficha.area}</span>
            )}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} collisionPadding={10} className="w-73">
        <DropdownMenuItem onSelect={alVerPerfil} className={cn(opcion, 'py-2.5')}>
          <Cara usuario={usuario} className="size-11" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.94rem] font-semibold">{usuario.nombre}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">
              {[ficha?.area, ficha?.sede].filter(Boolean).join(', ') || 'Ver mi perfil'}
            </span>
          </span>
          <ChevronRight className="text-muted-foreground" aria-hidden />
        </DropdownMenuItem>
        <DropdownMenuSeparator className="mx-2.5 my-1.5" />
        <DropdownMenuItem
          role="menuitemcheckbox"
          aria-checked={oscuro}
          onSelect={(evento) => {
            // Se queda abierto: se ve el cambio y se puede volver atrás
            evento.preventDefault()
            guardarApariencia(oscuro ? 'light' : 'dark')
            setOscuro(!oscuro)
          }}
          className={opcion}
        >
          <Moon className={icono} aria-hidden />
          <span className="flex-1">Tema oscuro</span>
          <span
            aria-hidden
            className={cn(
              'h-6 w-10 rounded-full p-[3px] transition-colors',
              oscuro ? 'bg-primary' : 'bg-input',
            )}
          >
            <span
              className={cn(
                'block size-4.5 rounded-full bg-white transition-transform',
                oscuro && 'translate-x-4',
              )}
            />
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate({ to: '/configuracion' })} className={opcion}>
          <Settings className={icono} aria-hidden />
          Configuración
        </DropdownMenuItem>
        <DropdownMenuSeparator className="mx-2.5 my-1.5" />
        <DropdownMenuItem variant="destructive" onSelect={salir} className={opcion}>
          <LogOut className="size-5!" aria-hidden />
          <span className="text-foreground">Cerrar sesión</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** En el celular las áreas van abajo, al alcance del pulgar */
export function BarraMovil({ activa }: Pick<Props, 'activa'>) {
  const { puede } = useSesion()
  const [abierta, setAbierta] = useState<string | null>(null)
  const areas = menuVisible(puede).filter((g) => g.titulo)
  const boton = `flex h-13.5 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[0.875rem] text-xs font-medium text-[#c3d3ec] transition-colors aria-expanded:bg-white/12 aria-expanded:text-white ${FOCO}`
  const elegido =
    'bg-white text-[#0b3f94] shadow-md aria-expanded:bg-white aria-expanded:text-[#0b3f94]'
  return (
    <nav
      aria-label="Navegación del celular"
      className={cn(
        'fixed inset-x-2.5 bottom-[calc(0.625rem+env(safe-area-inset-bottom))] z-40 flex gap-0.5 rounded-[1.25rem] border border-white/18 bg-linear-to-b from-[#163a74]/86 to-[#081e44]/90 p-1.5 shadow-[0_16px_34px_-10px_rgb(5_20_52/.55)] backdrop-blur-xl md:hidden print:hidden',
        // Con un área abierta el resto se atenúa, pero la barra se puede seguir usando
        abierta && 'z-60',
      )}
    >
      <Link
        to="/"
        aria-current={activa === '/' ? 'page' : undefined}
        className={cn(boton, activa === '/' && elegido)}
      >
        <House className="size-5.5" aria-hidden />
        Inicio
      </Link>
      {areas.map((area) => {
        const Icono = ICONO_AREA[area.titulo!] ?? Settings
        return (
          <MenuDeArea
            key={area.titulo}
            area={area}
            activa={activa}
            movil
            alCambiar={(abre) =>
              setAbierta((previa) => (abre ? area.titulo! : previa === area.titulo ? null : previa))
            }
          >
            <button type="button" className={cn(boton, contiene(area, activa) && elegido)}>
              <Icono className="size-5.5" aria-hidden />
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

/** Los módulos de un área: qué hay en cada uno o, si algo espera, lo más urgente por hacer */
function MenuDeArea({
  area,
  activa,
  movil = false,
  alCambiar,
  children,
}: {
  area: GrupoMenu
  activa: string | undefined
  /** En el celular suben en fichas, a todo el ancho */
  movil?: boolean
  alCambiar?: (abierto: boolean) => void
  children: React.ReactElement
}) {
  const { tareas } = usePendientes()
  return (
    <DropdownMenu modal={false} onOpenChange={alCambiar}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        data-menu-movil={movil || undefined}
        side={movil ? 'top' : 'bottom'}
        sideOffset={movil ? 16 : 10}
        collisionPadding={10}
        className={movil ? 'grid w-[calc(100vw-1.25rem)] grid-cols-2 gap-2 p-3' : 'w-73'}
      >
        {movil && <p className="col-span-2 px-1 pt-0.5 text-base font-semibold">{area.titulo}</p>}
        {area.items.map((item) => {
          const Icono = item.icono
          const pendiente = tareas.find((t) => t.destino.to === item.ruta)
          return (
            <DropdownMenuItem key={item.ruta} asChild className="p-0">
              <Link
                to={item.ruta}
                aria-current={item.ruta === activa ? 'page' : undefined}
                className={
                  movil
                    ? 'flex-col items-start! gap-2.5! rounded-[0.875rem]! border bg-card p-3! aria-[current=page]:border-primary'
                    : 'w-full gap-3! rounded-[0.625rem]! px-2.5! py-2! aria-[current=page]:bg-accent'
                }
              >
                {Icono && (
                  <span
                    className={cn(movil && 'grid size-9 place-items-center rounded-lg bg-accent')}
                  >
                    <Icono className="size-5! text-primary!" aria-hidden />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block leading-tight font-medium">{item.titulo}</span>{' '}
                  <span
                    className={cn(
                      'block text-xs text-pretty text-muted-foreground!',
                      pendiente && 'font-medium text-primary!',
                    )}
                  >
                    {pendiente ? `${pendiente.titulo}: ${pendiente.cantidad}` : item.descripcion}
                  </span>
                </span>
              </Link>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
