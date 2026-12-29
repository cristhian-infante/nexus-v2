import { useDeferredValue, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Command } from 'cmdk'
import { Search } from 'lucide-react'
import { CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { useAccionesDePantalla } from '@/nucleo/acciones-de-pantalla'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { conDedo } from '@/compartido/con-dedo'
import { CuadroDeEquipo } from '@/compartido/icono-equipo'
import { useVistaRapida } from '@/compartido/vista-rapida'
import { nombreDeEquipo, type MiEquipo } from '@/paginas/inicio-modelo'
import { usePendientes } from '@/paginas/pendientes'
import { buscaDeTodos, menuVisible } from './navegacion'

/** Lo que responde GET /api/buscar: grupos (equipos, personas, tickets, actas…) ya filtrados por permisos */
interface ResultadoBusqueda {
  q: string
  grupos: {
    tipo: string
    etiqueta: string
    resultados: {
      tipo: string
      codigo: string
      titulo: string
      subtitulo: string | null
      ruta: string
      exacto: boolean
    }[]
  }[]
}

/** Con qué se encuentra un equipo propio */
const textoDeEquipo = (e: MiEquipo) =>
  [nombreDeEquipo(e), e.tipo, e.lineaNumero, e.etiqueta].filter(Boolean).join(' ')

/**
 * Un solo buscador de equipos, personas, tickets y actas (GET /api/buscar, desde 2 letras), pantallas y acciones de
 * donde se está. Se abre desde la barra o con Ctrl+K; mientras no se escribe, muestra a dónde se puede ir.
 * A quien no es de TI el servidor solo le da lo suyo; sus equipos salen de Inicio, por su modelo, y abren "Mi equipo".
 */
export function Todo({ alCerrar }: { alCerrar: () => void }) {
  const navigate = useNavigate()
  const { puede } = useSesion()
  const grupos = menuVisible(puede)
  const deAqui = useAccionesDePantalla()
  const [texto, setTexto] = useState('')
  const consulta = useDeferredValue(texto.trim())
  const { data: busqueda, isFetching } = useQuery({
    queryKey: ['buscar', consulta],
    queryFn: () => api.get<ResultadoBusqueda>('/api/buscar', { q: consulta }),
    enabled: consulta.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })
  const deTodos = buscaDeTodos(puede)
  const veFicha = puede('inventario.equipos.ver-detalle')
  const { abrir } = useVistaRapida()
  const { consulta: inicio } = usePendientes()
  const misEquipos = veFicha ? [] : (inicio.data?.misEquipos ?? [])
  // La lista acepta letras salteadas ("hp" en "Smartphone"): aquí tiene que decirlo tal cual
  const equiposQueCoinciden = misEquipos.filter((e) =>
    textoDeEquipo(e).toLowerCase().includes(texto.trim().toLowerCase()),
  )
  const encontrados = (consulta.length >= 2 ? (busqueda?.grupos ?? []) : []).filter(
    (g) => veFicha || g.tipo !== 'equipos',
  )
  /** "Acta de entrega · OSFCMP0158": la etiqueta solo la conoce TI */
  const enSusPalabras = (titulo: string) =>
    misEquipos.reduce((t, e) => t.replace(e.etiqueta, nombreDeEquipo(e)), titulo)

  const ir = (ruta: string, search?: Record<string, string>) => {
    alCerrar()
    navigate({ to: ruta, search } as never)
  }

  return (
    <Command label="Buscar en todo el sistema" className="flex max-h-[72dvh] flex-col">
      <div className="flex h-15 shrink-0 items-center gap-3 border-b px-4.5">
        <Search className="size-5 shrink-0 text-primary" aria-hidden />
        <Command.Input
          // En el celular primero se ve a dónde ir; el teclado sale al tocar el campo
          autoFocus={!conDedo()}
          enterKeyHint="search"
          value={texto}
          onValueChange={setTexto}
          placeholder={
            deTodos
              ? 'Busca un equipo, una persona o un ticket'
              : 'Busca tus tickets, solicitudes, actas o equipos'
          }
          className="h-full min-w-0 flex-1 bg-transparent text-[1.05rem] text-ellipsis outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded-md border px-1.5 font-sans text-xs text-muted-foreground sm:inline">
          Esc
        </kbd>
      </div>
      <CommandList className="max-h-none min-h-0 flex-1 overflow-y-auto p-2">
        <CommandEmpty>
          {isFetching
            ? 'Buscando…'
            : deTodos
              ? 'Nada coincide. Prueba con la serie, el DNI o el nombre.'
              : 'Nada tuyo coincide. Prueba con el número del ticket o el modelo de tu equipo.'}
        </CommandEmpty>
        {deAqui && deAqui.acciones.length > 0 && (
          <CommandGroup heading={`Hacer en ${deAqui.titulo}`}>
            {deAqui.acciones.map((accion) => {
              const Icono = accion.icono
              return (
                <CommandItem
                  key={accion.id}
                  value={`${accion.titulo} ${deAqui.titulo}`}
                  onSelect={() => {
                    alCerrar()
                    accion.ejecutar()
                  }}
                >
                  <Icono aria-hidden />
                  {accion.titulo}
                </CommandItem>
              )
            })}
          </CommandGroup>
        )}
        {encontrados.map((grupo) => (
          <CommandGroup key={grupo.tipo} heading={grupo.etiqueta}>
            {grupo.resultados.map((resultado, i) => (
              <CommandItem
                key={`${resultado.ruta}-${i}`}
                // El servidor ya filtró: con el texto buscado en el valor, la lista no los vuelve a esconder
                value={`${consulta} ${resultado.titulo} ${resultado.ruta} ${i}`}
                // Las licencias no traen a cuál van: se filtra la lista por su programa
                onSelect={() =>
                  ir(
                    resultado.ruta,
                    resultado.tipo === 'licencia' ? { q: resultado.titulo } : undefined,
                  )
                }
              >
                <div className="min-w-0">
                  <div className="truncate">{enSusPalabras(resultado.titulo)}</div>
                  {resultado.subtitulo && (
                    <div className="truncate text-xs text-muted-foreground">
                      {resultado.subtitulo}
                    </div>
                  )}
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        {equiposQueCoinciden.length > 0 && (
          <CommandGroup heading="Mis equipos">
            {equiposQueCoinciden.map((e) => (
              <CommandItem
                key={e.asignacionId}
                value={textoDeEquipo(e)}
                onSelect={() => {
                  alCerrar()
                  abrir('mi-equipo', e.etiqueta)
                }}
              >
                <CuadroDeEquipo tipo={e.tipo} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{nombreDeEquipo(e)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[e.tipo, e.lineaNumero && `línea ${e.lineaNumero}`].filter(Boolean).join(', ')}
                  </span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading={texto.trim() ? 'Pantallas' : 'Ir a'}>
          {grupos
            .flatMap((g) => g.items.map((item) => ({ ...item, grupo: g.titulo })))
            .map((item) => {
              const Icono = item.icono
              return (
                <CommandItem
                  key={item.ruta}
                  value={`${item.titulo} ${item.grupo ?? ''}`}
                  onSelect={() => ir(item.ruta!)}
                >
                  {Icono && <Icono className="size-5! text-primary!" aria-hidden />}
                  <span className="min-w-0">
                    <span className="block font-medium">{item.titulo}</span>
                    {item.descripcion && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {item.descripcion}
                      </span>
                    )}
                  </span>
                </CommandItem>
              )
            })}
        </CommandGroup>
      </CommandList>
    </Command>
  )
}
