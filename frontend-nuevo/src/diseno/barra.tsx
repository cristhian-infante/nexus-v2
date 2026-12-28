import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Bell,
  ChevronDown,
  ChevronRight,
  LogOut,
  Mail,
  Monitor,
  Moon,
  CirclePlay,
  Search,
  Settings,
  Sparkles,
  Sun,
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
import { aparienciaGuardada, guardarApariencia, type Apariencia } from '@/nucleo/apariencia'
import { useAvisos } from '@/nucleo/avisos'
import { useNovedades } from '@/modulos/novedades/modelo'
import { nombreApp } from '@/nucleo/marca'
import { useSesion } from '@/nucleo/sesion'
import { MenuDeAvisos } from '@/paginas/lo-que-paso'
import { usePendientes } from '@/paginas/pendientes'
import { Cara } from './cara'
import {
  IconoControl,
  IconoGestion,
  IconoInicio,
  IconoInventario,
  IconoSoporte,
} from './iconos-barra'
import { ADMINISTRACION, type GrupoMenu } from './menu'
import { buscaDeTodos, menuVisible } from './navegacion'
import { salir, usePerfil } from './perfil'

export type HojaAbierta = 'todo' | 'perfil' | 'novedades' | 'firma' | 'guia' | 'escaner' | null

const ICONO_AREA: Record<string, (p: { encendido: boolean }) => React.ReactElement> = {
  Soporte: IconoSoporte,
  Inventario: IconoInventario,
  Control: IconoControl,
  Gestión: IconoGestion,
}

const TEMAS: { valor: Apariencia; titulo: string; icono: LucideIcon }[] = [
  { valor: 'light', titulo: 'Claro', icono: Sun },
  { valor: 'dark', titulo: 'Oscuro', icono: Moon },
  { valor: 'system', titulo: 'Sistema', icono: Monitor },
]

const FOCO =
  'outline-none focus-visible:ring-2 max-md:focus-visible:ring-ring md:focus-visible:ring-white'
const BOTON = `grid size-10 shrink-0 place-items-center rounded-lg text-white transition-colors max-md:size-11 max-md:text-foreground max-md:active:opacity-60 max-md:[&>svg]:size-6 md:hover:bg-white/10 md:aria-expanded:bg-white/16 ${FOCO}`
const AREA = `inline-flex h-9.5 items-center gap-1 rounded-lg px-2 text-sm font-medium whitespace-nowrap text-[#c9d8f0] transition-colors hover:bg-white/10 hover:text-white aria-expanded:bg-white/10 aria-expanded:text-white lg:px-3.5 ${FOCO}`
const AREA_ACTIVA = 'bg-[#1259cc] text-white hover:bg-[#1259cc] aria-expanded:bg-[#1259cc]'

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
  const administracion = areas.find((g) => g.titulo === ADMINISTRACION)

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-0.5 bg-background/94 px-1.5 backdrop-blur-lg backdrop-saturate-150 md:gap-3 md:border-b md:border-white/14 md:bg-(--barra) md:px-6 lg:gap-4 print:hidden">
      <Link
        to="/"
        className={cn(
          'shrink-0 rounded-md max-md:absolute max-md:left-1/2 max-md:-translate-x-1/2',
          FOCO,
        )}
      >
        <img
          src="/images/marca/logo-horizontal.png"
          alt={nombreApp()}
          className="h-7.5 w-auto md:brightness-0 md:invert dark:brightness-0 dark:invert"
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
      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1 max-md:gap-0">
        <button
          type="button"
          aria-label="Buscar en todo el sistema (Ctrl+K)"
          onClick={() => alAbrir('todo')}
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-lg text-white max-md:size-11 max-md:text-foreground max-md:mr-auto max-md:active:opacity-60 max-md:[&>svg]:size-6 md:hover:bg-white/15 lg:mr-2 lg:flex lg:h-9 lg:w-full lg:max-w-78 lg:min-w-0 lg:gap-2.5 lg:border lg:border-white/26 lg:bg-white/8 lg:px-2.5 lg:text-sm lg:text-[#c9d8f0]',
            FOCO,
          )}
        >
          <Search className="size-5 shrink-0 lg:size-4.5" aria-hidden />
          <span className="hidden flex-1 truncate text-left lg:block">
            {buscaDeTodos(puede) ? 'Buscar equipo, persona o ticket' : 'Buscar mis tickets y actas'}
          </span>
          <kbd className="hidden rounded border border-white/30 px-1.5 font-sans text-xs whitespace-nowrap xl:block">
            Ctrl K
          </kbd>
        </button>
        {administracion && (
          <MenuDeArea area={administracion} activa={activa}>
            <button
              type="button"
              aria-label={ADMINISTRACION}
              className={cn(
                BOTON,
                'md:hidden',
                contiene(administracion, activa) && 'max-md:text-primary',
              )}
            >
              <Settings className="size-5" aria-hidden />
            </button>
          </MenuDeArea>
        )}
        <Popover open={avisos} onOpenChange={setAvisos}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={sinLeer ? `Avisos: ${sinLeer} sin leer` : 'Avisos'}
              className={cn(BOTON, 'relative')}
            >
              <Bell className="size-5" aria-hidden />
              {sinLeer > 0 && (
                <span className="absolute rounded-full bg-[#e0322b] max-md:top-2 max-md:right-2 max-md:size-2.5 max-md:text-[0] max-md:ring-2 max-md:ring-background md:top-0.5 md:right-0 md:min-w-4.5 md:bg-[#c9302a] md:px-1 md:text-center md:text-[11px] md:leading-4.5 md:font-semibold md:text-white">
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
        <MenuDePerfil alAbrir={alAbrir} />
      </div>
    </header>
  )
}

