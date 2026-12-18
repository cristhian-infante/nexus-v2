import { useDeferredValue, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { api, ErrorApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { iniciales } from '@/diseno/navegacion'

/** Persona activa encontrada por DNI o nombre (GET /api/organizacion/personas/buscar) */
export interface PersonaEncontrada {
  id: number
  nombre: string
  tipoDocumento: string | null
  numeroDocumento: string | null
  empresa: string | null
  sede: string | null
  cargo: string | null
}

/** Elegir a una persona activa por DNI o nombre (reservar, asignar, vender…) */
export function BuscarPersona({
  id,
  elegida,
  alElegir,
  invalido,
}: {
  id: string
  elegida: PersonaEncontrada | null
  alElegir: (persona: PersonaEncontrada | null) => void
  invalido?: boolean
}) {
  const { puede } = useSesion()
  const [texto, setTexto] = useState('')
  const [registrando, setRegistrando] = useState(false)
  const buscado = useDeferredValue(texto.trim())
  const resultados = useQuery({
    queryKey: ['personas', 'buscar', buscado],
    queryFn: () =>
      api.get<PersonaEncontrada[]>('/api/organizacion/personas/buscar', { texto: buscado }),
    enabled: buscado.length >= 2 && !elegida,
  })

  if (elegida) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 p-2.5">
        <div className="min-w-0 text-sm">
          <p className="font-medium">{elegida.nombre}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[
              elegida.numeroDocumento && `DNI ${elegida.numeroDocumento}`,
              elegida.cargo,
              elegida.empresa,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => alElegir(null)}>
          Cambiar
        </Button>
      </div>
    )
  }

  if (registrando) {
    return (
      <RegistrarPersona
        id={id}
        textoBuscado={texto.trim()}
        alRegistrar={(persona) => {
          setRegistrando(false)
          alElegir(persona)
        }}
        alCancelar={() => setRegistrando(false)}
      />
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      <InputGroup>
        <InputGroupAddon>
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          type="search"
          autoComplete="off"
          placeholder="DNI o nombre"
          aria-invalid={invalido || undefined}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </InputGroup>
      {buscado.length >= 2 && resultados.isFetching && !resultados.data && (
        <p className="text-xs text-muted-foreground">Buscando…</p>
      )}
      {resultados.data && resultados.data.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No hay personas activas con ese DNI o nombre.
        </p>
      )}
      {resultados.data &&
        resultados.data.length === 0 &&
        (puede('organizacion.personas.crear') ? (
          <Button
            type="button"
            variant="outline"
            className="border-dashed"
            onClick={() => setRegistrando(true)}
          >
            <UserPlus aria-hidden />
            Registrar persona nueva
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            Si aún no está registrada, pide que la registre quien gestiona Personas.
          </p>
        ))}
      {resultados.data && resultados.data.length > 0 && (
        <ul
          className="max-h-56 overflow-y-auto rounded-lg border"
          aria-label="Personas encontradas"
        >
          {resultados.data.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => alElegir(p)}
                className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-marca-claro/15 text-[11px] font-semibold text-primary">
                  {iniciales(p.nombre)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate">{p.nombre}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[p.numeroDocumento, p.cargo].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Lo que RR.HH. (Planillas) tiene de un documento (GET /api/organizacion/personas/rrhh/{documento}) */
interface DeRrhh {
  encontrado: boolean
  tipoDocumento: string | null
  nombres: string | null
  apellidos: string | null
  correo: string | null
  empresaId: number | null
  empresa: string | null
  sedeId: number | null
  sede: string | null
  cargoId: number | null
  cargo: string | null
  departamento: string | null
}

/**
 * Registrar a quien aún no está en el sistema (alguien que recién ingresa), con su DNI obligatorio: se consulta
 * Planillas y, si figura, sus datos se completan solos. Cuando tenga su cuenta de Microsoft, la sincronización la
 * encuentra por el DNI y le vincula el usuario (no queda duplicada).
 */
function RegistrarPersona({
  id,
  textoBuscado,
  alRegistrar,
  alCancelar,
}: {
  id: string
  textoBuscado: string
  alRegistrar: (persona: PersonaEncontrada) => void
  alCancelar: () => void
}) {
  const queryClient = useQueryClient()
  const soloNumeros = /^\d+$/.test(textoBuscado)
  const [documento, setDocumento] = useState(soloNumeros ? textoBuscado : '')
  const [nombres, setNombres] = useState('')
  const [apellidos, setApellidos] = useState('')
  const [deRrhh, setDeRrhh] = useState<DeRrhh | null>(null)
  const [errores, setErrores] = useState<Record<string, string>>({})

  const consultar = useMutation({
    mutationFn: (dni: string) =>
      api.get<DeRrhh>(`/api/organizacion/personas/rrhh/${encodeURIComponent(dni)}`),
    onSuccess: (datos) => {
      setDeRrhh(datos)
      if (datos.encontrado) {
        setNombres(datos.nombres ?? '')
        setApellidos(datos.apellidos ?? '')
      } else if (!soloNumeros && !nombres && !apellidos) {
        // Lo que escribió en el buscador suele ser su nombre: se propone
        const partes = textoBuscado.split(/\s+/).filter(Boolean)
        setNombres(partes[0] ?? '')
        setApellidos(partes.slice(1).join(' '))
      }
    },
    onError: (error) => setErrores({ numeroDocumento: ErrorApi.desde(error).message }),
  })

  const registrar = useMutation({
    mutationFn: () =>
      api.post<{ id: number; mensaje: string }>('/api/organizacion/personas', {
        tipoDocumento: deRrhh?.tipoDocumento ?? 'DNI',
        numeroDocumento: documento.trim(),
        nombres: nombres.trim(),
        apellidos: apellidos.trim() || null,
        correo: deRrhh?.correo ?? null,
        empresaId: deRrhh?.empresaId ?? null,
        sedeId: deRrhh?.sedeId ?? null,
        cargoId: deRrhh?.cargoId ?? null,
        departamento: deRrhh?.departamento ?? null,
      }),
    onSuccess: async ({ id: personaId }) => {
      // Se trae como la devuelve el buscador (con lo que RR.HH. completó)
      const encontradas = await api
        .get<PersonaEncontrada[]>('/api/organizacion/personas/buscar', { texto: documento.trim() })
        .catch(() => [] as PersonaEncontrada[])
      void queryClient.invalidateQueries({ queryKey: ['personas'] })
      alRegistrar(
        encontradas.find((p) => p.id === personaId) ?? {
          id: personaId,
          nombre: `${nombres} ${apellidos}`.trim(),
          tipoDocumento: 'DNI',
          numeroDocumento: documento.trim(),
          empresa: null,
          sede: null,
          cargo: null,
        },
      )
    },
    onError: (error) => {
      const e = ErrorApi.desde(error)
      setErrores(e.estado === 422 ? e.errores : { general: e.message })
    },
  })

  const buscarEnPlanillas = () => {
    const dni = documento.trim()
    if (!/^[0-9A-Za-z]{8,12}$/.test(dni)) {
      setErrores({ numeroDocumento: 'Escribe su DNI (8 dígitos) u otro documento.' })
      return
    }
    setErrores({})
    consultar.mutate(dni)
  }

  const enviar = () => {
    if (!nombres.trim()) {
      setErrores({ nombres: 'Escribe sus nombres.' })
      return
    }
    setErrores({})
    registrar.mutate()
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3">
      <div>
        <p className="text-sm font-medium">Persona nueva</p>
        <p className="text-xs text-pretty text-muted-foreground">
          Con su DNI se buscan sus datos en Planillas. Cuando tenga su cuenta de Microsoft, se
          vincula sola por el DNI.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-dni`}>DNI</Label>
        <div className="flex gap-2">
          <Input
            id={`${id}-dni`}
            inputMode="numeric"
            maxLength={12}
            autoComplete="off"
            value={documento}
            aria-invalid={!!errores.numeroDocumento || undefined}
            onChange={(e) => {
              setDocumento(e.target.value)
              setDeRrhh(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                buscarEnPlanillas()
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            onClick={buscarEnPlanillas}
            disabled={consultar.isPending}
          >
            {consultar.isPending ? 'Buscando…' : 'Buscar'}
          </Button>
        </div>
        {errores.numeroDocumento && (
          <p className="text-sm text-destructive">{errores.numeroDocumento}</p>
        )}
      </div>

      {deRrhh && (
        <>
          {deRrhh.encontrado ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              Encontrada en Planillas: datos completados.
              {[deRrhh.empresa, deRrhh.cargo].filter(Boolean).length > 0 &&
                ` ${[deRrhh.empresa, deRrhh.cargo].filter(Boolean).join(' · ')}.`}
            </p>
          ) : (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              No está en Planillas (quizá aún no ingresa): escribe su nombre.
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-nombres`}>Nombres</Label>
            <Input
              id={`${id}-nombres`}
              value={nombres}
              aria-invalid={!!errores.nombres || undefined}
              onChange={(e) => setNombres(e.target.value)}
            />
            {errores.nombres && <p className="text-sm text-destructive">{errores.nombres}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-apellidos`}>Apellidos</Label>
            <Input
              id={`${id}-apellidos`}
              value={apellidos}
              onChange={(e) => setApellidos(e.target.value)}
            />
          </div>
        </>
      )}

      {errores.general && <p className="text-sm text-destructive">{errores.general}</p>}

      <div className="flex gap-2">
        <Button
          type="button"
          variant="ghost"
          className="flex-1"
          onClick={alCancelar}
          disabled={registrar.isPending}
        >
          Cancelar
        </Button>
        {deRrhh && (
          <Button type="button" className="flex-1" onClick={enviar} disabled={registrar.isPending}>
            {registrar.isPending ? 'Registrando…' : 'Registrar y elegir'}
          </Button>
        )}
      </div>
    </div>
  )
}
