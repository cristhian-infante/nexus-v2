import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { Copy, Download, ImageUp, Mail, Pencil } from 'lucide-react'
import { Encabezado } from '@/diseno/encabezado'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Buscador } from '@/compartido/bandeja'
import { BuscarPersona, type PersonaEncontrada } from '@/compartido/buscar-persona'
import { useGuardar } from '@/compartido/guardar'
import { Campo } from '@/compartido/panel'
import { usePantallaAncha } from '@/compartido/pantalla'
import { Seleccion } from '@/compartido/seleccion'
import { cn } from '@/lib/utils'
import { filtrar } from '@/modulos/inventario/calidad/modelo'
import { Marca } from '@/modulos/inventario/software/piezas'
import { api, ErrorApi } from '@/nucleo/api'
import { useTituloDePantalla } from '@/nucleo/camino'
import { fecha } from '@/nucleo/formato'
import { EditorDePlantilla } from './editor'
import {
  API_FIRMAS,
  DATOS_DE_LA_FIRMA,
  datoDeSiempre,
  datosParaDibujar,
  consultaPlantilla,
  SIN_ESCRIBIR,
  type BusquedaFirmas,
  type ClaveDeAjuste,
  type EmpresaConPlantilla,
  type FirmaDePersona,
  type PlantillaFirma,
} from './firma'
import { copiarFirma, descargarFirma, LienzoDeFirma, useFondo } from './lienzo'

const ruta = getRouteApi('/con-sesion/operaciones/firmas-correo')

const estadoDe = (e: EmpresaConPlantilla) =>
  !e.tieneFondo
    ? { titulo: 'Sin plantilla', tono: 'neutro' as const }
    : e.campos === 0
      ? { titulo: 'Sin datos', tono: 'pronto' as const }
      : { titulo: 'Lista', tono: 'bien' as const }

