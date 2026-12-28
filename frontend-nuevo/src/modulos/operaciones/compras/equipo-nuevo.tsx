import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScanLine } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { EntradaDeRed } from '@/compartido/entrada-de-red'
import { Campo } from '@/compartido/panel'
import { imeiCuadra } from '@/compartido/red'
import { API_EQUIPOS, type OpcionesEquipo } from '@/modulos/inventario/equipos/modelo'
import { CamaraDeCodigos } from '@/modulos/inventario/equipos/registro/camara-de-codigos'
import {
  categoriaDe,
  etiquetaMas,
  faltaEnGrupo,
  grupoNuevo,
  grupoParaEnviar,
  leerCodigo,
  segundoCodigo,
  type Grupo,
} from '@/modulos/inventario/equipos/registro/modelo'
import { PasoModelo } from '@/modulos/inventario/equipos/registro/paso-modelo'
import { api, ErrorApi } from '@/nucleo/api'
import { compraVacia } from './compra-de-equipos'
import type { BorradorDeEquipo, EquipoPorCrear, ItemEnFormulario } from './modelo'

const esImei = (serie: string) => /^\d{15}$/.test(serie)

export const useOpcionesDeEquipo = (activa: boolean) =>
  useQuery({
    queryKey: ['equipos', 'opciones'],
    queryFn: () => api.get<OpcionesEquipo>(`${API_EQUIPOS}/opciones`),
    staleTime: 5 * 60_000,
    enabled: activa,
  })

/** Uno más: vacío, o con el modelo, el color, la empresa y la sede de otro que llegó en la misma compra */
export const borradorDeEquipo = (
  serie: string,
  opciones: OpcionesEquipo,
  igualA?: EquipoPorCrear,
): BorradorDeEquipo => ({
  id: null,
  serie,
  segundo: '',
  empresaId: igualA?.borrador.empresaId ?? '',
  sedeId: igualA?.borrador.sedeId ?? '',
  grupo: igualA?.borrador.grupo ?? grupoNuevo(opciones),
})

/** ¿"Igual que el anterior" sirve para este código? Un IMEI no es de una laptop, ni una serie de un celular */
export const sirveDeModelo = (serie: string, otro: EquipoPorCrear) =>
  esImei(serie) === esImei(otro.codigos.serie)

/** El equipo que no estaba registrado: se llena aquí y se crea al guardar la compra */
export function FormularioDeEquipoNuevo({
  borrador,
  alquiler,
  items,
  alCambiar,
  alAgregar,
  alCancelar,
  alCrearModelo,
}: {
  borrador: BorradorDeEquipo
  alquiler: boolean
  items: ItemEnFormulario[]
  alCambiar: (cambios: Partial<BorradorDeEquipo>) => void
  alAgregar: (equipo: EquipoPorCrear, descripcion: string) => void
  alCancelar: () => void
  alCrearModelo: () => void
}) {
  const opciones = useOpcionesDeEquipo(true)
  if (opciones.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {ErrorApi.desde(opciones.error).message}
      </p>
    )
  }
  if (!opciones.data) return <Skeleton className="h-60 w-full" />
  return (
    <Llenado
      opciones={opciones.data}
      {...{ borrador, alquiler, items, alCambiar, alAgregar, alCancelar, alCrearModelo }}
    />
  )
}