/** Quien ingresó: su ficha, el tema, qué cambió en el sistema y salir */
function MenuDePerfil({
  movil = false,
  alAbrir,
}: {
  /** En el celular es la foto al final de la barra de abajo */
  movil?: boolean
  alAbrir: Props['alAbrir']
}) {
  const { usuario } = useSesion()
  const { version, hayNuevas } = useNovedades()
  const ficha = usePerfil().data?.ficha
  // Quien no tiene puesto ni en RR.HH. ni en Microsoft ve su área
  const puesto = ficha?.cargo ?? ficha?.area
  const lugar = [ficha?.area, ficha?.sede].filter(Boolean).join(', ')
  const [tema, setTema] = useState(aparienciaGuardada)
  const opcion = 'min-h-11 gap-3 rounded-[0.625rem] px-2.5 font-medium'
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={hayNuevas ? 'Tu perfil y opciones, con novedades' : 'Tu perfil y opciones'}
          className={cn(
            'group flex shrink-0 items-center gap-2.5 rounded-lg p-1 text-left leading-tight whitespace-nowrap md:text-white md:hover:bg-white/10 xl:pr-2.5',
            movil ? 'flex-1 justify-center self-stretch' : 'max-md:hidden',
            FOCO,
          )}
        >
          <span className="relative">
            <Cara
              usuario={usuario}
              className="size-7.5 shrink-0 bg-[#6db1ff] text-[0.8rem] text-[#0a2550] transition-shadow group-aria-expanded:ring-2 group-aria-expanded:ring-primary md:size-8.5 md:group-aria-expanded:ring-white md:group-aria-expanded:ring-offset-2 md:group-aria-expanded:ring-offset-[#0d2c62]"
            />
            {hayNuevas && (
              <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-[#e0322b] ring-2 ring-card md:ring-[#0d2c62]" />
            )}
          </span>
          <span className="hidden text-sm xl:block">
            <span className="block max-w-44 truncate font-medium">{usuario.nombre}</span>
            {puesto && (
              <span className="block max-w-44 truncate text-xs text-[#b9c8e0]">{puesto}</span>
            )}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={movil ? 'top' : 'bottom'}
        align="end"
        sideOffset={10}
        collisionPadding={10}
        className="w-73"
      >
        <DropdownMenuItem onSelect={() => alAbrir('perfil')} className={cn(opcion, 'py-2.5')}>
          <Cara usuario={usuario} className="size-11" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.94rem] font-semibold">{usuario.nombre}</span>
            {ficha?.cargo && <span className="block truncate text-xs">{ficha.cargo}</span>}
            <span className="block truncate text-xs font-normal text-muted-foreground">
              {lugar || 'Ver mi perfil'}
            </span>
          </span>
          <ChevronRight className="text-muted-foreground" aria-hidden />
        </DropdownMenuItem>
        <DropdownMenuSeparator className="mx-2.5 my-1.5" />
        <p id="tema" className="px-2.5 pt-1 text-xs text-muted-foreground">
          Tema
        </p>
        <div
          role="group"
          aria-labelledby="tema"
          className="m-1.5 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
        >
          {TEMAS.map(({ valor, titulo, icono: Icono }) => (
            <DropdownMenuItem
              key={valor}
              role="menuitemradio"
              aria-checked={tema === valor}
              onSelect={(evento) => {
                // Se queda abierto: se ve el cambio y se puede volver atrás
                evento.preventDefault()
                guardarApariencia(valor)
                setTema(valor)
              }}
              className="min-h-10 justify-center gap-1.5 px-1 text-xs font-medium aria-checked:bg-card aria-checked:text-primary aria-checked:shadow-xs"
            >
              <Icono className="size-4! text-current!" aria-hidden />
              {titulo}
            </DropdownMenuItem>
          ))}
        </div>
        <DropdownMenuSeparator className="mx-2.5 my-1.5" />
        <DropdownMenuItem onSelect={() => alAbrir('firma')} className={opcion}>
          <Mail className="size-5!" aria-hidden />
          Mi firma de correo
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => alAbrir('guia')} className={opcion}>
          <CirclePlay className="size-5!" aria-hidden />
          Cómo se usa {nombreApp()}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => alAbrir('novedades')} className={opcion}>
          <Sparkles className="size-5!" aria-hidden />
          <span className="flex-1">Novedades</span>
          {hayNuevas && (
            <span aria-label="Sin ver" role="img" className="size-2 rounded-full bg-[#e0322b]" />
          )}
          {version && (
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {version}
            </span>
          )}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={salir} className={opcion}>
          <LogOut className="size-5!" aria-hidden />
          <span className="text-foreground">Cerrar sesión</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** En el celular las áreas van abajo, al alcance del pulgar; Administración, que se usa poco, queda arriba */