/** Operaciones › Firmas de correo: la plantilla de cada empresa y, con ella, la firma de quien sea */
export function FirmasDeCorreo() {
  useTituloDePantalla('Firmas de correo')
  const busqueda = ruta.useSearch() as BusquedaFirmas
  const navigate = ruta.useNavigate()
  const ancha = usePantallaAncha()
  const buscador = useRef<HTMLInputElement>(null)
  const [buscado, setBuscado] = useState('')
  const [editando, setEditando] = useState<number | null>(null)
  const lista = useQuery({
    queryKey: ['firmas', 'empresas'],
    queryFn: () => api.get<EmpresaConPlantilla[]>(`${API_FIRMAS}/plantillas`),
  })
  const empresas = lista.data ?? []
  // Las que ya tienen plantilla, primero
  const ordenadas = [...empresas].sort((a, b) => Number(b.tieneFondo) - Number(a.tieneFondo))
  const elegida = empresas.find((e) => e.empresaId === busqueda.empresa) ?? ordenadas[0]
  const abrir = (empresa: number) => void navigate({ search: { empresa }, resetScroll: false })

  return (
    <div className="grid gap-3 lg:h-[calc(100dvh-var(--alto-armazon))] lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
      <Encabezado titulo="Firmas de correo" />
      <section
        aria-label="Empresas"
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        <div className="flex flex-col gap-2 border-b p-3">
          {ancha ? (
            <div className="[&>*]:sm:w-full">
              <Buscador
                ref={buscador}
                etiqueta="Buscar empresa"
                ejemplo="Empresa"
                valor={buscado}
                alCambiar={setBuscado}
              />
            </div>
          ) : (
            elegida && (
              <Seleccion
                id="firma-empresa"
                aria-label="Empresa"
                valor={String(elegida.empresaId)}
                alCambiar={(id) => abrir(Number(id))}
                opciones={ordenadas.map((e) => ({
                  valor: String(e.empresaId),
                  titulo: `${e.empresa} · ${estadoDe(e).titulo}`,
                }))}
              />
            )
          )}
        </div>
        {lista.isError ? (
          <p role="alert" className="p-4 text-sm text-muted-foreground">
            {ErrorApi.desde(lista.error).message}
          </p>
        ) : !lista.data ? (
          <div className="flex flex-col gap-1 p-3">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : (
          ancha && (
            <ul className="relative min-h-0 flex-1 divide-y overflow-y-auto">
              {filtrar(ordenadas, (e) => e.empresa, buscado).map((e) => (
                <li key={e.empresaId}>
                  <button
                    type="button"
                    aria-current={e === elegida ? 'true' : undefined}
                    onClick={() => abrir(e.empresaId)}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                      e === elegida ? 'bg-accent' : 'hover:bg-muted/60',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{e.empresa}</span>
                      {e.actualizadoEn && (
                        <span className="block text-xs text-muted-foreground">
                          Actualizada el {fecha(e.actualizadoEn)}
                        </span>
                      )}
                    </span>
                    <Marca tono={estadoDe(e).tono}>{estadoDe(e).titulo}</Marca>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
      </section>

      <section
        aria-label={elegida?.empresa ?? 'Firma'}
        className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card"
      >
        {elegida &&
          (elegida.tieneFondo ? (
            <FirmaDeEmpresa
              key={elegida.empresaId}
              empresa={elegida}
              alEditar={() => setEditando(elegida.empresaId)}
              alIr={abrir}
            />
          ) : (
            <SinPlantilla
              key={elegida.empresaId}
              empresa={elegida}
              conPlantilla={empresas.filter((e) => e.tieneFondo)}
              alListo={() => setEditando(elegida.empresaId)}
            />
          ))}
      </section>
      <EditorDePlantilla
        key={editando ?? 'cerrado'}
        empresaId={editando}
        alCerrar={() => setEditando(null)}
      />
    </div>
  )
}

/** Empezar una plantilla: subir su fondo o partir de la de otra empresa */
function SinPlantilla({
  empresa,
  conPlantilla,
  alListo,
}: {
  empresa: EmpresaConPlantilla
  conPlantilla: EmpresaConPlantilla[]
  alListo: () => void
}) {
  const entrada = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const [origen, setOrigen] = useState('')
  const { guardando, errores, setErrores, guardar } = useGuardar('firmas', 'mi-firma')

  const empezar = async (pedido: () => Promise<PlantillaFirma>, aviso: string) => {
    const listo = await guardar(pedido, aviso)
    if (!listo) return
    queryClient.setQueryData(['firmas', 'plantilla', empresa.empresaId], listo.respuesta)
    alListo()
  }
  const subir = (archivo: File) => {
    const envio = new FormData()
    envio.append('fondo', archivo)
    void empezar(
      () => api.post(`${API_FIRMAS}/plantillas/${empresa.empresaId}/fondo`, envio),
      'Fondo subido: ahora ubica los datos.',
    )
  }
  const copiar = () => {
    if (!origen) {
      setErrores({ desdeEmpresaId: 'Elige de qué empresa.' })
      return
    }
    void empezar(
      () =>
        api.post(`${API_FIRMAS}/plantillas/${empresa.empresaId}/copiar`, {
          desdeEmpresaId: Number(origen),
        }),
      'Plantilla copiada: cámbiale el fondo y las direcciones.',
    )
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <div className="text-center">
        <Mail className="mx-auto size-7 text-muted-foreground" aria-hidden />
        <h2 className="mt-2 text-lg font-semibold text-balance">{empresa.empresa}</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          Todavía no tiene plantilla, así que su gente no tiene firma.
        </p>
      </div>
      <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <h3 className="text-sm font-medium">Subir su fondo</h3>
          <p className="flex-1 text-sm text-pretty text-muted-foreground">
            La imagen con el logo y lo fijo, en PNG o JPG de hasta 5 MB.
          </p>
          {errores.fondo && <p className="text-sm text-destructive">{errores.fondo}</p>}
          <Button disabled={guardando} onClick={() => entrada.current?.click()}>
            <ImageUp aria-hidden />
            Subir fondo
          </Button>
          <input
            ref={entrada}
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            aria-label="Elegir el fondo"
            onChange={(e) => {
              const archivo = e.target.files?.[0]
              e.target.value = ''
              if (archivo) subir(archivo)
            }}
          />
        </div>
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <h3 className="text-sm font-medium">Copiar de otra empresa</h3>
          <p className="flex-1 text-sm text-pretty text-muted-foreground">
            Trae su fondo, sus letras y dónde va cada dato; luego cambias lo que haga falta.
          </p>
          <Campo etiqueta="Copiar de" htmlFor="firma-origen" error={errores.desdeEmpresaId}>
            <Seleccion
              id="firma-origen"
              placeholder="Empresa con plantilla"
              valor={origen}
              alCambiar={setOrigen}
              opciones={conPlantilla.map((e) => ({
                valor: String(e.empresaId),
                titulo: e.empresa,
              }))}
            />
          </Campo>
          <Button variant="outline" disabled={guardando || !conPlantilla.length} onClick={copiar}>
            <Copy aria-hidden />
            Copiar plantilla
          </Button>
        </div>
      </div>
    </div>
  )
}

/** La firma con la plantilla de la empresa: con los datos de una persona o escritos a mano */
function FirmaDeEmpresa({
  empresa,
  alEditar,
  alIr,
}: {
  empresa: EmpresaConPlantilla
  alEditar: () => void
  alIr: (empresaId: number) => void
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const [persona, setPersona] = useState<PersonaEncontrada | null>(null)
  // Lo que se cambió en el formulario; lo demás sale de lo ya ajustado para la persona
  const [escrito, setEscrito] = useState<Partial<Record<ClaveDeAjuste, string>>>({})
  const [textos, setTextos] = useState<Record<string, string>>({})
  const consulta = useQuery(consultaPlantilla(empresa.empresaId))
  const plantilla = consulta.data
  const fondo = useFondo(plantilla)
  const dePersona = useQuery({
    queryKey: ['firmas', 'persona', persona?.id],
    queryFn: () => api.get<FirmaDePersona>(`${API_FIRMAS}/personas/${persona!.id}`),
    enabled: !!persona,
  })
  const { guardando, errores, setErrores, guardar } = useGuardar('firmas', 'mi-firma')

  const p = persona ? dePersona.data : undefined
  const ajustes = Object.fromEntries(
    DATOS_DE_LA_FIRMA.map(({ clave }) => [clave, p?.ajustes[clave] ?? '']),
  ) as typeof SIN_ESCRIBIR
  const valores = { ...ajustes, ...escrito }
  const datos = datosParaDibujar(valores, p?.originales ?? null)
  const deOtra = p && p.originales.empresaId !== empresa.empresaId ? p.originales : null
  const cambiado = DATOS_DE_LA_FIRMA.some(
    ({ clave }) => valores[clave].trim() !== ajustes[clave].trim(),
  )

  const campos = (plantilla?.campos ?? []).map((c) =>
    c.tipo === 'texto' && textos[c.id] !== undefined ? { ...c, texto: textos[c.id] } : c,
  )
  const usados = DATOS_DE_LA_FIRMA.filter(({ clave }) => campos.some((c) => c.tipo === clave))
  const fijos = (plantilla?.campos ?? []).filter((c) => c.tipo === 'texto')

  const elegir = (nueva: PersonaEncontrada | null) => {
    setPersona(nueva)
    setEscrito({})
    setErrores({})
  }
  const guardarAjustes = async () => {
    if (!persona) return
    const listo = await guardar(
      () => api.put<FirmaDePersona>(`${API_FIRMAS}/personas/${persona.id}`, valores),
      `La firma de ${persona.nombre} quedó con estos datos.`,
    )
    if (listo) setEscrito({})
  }

  return (
    <>
      <header className="flex flex-wrap items-center gap-2 border-b p-4">
        <h2 className="min-w-0 flex-1 basis-52 text-lg font-semibold tracking-tight text-balance">
          {empresa.empresa}
        </h2>
        <Button variant="outline" size="sm" onClick={alEditar}>
          <Pencil aria-hidden />
          Editar plantilla
        </Button>
      </header>
      <div className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        {consulta.isError || fondo.isError ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {ErrorApi.desde(consulta.error ?? fondo.error).message}
          </p>
        ) : !plantilla || !fondo.data ? (
          <Skeleton className="h-44 w-full max-w-xl" />
        ) : (
          <>
            <div>
              <div
                className="overflow-hidden rounded-lg border bg-white"
                style={{ maxWidth: Math.max(plantilla.anchoFinal ?? 540, 540) }}
              >
                <LienzoDeFirma
                  ref={lienzo}
                  fondo={fondo.data}
                  campos={campos}
                  datos={datos}
                  ubicaciones={plantilla.ubicaciones}
                  limiteTexto={plantilla.limiteTexto}
                  titulo={persona ? `Firma de ${persona.nombre}` : 'Vista previa de la firma'}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  disabled={!datos}
                  onClick={() => void copiarFirma(lienzo.current, plantilla.anchoFinal)}
                >
                  <Copy aria-hidden />
                  Copiar imagen
                </Button>
                <Button
                  variant="outline"
                  disabled={!datos}
                  onClick={() => void descargarFirma(lienzo.current, datos, plantilla.anchoFinal)}
                >
                  <Download aria-hidden />
                  Descargar
                </Button>
                {!datos && (
                  <p className="text-sm text-muted-foreground">
                    {plantilla.campos.length
                      ? 'Elige a una persona o escribe sus datos.'
                      : 'Falta ubicar los datos: edita la plantilla.'}
                  </p>
                )}
              </div>
            </div>

            <form
              noValidate
              className="flex max-w-3xl flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                if (cambiado && p && !deOtra) void guardarAjustes()
              }}
            >
              <Campo
                etiqueta="Persona"
                htmlFor={persona ? undefined : 'firma-persona'}
                ayuda={
                  persona
                    ? undefined
                    : 'Sin elegir a nadie también sirve: escribe los datos y copia la imagen (no se guarda).'
                }
              >
                <BuscarPersona id="firma-persona" elegida={persona} alElegir={elegir} />
              </Campo>
              {dePersona.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {ErrorApi.desde(dePersona.error).message}
                </p>
              )}
              {deOtra && (
                <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-pretty text-amber-900 dark:text-amber-200">
                  Es de {deOtra.empresa ?? 'otra empresa'}: con esta plantilla solo puedes copiar o
                  descargar la imagen.{' '}
                  {deOtra.empresaId && (
                    <button
                      type="button"
                      className="font-medium underline"
                      onClick={() => alIr(deOtra.empresaId!)}
                    >
                      Ir a su empresa
                    </button>
                  )}
                </p>
              )}
              {plantilla.ubicaciones.length > 0 && (!persona || deOtra) && (
                <Campo etiqueta="Usar los datos de la sede" htmlFor="firma-sede">
                  <Seleccion
                    id="firma-sede"
                    placeholder="Dirección, teléfono y web"
                    valor=""
                    alCambiar={(id) => {
                      const u = plantilla.ubicaciones.find((x) => x.id === id)
                      if (u) {
                        setEscrito({
                          ...escrito,
                          direccion: u.direccion ?? '',
                          telefono: u.telefono ?? '',
                          web: u.web ?? '',
                        })
                      }
                    }}
                    opciones={plantilla.ubicaciones.map((u) => ({
                      valor: u.id,
                      titulo: (u.direccion || u.telefono || u.web || '—').split('\n')[0],
                    }))}
                  />
                </Campo>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {usados.map(({ clave, nombre, ejemplo }) => {
                  const Entrada = clave === 'direccion' ? Textarea : Input
                  return (
                    <Campo
                      key={clave}
                      etiqueta={nombre}
                      htmlFor={`firma-${clave}`}
                      error={errores[clave]}
                      className={clave === 'direccion' ? 'sm:col-span-2' : undefined}
                    >
                      <Entrada
                        id={`firma-${clave}`}
                        autoComplete="off"
                        placeholder={
                          p
                            ? datoDeSiempre(clave, p.originales, plantilla.ubicaciones) ||
                              'Sin dato'
                            : ejemplo
                        }
                        value={valores[clave]}
                        aria-invalid={!!errores[clave] || undefined}
                        onChange={(e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) =>
                          setEscrito({ ...escrito, [clave]: e.target.value })
                        }
                      />
                    </Campo>
                  )
                })}
                {fijos.map((c) => (
                  <Campo
                    key={c.id}
                    etiqueta="Texto fijo"
                    htmlFor={`firma-texto-${c.id}`}
                    ayuda="El cambio vale solo para esta imagen."
                  >
                    <Input
                      id={`firma-texto-${c.id}`}
                      value={textos[c.id] ?? c.texto ?? ''}
                      onChange={(e) => setTextos({ ...textos, [c.id]: e.target.value })}
                    />
                  </Campo>
                ))}
              </div>
              {p && !deOtra && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" disabled={guardando || !cambiado}>
                    {guardando ? 'Guardando…' : 'Guardar para esta persona'}
                  </Button>
                  <p className="min-w-0 flex-1 basis-60 text-xs text-pretty text-muted-foreground">
                    Cambia solo su firma, no sus datos ni la plantilla. Un campo vacío usa el dato
                    de siempre, en gris.
                  </p>
                </div>
              )}
            </form>
          </>
        )}
      </div>
    </>
  )
}