function Llenado({
  borrador: b,
  alquiler,
  items,
  opciones,
  alCambiar,
  alAgregar,
  alCancelar,
  alCrearModelo,
}: React.ComponentProps<typeof FormularioDeEquipoNuevo> & { opciones: OpcionesEquipo }) {
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [conCamara, setConCamara] = useState(false)
  useEffect(() => {
    // Lo primero que falta: el modelo o, si ya viene puesto, el segundo código
    const campo =
      document.getElementById('registro-modelo') ?? document.getElementById('nuevo-segundo')
    campo?.focus()
  }, [])

  const serie = b.serie.trim()
  const modelo = opciones.modelos.find((m) => String(m.id) === b.grupo.modeloId)
  const nombreDe = (lista: { id: number; nombre: string }[], id?: number) =>
    lista.find((x) => x.id === id)?.nombre
  // Una tableta sin chip no tiene IMEI: va con su serie, que lleva letras
  const base = categoriaDe(b.grupo, opciones)
  const categoria = base === 'MOVIL' && /\D/.test(serie) ? 'PERIFERICO' : base
  const segundo = segundoCodigo(categoria)
  const moviles = opciones.modelos.filter(
    (m) => opciones.tiposActivo.find((t) => t.id === m.tipoActivoId)?.categoria === 'MOVIL',
  )
  // Lo del holding se compra; lo de una externa se alquila
  const empresas = opciones.empresas.filter((e) => (e.perteneceHolding === false) === alquiler)
  const otros = items.filter((i) => i.nuevo && i.equipoId !== b.id)

  const siguiente = useQuery({
    queryKey: ['equipos', 'siguiente-etiqueta', b.empresaId, String(modelo?.tipoActivoId ?? '')],
    queryFn: () =>
      api.get<{ etiqueta: string | null; aviso: string | null }>(
        `${API_EQUIPOS}/siguiente-etiqueta`,
        { empresaId: b.empresaId, tipoActivoId: modelo?.tipoActivoId },
      ),
    enabled: !!b.empresaId && !!modelo?.tipoActivoId,
  })
  // Los nuevos de esta compra que van antes toman primero su etiqueta
  const lugar = b.id === null ? items.length : items.findIndex((i) => i.equipoId === b.id)
  const antes = items
    .slice(0, lugar)
    .filter(
      (i) =>
        i.nuevo?.lote.tipoActivoId === modelo?.tipoActivoId && String(i.empresaId) === b.empresaId,
    ).length

  const cambiar = (cambios: Partial<BorradorDeEquipo>) => {
    setErrores({})
    alCambiar(cambios)
  }
  const cambiarGrupo = (cambios: Partial<Grupo>) =>
    cambiar({
      grupo: { ...b.grupo, ...cambios },
      // El segundo código era del otro tipo de equipo
      ...('modeloId' in cambios && { segundo: '' }),
    })

  const agregar = () => {
    // Al pasar de Compra a Alquiler, la empresa elegida deja de servir
    const empresaId = empresas.some((e) => String(e.id) === b.empresaId) ? b.empresaId : ''
    const faltan = faltaEnGrupo(b.grupo, { empresaId, sedeId: b.sedeId }, opciones)
    const suyos = otros.map((i) => i.nuevo!.codigos)
    const primero = leerCodigo(serie, '', segundo ? categoria : 'PERIFERICO', suyos)
    if ('error' in primero) faltan.serie = primero.error
    let codigos = { serie, macWifi: '', macEthernet: '', imei2: '' }
    if (segundo && !(segundo === 'imei' && !b.segundo)) {
      const leido = leerCodigo(b.segundo, serie, categoria, suyos)
      if ('error' in leido) faltan.segundo = leido.error
      else if ('equipo' in leido) codigos = leido.equipo
    }
    setErrores(faltan)
    if (Object.keys(faltan).length) {
      toast.error('Revisa los datos marcados.')
      return
    }
    // Falta la abreviatura de la empresa o del tipo: el aviso ya está a la vista
    if (siguiente.data?.aviso) return
    const grupo = { ...b.grupo, equipos: [], serieEnEspera: '' }
    alAgregar(
      {
        borrador: { ...b, serie, grupo },
        codigos,
        lote: grupoParaEnviar({ ...grupo, equipos: [codigos] }, b, opciones),
      },
      // Como la describe el buscador de equipos: con otro igual, toma su precio
      `${[nombreDe(opciones.fabricantes, modelo?.fabricanteId), modelo?.nombre].filter(Boolean).join(' ')} (${nombreDe(opciones.tiposActivo, modelo?.tipoActivoId) ?? ''})`,
    )
  }

  return (
    <section
      aria-label="Equipo nuevo"
      className="flex flex-col gap-3 rounded-xl border bg-background p-3"
      onKeyDown={(e) => {
        // Enter agrega el equipo: no guarda la compra a medio llenar
        if (e.key !== 'Enter' || e.defaultPrevented || !(e.target instanceof HTMLInputElement))
          return
        e.preventDefault()
        agregar()
      }}
    >
      <div>
        <h4 className="text-sm font-medium">
          {b.id === null ? 'Registrar un equipo' : 'Corregir el equipo'}
        </h4>
        <p className="text-sm text-pretty text-muted-foreground">
          Se crea al guardar {alquiler ? 'el alquiler' : 'la compra'}.
        </p>
      </div>
      <Campo
        etiqueta={categoria === 'MOVIL' || (!modelo && esImei(serie)) ? 'IMEI 1' : 'N.º de serie'}
        htmlFor="nuevo-serie"
        error={errores.serie}
        ayuda={
          esImei(serie) && (base === 'MOVIL' || !modelo) && !imeiCuadra(serie)
            ? 'No parece un IMEI real: revisa si hay un número cambiado.'
            : undefined
        }
      >
        <Input
          id="nuevo-serie"
          className="font-mono"
          autoComplete="off"
          spellCheck={false}
          value={b.serie}
          aria-invalid={!!errores.serie || undefined}
          onChange={(e) => cambiar({ serie: e.target.value })}
        />
      </Campo>
      <PasoModelo
        borrador={{
          paso: 1,
          empresaId: b.empresaId,
          sedeId: b.sedeId,
          actual: 0,
          grupos: [b.grupo],
          compra: compraVacia(),
        }}
        grupo={b.grupo}
        opciones={{
          ...opciones,
          // Con un IMEI solo puede ser un celular o una tableta
          modelos: !modelo && esImei(serie) && moviles.length ? moviles : opciones.modelos,
          empresas,
        }}
        etiqueta={siguiente.data?.etiqueta ? etiquetaMas(siguiente.data.etiqueta, antes) : null}
        aviso={siguiente.data?.aviso ?? null}
        unico
        errores={errores}
        alCambiar={({ empresaId, sedeId }) =>
          cambiar({
            ...(empresaId !== undefined && { empresaId }),
            ...(sedeId !== undefined && { sedeId }),
          })
        }
        alCambiarGrupo={cambiarGrupo}
        alCrearModelo={alCrearModelo}
      />
      {modelo && segundo && (
        <Campo
          etiqueta={segundo === 'imei' ? 'IMEI 2 (opcional)' : 'MAC WiFi'}
          htmlFor="nuevo-segundo"
          error={errores.segundo}
        >
          <div className="flex gap-2">
            <EntradaDeRed
              tipo={segundo}
              id="nuevo-segundo"
              className="flex-1"
              autoCapitalize="characters"
              value={b.segundo}
              aria-invalid={!!errores.segundo || undefined}
              alCambiar={(valor) => cambiar({ segundo: valor })}
            />
            <BotonDeCamara abierta={conCamara} alAlternar={() => setConCamara(!conCamara)} />
          </div>
        </Campo>
      )}
      {conCamara && segundo && (
        <CamaraDeCodigos
          pide={segundo === 'imei' ? 'IMEI 2' : 'MAC WiFi'}
          alElegir={(codigo) => {
            const leido = leerCodigo(codigo, serie, categoria, [])
            if ('equipo' in leido) {
              cambiar({ segundo: leido.equipo.imei2 || leido.equipo.macWifi })
              setConCamara(false)
            } else if ('error' in leido) {
              setErrores({ segundo: leido.error })
            }
          }}
        />
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={alCancelar}>
          Cancelar
        </Button>
        <Button type="button" onClick={agregar}>
          {b.id === null ? 'Agregar a la compra' : 'Guardar equipo'}
        </Button>
      </div>
    </section>
  )
}

/** En el celular: leer el código con la cámara */
export const BotonDeCamara = ({
  abierta,
  alAlternar,
}: {
  abierta: boolean
  alAlternar: () => void
}) => (
  <Button
    type="button"
    variant="outline"
    size="icon"
    className="shrink-0 text-primary md:hidden"
    aria-label={abierta ? 'Cerrar la cámara' : 'Escanear con la cámara'}
    aria-pressed={abierta}
    onClick={alAlternar}
  >
    <ScanLine aria-hidden />
  </Button>
)