export function BarraMovil({ activa, alAbrir }: Props) {
  const { puede } = useSesion()
  const [abierta, setAbierta] = useState<string | null>(null)
  const areas = menuVisible(puede).filter((g) => g.titulo && g.titulo !== ADMINISTRACION)
  const { tareas } = usePendientes()
  // Solo una encendida: el área que se está mirando o, si no hay menú abierto, donde se está
  const boton = (encendido: boolean) =>
    cn(
      'relative grid h-12 min-w-0 flex-1 place-items-center rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring active:opacity-60',
      encendido && 'bg-accent text-primary',
    )
  return (
    <nav
      aria-label="Navegación del celular"
      className={cn(
        'fixed inset-x-4 bottom-[calc(0.625rem+env(safe-area-inset-bottom))] z-40 flex rounded-full border bg-card p-1.5 shadow-[0_10px_30px_-8px_rgb(10_37_80/.35)] md:hidden print:hidden',
        // Con un área abierta el resto se atenúa, pero la barra se puede seguir usando
        abierta && 'z-60',
      )}
    >
      <Link
        to="/"
        aria-label="Inicio"
        aria-current={activa === '/' ? 'page' : undefined}
        className={boton(activa === '/' && !abierta)}
      >
        <IconoInicio encendido={activa === '/' && !abierta} />
      </Link>
      {areas.map((area) => {
        const Icono = ICONO_AREA[area.titulo!] ?? IconoGestion
        const encendido = abierta ? abierta === area.titulo : contiene(area, activa)
        const espera = tareas.some((t) => contiene(area, t.destino.to))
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
            <button
              type="button"
              aria-label={espera ? `${area.titulo}, con pendientes` : area.titulo}
              className={boton(encendido)}
            >
              <Icono encendido={encendido} />
              {espera && (
                <span
                  className="absolute top-2 left-[calc(50%+0.5rem)] size-2.5 rounded-full bg-[#e0322b] ring-2 ring-card"
                  aria-hidden
                />
              )}
            </button>
          </MenuDeArea>
        )
      })}
      <MenuDePerfil movil alAbrir={alAbrir} />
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
