import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Check, ChevronDownIcon, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Command, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Campo } from '@/compartido/panel'
import { cn } from '@/lib/utils'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'

export interface Proveedor {
  id: number
  nombre: string
  abreviatura: string | null
  logoUrl: string | null
}

const CLAVE = ['compras', 'proveedores']

/** Los proveedores son las empresas activas que no pertenecen al holding */
export const useProveedores = (enabled = true) =>
  useQuery({
    queryKey: CLAVE,
    queryFn: () => api.get<Proveedor[]>('/api/operaciones/compras/proveedores'),
    enabled,
  })

const sinTildes = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

/** "Grupo Deltron S.A." → "DELTRON": la primera palabra que lo distingue */
export const abreviaturaPropuesta = (razonSocial: string) => {
  const palabras = sinTildes(razonSocial)
    .replace(/\bs\.?\s?a\.?(\s?c\.?)?(?=\s|$)|\b(sac|srl|eirl)\b/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  const propia = palabras.find(
    (p) => p.length > 2 && !['grupo', 'corporacion', 'empresa', 'the', 'los', 'las'].includes(p),
  )
  return (propia ?? palabras.join('')).slice(0, 10).toUpperCase()
}

const Logo = ({ proveedor }: { proveedor: Proveedor }) => {
  const [roto, setRoto] = useState(false)
  return (
    <span className="grid h-7 w-10 shrink-0 place-items-center overflow-hidden rounded-md border bg-white p-0.5">
      {proveedor.logoUrl && !roto ? (
        <img
          src={proveedor.logoUrl}
          alt=""
          loading="lazy"
          className="max-h-full max-w-full object-contain"
          onError={() => setRoto(true)}
        />
      ) : (
        <Building2 className="size-4 text-neutral-400" aria-hidden />
      )}
    </span>
  )
}

/**
 * El proveedor, de las empresas que no son del holding. Si no está, se crea ahí mismo. El valor es su nombre: una
 * compra antigua puede tener uno que todavía no está en Empresas, y se muestra igual.
 */
export function ElegirProveedor({
  id,
  valor,
  alCambiar,
  invalido,
}: {
  id: string
  valor: string
  alCambiar: (valor: string) => void
  invalido?: boolean
}) {
  const { puede } = useSesion()
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [creando, setCreando] = useState(false)
  const consulta = useProveedores()

  const buscado = sinTildes(texto)
  const visibles = (consulta.data ?? []).filter((p) =>
    sinTildes(`${p.nombre} ${p.abreviatura ?? ''}`).includes(buscado),
  )
  const existe = consulta.data?.some((p) => sinTildes(p.nombre) === buscado)
  const elegido = consulta.data?.find((p) => sinTildes(p.nombre) === sinTildes(valor))
  const puedeCrear = puede('inventario.empresas.crear')

  const abrir = (si: boolean) => {
    setAbierto(si)
    if (si) {
      setTexto('')
      setCreando(false)
    }
  }
  const elegir = (nombre: string) => {
    alCambiar(nombre)
    setAbierto(false)
  }

  return (
    <Popover open={abierto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={abierto}
          aria-invalid={invalido || undefined}
          className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-transparent pr-2 pl-2.5 text-left text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 max-md:h-11 dark:bg-input/30 dark:hover:bg-input/50"
        >
          {elegido && <Logo key={elegido.id} proveedor={elegido} />}
          <span className={cn('min-w-0 flex-1 truncate', !valor && 'text-muted-foreground')}>
            {valor || 'Elige el proveedor'}
          </span>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        {creando ? (
          <CrearProveedor
            nombre={texto.trim()}
            alVolver={() => setCreando(false)}
            alCrear={elegir}
          />
        ) : (
          <Command shouldFilter={false}>
            <CommandInput
              aria-label="Buscar proveedor"
              placeholder="Escribe su nombre…"
              value={texto}
              onValueChange={setTexto}
            />
            <CommandList className="max-h-72">
              {!visibles.length && (
                <p className="px-3 py-4 text-sm text-pretty text-muted-foreground">
                  {consulta.isError
                    ? ErrorApi.desde(consulta.error).message
                    : !consulta.data
                      ? 'Cargando…'
                      : !texto.trim()
                        ? 'Aún no hay proveedores: son las empresas que no pertenecen al holding.'
                        : puedeCrear
                          ? 'No está registrado.'
                          : 'No está registrado. Pide que lo agreguen en Empresas, sin marcar que pertenece al holding.'}
                </p>
              )}
              {visibles.map((p) => (
                <CommandItem key={p.id} value={String(p.id)} onSelect={() => elegir(p.nombre)}>
                  <Logo proveedor={p} />
                  <span className="min-w-0 flex-1 wrap-anywhere">{p.nombre}</span>
                  {p.id === elegido?.id && <Check className="size-4" aria-hidden />}
                </CommandItem>
              ))}
              {puedeCrear && consulta.data && !existe && (
                <CommandItem
                  value="crear"
                  className="font-medium text-primary"
                  onSelect={() => setCreando(true)}
                >
                  <Plus className="size-4" aria-hidden />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {texto.trim() ? `Crear proveedor «${texto.trim()}»` : 'Crear proveedor'}
                  </span>
                </CommandItem>
              )}
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** Lo mínimo para que exista en Empresas; el logo y lo demás se completan allá */
function CrearProveedor({
  nombre,
  alVolver,
  alCrear,
}: {
  nombre: string
  alVolver: () => void
  alCrear: (nombre: string) => void
}) {
  const queryClient = useQueryClient()
  const [razonSocial, setRazonSocial] = useState(nombre)
  // Sigue al nombre hasta que se escribe otra
  const [propia, setPropia] = useState<string | null>(null)
  const [ruc, setRuc] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const abreviatura = propia ?? abreviaturaPropuesta(razonSocial)

  const crear = async () => {
    if (guardando) return
    const faltan: Record<string, string> = {}
    if (!razonSocial.trim()) faltan.razonSocial = 'Escribe su razón social.'
    if (!abreviatura.trim()) faltan.abreviatura = 'Escribe una abreviatura.'
    if (ruc && !/^\d{11}$/.test(ruc)) faltan.ruc = 'El RUC tiene 11 dígitos.'
    setErrores(faltan)
    if (Object.keys(faltan).length) return
    setGuardando(true)
    try {
      const guardar = (abreviatura: string) =>
        api.post('/api/inventario/empresas', {
          razonSocial: razonSocial.trim(),
          abreviatura,
          ruc: ruc || null,
          perteneceHolding: false,
        })
      // La que propone el sistema puede tenerla otra empresa: se prueba con un número al final (IMPRESION2)
      for (let intento = 1; ; intento++) {
        try {
          const base = abreviatura.trim()
          await guardar(intento === 1 ? base : `${base.slice(0, 9)}${intento}`)
          break
        } catch (e) {
          const campos = Object.keys(ErrorApi.desde(e).errores)
          const repetida = campos.length === 1 && campos[0] === 'abreviatura'
          if (propia !== null || !repetida || intento === 9) throw e
        }
      }
      toast.success(`${razonSocial.trim()} ya es un proveedor.`)
      void queryClient.invalidateQueries({ queryKey: CLAVE })
      void queryClient.invalidateQueries({ queryKey: ['catalogos', 'empresas'] })
      void queryClient.invalidateQueries({ queryKey: ['equipos', 'opciones'] })
      alCrear(razonSocial.trim())
    } catch (e) {
      const error = ErrorApi.desde(e)
      setErrores(Object.keys(error.errores).length ? error.errores : { razonSocial: error.message })
      setGuardando(false)
    }
  }

  return (
    <div
      role="group"
      aria-label="Crear proveedor"
      className="flex flex-col gap-3 p-3"
      onKeyDown={(e) => {
        // Está dentro del formulario de la compra: Enter crea el proveedor, no guarda la compra
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault()
          e.stopPropagation()
          void crear()
        }
      }}
    >
      <p className="text-sm font-medium">Crear proveedor</p>
      <Campo etiqueta="Razón social" htmlFor="proveedor-nombre" error={errores.razonSocial}>
        <Input
          id="proveedor-nombre"
          autoFocus
          autoComplete="off"
          maxLength={255}
          value={razonSocial}
          onChange={(e) => setRazonSocial(e.target.value)}
        />
      </Campo>
      <div className="grid grid-cols-2 items-start gap-3">
        <Campo etiqueta="Abreviatura" htmlFor="proveedor-abreviatura" error={errores.abreviatura}>
          <Input
            id="proveedor-abreviatura"
            autoComplete="off"
            maxLength={10}
            value={abreviatura}
            onChange={(e) => setPropia(e.target.value.toUpperCase())}
          />
        </Campo>
        <Campo etiqueta="RUC (opcional)" htmlFor="proveedor-ruc" error={errores.ruc}>
          <Input
            id="proveedor-ruc"
            autoComplete="off"
            inputMode="numeric"
            maxLength={11}
            value={ruc}
            onChange={(e) => setRuc(e.target.value.replace(/\D/g, ''))}
          />
        </Campo>
      </div>
      <p className="text-xs text-pretty text-muted-foreground">
        Se guarda en Empresas, como una que no pertenece al holding.
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" className="flex-1" onClick={alVolver}>
          Volver
        </Button>
        <Button
          type="button"
          size="sm"
          className="flex-1"
          disabled={guardando}
          onClick={() => void crear()}
        >
          {guardando ? 'Creando…' : 'Crear y elegir'}
        </Button>
      </div>
    </div>
  )
}
