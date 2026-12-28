import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { CuadroDeEquipo } from '@/compartido/icono-equipo'
import { Campo } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { filtrar } from '@/modulos/inventario/calidad/modelo'
import { Modalidad } from '@/modulos/operaciones/compras/datos-compra'
import { api, urlApi } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { API_EQUIPOS, type FacetasEquipo, type OpcionesEquipo } from '../modelo'
import { categoriaDe, type Borrador, type Grupo } from './modelo'

const A_LA_VISTA = 7

/** La foto del modelo, o el dibujo de su tipo */
export function FotoDeModelo({
  modelo,
  tipo,
}: {
  modelo: OpcionesEquipo['modelos'][number]
  tipo: string | undefined
}) {
  const [falla, setFalla] = useState(false)
  if (!modelo.tieneImagen || falla) return <CuadroDeEquipo tipo={tipo} className="size-10" />
  return (
    <img
      src={urlApi(`/api/inventario/modelos/${modelo.id}/imagen`)}
      alt=""
      loading="lazy"
      onError={() => setFalla(true)}
      className="size-10 shrink-0 rounded-lg border bg-white object-contain"
    />
  )
}

/** Paso 1: el modelo (que ya trae su fabricante y su tipo) y lo común a todos: la empresa, la sede y el color */
export function PasoModelo({
  borrador,
  grupo,
  opciones,
  etiqueta,
  aviso,
  unico = false,
  errores,
  alCambiar,
  alCambiarGrupo,
  alCrearModelo,
}: {
  borrador: Borrador
  grupo: Grupo
  opciones: OpcionesEquipo
  /** La primera que le tocaría (null: todavía no se sabe) */
  etiqueta: string | null
  aviso: string | null
  /** Se registra uno solo: no hay "primera" etiqueta */
  unico?: boolean
  errores: Record<string, string>
  alCambiar: (cambios: Partial<Borrador>) => void
  alCambiarGrupo: (cambios: Partial<Grupo>) => void
  alCrearModelo: () => void
}) {
  const modelo = opciones.modelos.find((m) => String(m.id) === grupo.modeloId)
  if (!modelo) {
    return (
      <ElegirModelo
        opciones={opciones}
        error={errores.modeloId}
        alElegir={(modeloId) => alCambiarGrupo({ modeloId })}
        alCrear={alCrearModelo}
      />
    )
  }

  const tipo = opciones.tiposActivo.find((t) => t.id === modelo.tipoActivoId)?.nombre
  const fabricante = opciones.fabricantes.find((f) => f.id === modelo.fabricanteId)?.nombre
  const empresa = opciones.empresas.find((e) => String(e.id) === borrador.empresaId)
  const externa = empresa?.perteneceHolding === false
  const otrosModelos = borrador.grupos.length > 1
  const lista = (items: { id: number; nombre: string }[]) =>
    items.map((i) => ({ valor: String(i.id), titulo: i.nombre }))

  return (
    <>
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <FotoDeModelo key={modelo.id} modelo={modelo} tipo={tipo} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{modelo.nombre}</p>
          <p className="text-xs text-muted-foreground">
            {[fabricante, tipo].filter(Boolean).join(', ')}
          </p>
        </div>
        {/* Con equipos ya leídos no se cambia: sus códigos son de este tipo */}
        {!grupo.equipos.length && !grupo.serieEnEspera && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => alCambiarGrupo({ modeloId: '' })}
          >
            Cambiar
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {otrosModelos ? (
          <p className="text-sm text-pretty text-muted-foreground sm:col-span-2">
            Para {empresa?.nombre} en{' '}
            {opciones.sedes.find((s) => String(s.id) === borrador.sedeId)?.nombre}, igual que los
            otros modelos de este registro.
          </p>
        ) : (
          <>
            <Campo
              etiqueta="Empresa dueña"
              htmlFor="registro-empresa"
              error={errores.empresaId}
              className="sm:col-span-2"
            >
              <Seleccion
                id="registro-empresa"
                valor={borrador.empresaId}
                alCambiar={(empresaId) =>
                  // El contrato elegido era de la otra empresa
                  alCambiar({ empresaId, compra: { ...borrador.compra, contrato: '' } })
                }
                invalido={!!errores.empresaId}
                placeholder="Elige la empresa"
                opciones={lista(opciones.empresas)}
              />
            </Campo>
            <Campo etiqueta="Sede" htmlFor="registro-sede" error={errores.sedeId}>
              <Seleccion
                id="registro-sede"
                valor={borrador.sedeId}
                alCambiar={(sedeId) => alCambiar({ sedeId })}
                invalido={!!errores.sedeId}
                placeholder="Elige la sede"
                opciones={lista(opciones.sedes)}
              />
            </Campo>
          </>
        )}
        <Campo etiqueta="Color" htmlFor="registro-color" error={errores.color}>
          <Input
            id="registro-color"
            autoComplete="off"
            placeholder="Negro"
            value={grupo.color}
            aria-invalid={!!errores.color || undefined}
            onChange={(e) => alCambiarGrupo({ color: e.target.value })}
          />
        </Campo>
        {categoriaDe(grupo, opciones) === 'COMPUTO' && (
          <>
            <Campo
              etiqueta="Sistema operativo"
              htmlFor="registro-so"
              error={errores.sistemaOperativoId}
            >
              <Seleccion
                id="registro-so"
                valor={grupo.sistemaOperativoId}
                alCambiar={(sistemaOperativoId) => alCambiarGrupo({ sistemaOperativoId })}
                invalido={!!errores.sistemaOperativoId}
                opciones={lista(opciones.sistemasOperativos ?? [])}
              />
            </Campo>
            <Campo etiqueta="Dominio" htmlFor="registro-dominio" error={errores.dominio}>
              <Input
                id="registro-dominio"
                autoComplete="off"
                value={grupo.dominio}
                aria-invalid={!!errores.dominio || undefined}
                onChange={(e) => alCambiarGrupo({ dominio: e.target.value })}
              />
            </Campo>
          </>
        )}
      </div>

      {empresa && (
        <div className="flex flex-col items-start gap-1.5 rounded-lg bg-muted p-3 text-sm">
          <Modalidad alquiler={externa} />
          <p className="text-pretty">
            {externa
              ? 'No es del holding: el equipo se registra como alquilado.'
              : 'Es del holding: el equipo se registra como comprado.'}
          </p>
          {aviso ? (
            <p role="alert" className="text-pretty text-destructive">
              {aviso}
            </p>
          ) : (
            etiqueta && (
              <p className="text-muted-foreground">
                {unico ? 'La etiqueta será' : 'La primera etiqueta será'}{' '}
                <span className="font-mono font-medium text-foreground">{etiqueta}</span>
              </p>
            )
          )}
        </div>
      )}
    </>
  )
}

/** Buscar el modelo: sin escribir nada salen los que más hay */
function ElegirModelo({
  opciones,
  error,
  alElegir,
  alCrear,
}: {
  opciones: OpcionesEquipo
  error?: string
  alElegir: (modeloId: string) => void
  alCrear: () => void
}) {
  const { puede } = useSesion()
  const [buscado, setBuscado] = useState('')
  const facetas = useQuery({
    queryKey: ['equipos', 'facetas', {}],
    queryFn: () => api.get<FacetasEquipo>(`${API_EQUIPOS}/facetas`),
  })
  const cuantos = (id: number) => facetas.data?.modelos[String(id)] ?? 0
  const nombreDe = (lista: { id: number; nombre: string }[], id: number | undefined) =>
    lista.find((x) => x.id === id)?.nombre ?? ''
  const encontrados = filtrar(
    opciones.modelos.map((m) => ({
      m,
      fabricante: nombreDe(opciones.fabricantes, m.fabricanteId),
      tipo: nombreDe(opciones.tiposActivo, m.tipoActivoId),
    })),
    (x) => `${x.fabricante} ${x.m.nombre} ${x.tipo}`,
    buscado,
  ).sort((a, b) => cuantos(b.m.id) - cuantos(a.m.id))

  return (
    <>
      <Campo etiqueta="Modelo" htmlFor="registro-modelo" error={error}>
        <InputGroup>
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            id="registro-modelo"
            type="search"
            autoComplete="off"
            placeholder="ThinkPad, Honor, impresora…"
            value={buscado}
            onChange={(e) => setBuscado(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (buscado.trim() && encontrados[0]) alElegir(String(encontrados[0].m.id))
              }
            }}
          />
        </InputGroup>
      </Campo>
      {encontrados.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">
            {!buscado.trim()
              ? 'Los que más hay'
              : encontrados.length > A_LA_VISTA
                ? `${encontrados.length} coinciden: escribe un poco más`
                : 'Coinciden'}
          </p>
          <ul className="divide-y overflow-hidden rounded-lg border">
            {encontrados.slice(0, A_LA_VISTA).map(({ m, fabricante, tipo }) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => alElegir(String(m.id))}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted"
                >
                  <FotoDeModelo modelo={m} tipo={tipo} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium wrap-anywhere">{m.nombre}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[fabricante, tipo].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  {cuantos(m.id) > 0 && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {cuantos(m.id)} registrados
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Ningún modelo coincide.</p>
      )}
      {puede('inventario.modelos.crear') && (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={alCrear}>
          <Plus aria-hidden />
          Crear un modelo
        </Button>
      )}
    </>
  )
}
