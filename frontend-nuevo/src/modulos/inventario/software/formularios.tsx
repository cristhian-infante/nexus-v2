import { useRef, useState } from 'react'
import { ChevronDown, ImageUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useConfirmar } from '@/compartido/confirmar'
import { Campo, FormularioDePanel } from '@/compartido/panel'
import { Seleccion } from '@/compartido/seleccion'
import { api } from '@/nucleo/api'
import { useSesion } from '@/nucleo/sesion'
import { useGuardarSoftware } from './guardar'
import {
  API_LICENCIAS,
  API_PROGRAMAS,
  apiDe,
  ARQUITECTURAS,
  datosDePrograma,
  FICHA_TECNICA,
  TIPOS,
  TIPOS_LICENCIA,
  type CampoDeTexto,
  type FichaPrograma,
  type Licencia,
  type Programa,
  type TipoPrograma,
} from './modelo'
import { IconoDePrograma } from './piezas'

function Botones({
  guardando,
  texto,
  alCancelar,
}: {
  guardando: boolean
  texto: string
  alCancelar: () => void
}) {
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="flex-1"
        onClick={alCancelar}
        disabled={guardando}
      >
        Cancelar
      </Button>
      <Button type="submit" className="flex-1" disabled={guardando}>
        {guardando ? 'Guardando…' : texto}
      </Button>
    </>
  )
}

const sinVacios = <T extends Record<string, string>>(datos: T) =>
  Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, v.trim() || null])) as Record<
    keyof T,
    string | null
  >

/** Registrar o corregir una licencia del programa. Al guardar, el servidor reparte los puestos libres. */
export function FormularioLicencia({
  programa,
  licencia,
  alTerminar,
}: {
  programa: FichaPrograma
  licencia: Licencia | null
  alTerminar: () => void
}) {
  const { guardando, errores, setErrores, guardar } = useGuardarSoftware()
  const [d, setD] = useState({
    tipoLicencia: licencia?.tipoLicencia ?? 'suscripcion',
    puestos: String(licencia?.cantidadPuestos ?? (programa.instalaciones || '')),
    fechaInicio: licencia?.fechaInicio ?? '',
    fechaVencimiento: licencia?.fechaVencimiento ?? '',
    fechaAdquisicion: licencia?.fechaAdquisicion ?? '',
    proveedor: licencia?.proveedor ?? '',
    numeroDocumento: licencia?.numeroDocumento ?? '',
    documentoUrl: licencia?.documentoUrl ?? '',
    costo: licencia?.costo != null ? String(licencia.costo) : '',
    moneda: licencia?.moneda ?? 'USD',
    clave: '',
    observaciones: licencia?.observaciones ?? '',
  })
  const poner = (cambios: Partial<typeof d>) => setD({ ...d, ...cambios })
  const texto = (campo: keyof typeof d) => ({
    id: `licencia-${campo}`,
    value: d[campo],
    'aria-invalid': !!errores[campo] || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      poner({ [campo]: e.target.value }),
  })

  const enviar = async () => {
    const puestos = Number(d.puestos)
    const faltan: Record<string, string> = {}
    if (!Number.isInteger(puestos) || puestos < 1)
      faltan.cantidadPuestos = 'Escribe para cuántos equipos alcanza.'
    if (d.tipoLicencia === 'suscripcion' && !d.fechaVencimiento)
      faltan.fechaVencimiento = 'Una suscripción necesita la fecha en que vence.'
    if (Object.keys(faltan).length) {
      setErrores(faltan)
      return
    }
    const { puestos: _, costo, moneda, ...resto } = d
    const datos = {
      ...sinVacios(resto),
      softwareId: programa.id,
      cantidadPuestos: puestos,
      costo: costo ? Number(costo) : null,
      moneda: costo ? moneda : null,
      estado: licencia?.estado ?? true,
    }
    const listo = await guardar(
      () =>
        licencia
          ? api.put<Licencia>(`${API_LICENCIAS}/${licencia.id}`, datos)
          : api.post<Licencia>(API_LICENCIAS, datos),
      (l) =>
        l.estado
          ? `Licencia guardada: ${l.enUso} de ${l.cantidadPuestos} puestos en uso.`
          : 'Licencia guardada.',
    )
    if (listo) alTerminar()
  }

  return (
    <FormularioDePanel
      titulo={licencia ? 'Editar la licencia' : 'Registrar licencia'}
      descripcion={`Para ${programa.nombreMostrar}, instalado en ${programa.instalaciones} ${programa.instalaciones === 1 ? 'equipo' : 'equipos'}. Los puestos libres se reparten solos entre los que no tienen licencia.`}
      alEnviar={() => void enviar()}
      pie={<Botones guardando={guardando} texto="Guardar licencia" alCancelar={alTerminar} />}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Tipo" htmlFor="licencia-tipo" error={errores.tipoLicencia}>
          <Seleccion
            id="licencia-tipo"
            valor={d.tipoLicencia}
            alCambiar={(tipoLicencia) => poner({ tipoLicencia })}
            opciones={TIPOS_LICENCIA}
          />
        </Campo>
        <Campo etiqueta="Puestos" htmlFor="licencia-puestos" error={errores.cantidadPuestos}>
          <Input
            {...texto('puestos')}
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            aria-invalid={!!errores.cantidadPuestos || undefined}
          />
        </Campo>
        <Campo
          etiqueta="Empieza (opcional)"
          htmlFor="licencia-fechaInicio"
          error={errores.fechaInicio}
        >
          <Input {...texto('fechaInicio')} type="date" />
        </Campo>
        <Campo
          etiqueta={d.tipoLicencia === 'suscripcion' ? 'Vence' : 'Vence (opcional)'}
          htmlFor="licencia-fechaVencimiento"
          error={errores.fechaVencimiento}
        >
          <Input {...texto('fechaVencimiento')} type="date" />
        </Campo>
        <Campo
          etiqueta="Proveedor (opcional)"
          htmlFor="licencia-proveedor"
          error={errores.proveedor}
        >
          <Input {...texto('proveedor')} maxLength={150} />
        </Campo>
        <Campo
          etiqueta="Costo (opcional)"
          htmlFor="licencia-costo"
          error={errores.costo ?? errores.moneda}
        >
          <div className="flex gap-2">
            <Seleccion
              aria-label="Moneda"
              className="w-24"
              valor={d.moneda}
              alCambiar={(moneda) => poner({ moneda })}
              opciones={[
                { valor: 'USD', titulo: 'US$' },
                { valor: 'PEN', titulo: 'S/' },
              ]}
            />
            <Input {...texto('costo')} type="number" min={0} step="0.01" inputMode="decimal" />
          </div>
        </Campo>
        <Campo
          etiqueta="Factura o contrato (opcional)"
          htmlFor="licencia-numeroDocumento"
          error={errores.numeroDocumento}
        >
          <Input {...texto('numeroDocumento')} maxLength={50} />
        </Campo>
        <Campo
          etiqueta="Se compró el (opcional)"
          htmlFor="licencia-fechaAdquisicion"
          error={errores.fechaAdquisicion}
        >
          <Input {...texto('fechaAdquisicion')} type="date" />
        </Campo>
      </div>
      <Campo
        etiqueta="Enlace al documento (opcional)"
        htmlFor="licencia-documentoUrl"
        error={errores.documentoUrl}
      >
        <Input {...texto('documentoUrl')} type="url" placeholder="https://" />
      </Campo>
      <Campo
        etiqueta="Clave (opcional)"
        htmlFor="licencia-clave"
        error={errores.clave}
        ayuda={
          licencia?.tieneClave
            ? 'Ya tiene una guardada: déjalo vacío para conservarla.'
            : 'Se guarda cifrada y solo la ve quien tiene permiso.'
        }
      >
        <Input {...texto('clave')} autoComplete="off" spellCheck={false} className="font-mono" />
      </Campo>
      <Campo
        etiqueta="Notas (opcional)"
        htmlFor="licencia-observaciones"
        error={errores.observaciones}
      >
        <Textarea {...texto('observaciones')} rows={2} maxLength={2000} />
      </Campo>
    </FormularioDePanel>
  )
}

/** Registrar un programa o corregir sus datos */
export function FormularioPrograma({
  programa,
  alTerminar,
  alCrear,
}: {
  programa: Programa | null
  alTerminar: () => void
  alCrear?: (id: number) => void
}) {
  const { puede } = useSesion()
  const f = programa?.ficha
  const tipos = (Object.keys(TIPOS) as TipoPrograma[]).filter((t) => puede(`inventario.${t}.crear`))
  const [slug, setSlug] = useState<TipoPrograma>(programa?.slug ?? tipos[0])
  const [d, setD] = useState<Partial<Record<CampoDeTexto, string>>>(
    () =>
      Object.fromEntries(
        Object.entries(f ? datosDePrograma(f) : {}).filter(([, v]) => typeof v === 'string'),
      ) as Partial<Record<CampoDeTexto, string>>,
  )
  const [requiereLicencia, setRequiere] = useState(f?.requiereLicencia ?? false)
  const [esAntivirus, setAntivirus] = useState(f?.esAntivirus ?? false)
  const [conTecnica, setConTecnica] = useState(() => FICHA_TECNICA.some((c) => !!f?.[c.campo]))
  const { guardando, errores, setErrores, guardar } = useGuardarSoftware()
  const esApp = slug === 'aplicaciones'

  const texto = (campo: CampoDeTexto) => ({
    id: `programa-${campo}`,
    value: d[campo] ?? '',
    'aria-invalid': !!errores[campo] || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setD({ ...d, [campo]: e.target.value }),
  })

  const enviar = async () => {
    if (!d.nombre?.trim()) {
      setErrores({ nombre: 'Escribe el nombre.' })
      return
    }
    const datos = {
      ...sinVacios(d as Record<string, string>),
      requiereLicencia,
      esAntivirus,
      estado: f?.estado ?? true,
    }
    const listo = await guardar(
      () =>
        f
          ? api.put<FichaPrograma>(`${apiDe(slug)}/${f.id}`, datos)
          : api.post<FichaPrograma>(apiDe(slug), datos),
      (x) => `${x.nombreMostrar} guardado.`,
    )
    if (!listo) {
      // El error de un campo plegado no se vería
      setConTecnica(true)
      return
    }
    if (!f) alCrear?.(listo.respuesta.id)
    alTerminar()
  }

  return (
    <FormularioDePanel
      titulo={f ? `Editar ${f.nombreMostrar}` : 'Nuevo programa'}
      descripcion={f ? undefined : 'Después se puede elegir al registrar o editar un equipo.'}
      alEnviar={() => void enviar()}
      pie={<Botones guardando={guardando} texto="Guardar" alCancelar={alTerminar} />}
    >
      {programa?.slug === 'aplicaciones' && <ImagenDePrograma programa={programa} />}
      {!f && tipos.length > 1 && (
        <Campo etiqueta="Tipo" htmlFor="programa-tipo">
          <Seleccion
            id="programa-tipo"
            valor={slug}
            alCambiar={(v) => setSlug(v as TipoPrograma)}
            opciones={tipos.map((t) => ({ valor: t, titulo: TIPOS[t].uno }))}
          />
        </Campo>
      )}
      <Campo etiqueta="Nombre" htmlFor="programa-nombre" error={errores.nombre}>
        <Input {...texto('nombre')} maxLength={100} placeholder="Windows 11 Pro" />
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Versión (opcional)" htmlFor="programa-version" error={errores.version}>
          <Input {...texto('version')} maxLength={50} />
        </Campo>
        <Campo
          etiqueta="Arquitectura (opcional)"
          htmlFor="programa-arquitectura"
          error={errores.arquitectura}
        >
          <Seleccion
            id="programa-arquitectura"
            valor={d.arquitectura ?? ''}
            alCambiar={(arquitectura) => setD({ ...d, arquitectura })}
            opciones={[{ valor: '', titulo: 'Sin indicar' }, ...ARQUITECTURAS]}
          />
        </Campo>
      </div>
      <Campo
        etiqueta="Fabricante (opcional)"
        htmlFor="programa-fabricante"
        error={errores.fabricante}
      >
        <Input {...texto('fabricante')} maxLength={100} />
      </Campo>
      <Interruptor
        id="programa-requiere"
        titulo="Necesita licencia"
        detalle="Se avisa de los equipos que lo tienen sin licencia."
        valor={requiereLicencia}
        alCambiar={setRequiere}
      />
      {esApp && (
        <Interruptor
          id="programa-antivirus"
          titulo="Es un antivirus"
          valor={esAntivirus}
          alCambiar={setAntivirus}
        />
      )}
      <Campo
        etiqueta="Descripción (opcional)"
        htmlFor="programa-descripcion"
        error={errores.descripcion}
      >
        <Textarea {...texto('descripcion')} rows={2} maxLength={2000} />
      </Campo>
      {esApp && (
        <section className="rounded-lg border">
          <button
            type="button"
            aria-expanded={conTecnica}
            className="flex min-h-10 w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium"
            onClick={() => setConTecnica(!conTecnica)}
          >
            <span className="flex-1">
              Ficha técnica
              <span className="block text-xs font-normal text-muted-foreground">
                Para las aplicaciones que mantiene TI. Todo es opcional.
              </span>
            </span>
            <ChevronDown
              className={`size-4 transition-transform ${conTecnica ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
          {conTecnica && (
            <div className="grid gap-4 border-t p-3 sm:grid-cols-2">
              {FICHA_TECNICA.map((c) => (
                <Campo
                  key={c.campo}
                  etiqueta={c.titulo}
                  htmlFor={`programa-${c.campo}`}
                  error={errores[c.campo]}
                  className={c.campo === 'repositorioUrl' ? 'sm:col-span-2' : undefined}
                >
                  {c.opciones ? (
                    <Seleccion
                      id={`programa-${c.campo}`}
                      valor={d[c.campo] ?? ''}
                      alCambiar={(v) => setD({ ...d, [c.campo]: v })}
                      opciones={[{ valor: '', titulo: 'Sin indicar' }, ...c.opciones]}
                    />
                  ) : (
                    <Input
                      {...texto(c.campo)}
                      maxLength={c.campo === 'repositorioUrl' ? 255 : 150}
                      placeholder={c.campo === 'repositorioUrl' ? 'https://' : undefined}
                    />
                  )}
                </Campo>
              ))}
            </div>
          )}
        </section>
      )}
    </FormularioDePanel>
  )
}

function Interruptor({
  id,
  titulo,
  detalle,
  valor,
  alCambiar,
}: {
  id: string
  titulo: string
  detalle?: string
  valor: boolean
  alCambiar: (valor: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
      <Label htmlFor={id} className="block flex-1 cursor-pointer">
        {titulo}
        {detalle && (
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{detalle}</span>
        )}
      </Label>
      <Switch id={id} checked={valor} onCheckedChange={alCambiar} />
    </div>
  )
}

/** El logo de la aplicación (JPG, PNG o WEBP de hasta 2 MB): se guarda al elegirlo */
function ImagenDePrograma({ programa }: { programa: Programa }) {
  const archivo = useRef<HTMLInputElement>(null)
  const { guardando, errores, guardar } = useGuardarSoftware()
  const [confirmar, dialogo] = useConfirmar()
  // El panel recibe el programa de cuando se abrió: lo último es lo que devolvió el servidor
  const [ficha, setFicha] = useState(programa.ficha)
  const ruta = `${apiDe(programa.slug)}/${ficha.id}/imagen`

  const subir = async (imagen: File | undefined) => {
    if (!imagen) return
    const datos = new FormData()
    datos.append('imagen', imagen)
    const listo = await guardar(() => api.post<FichaPrograma>(ruta, datos), 'Logo guardado.')
    if (listo) setFicha(listo.respuesta)
    if (archivo.current) archivo.current.value = ''
  }
  const quitar = async () => {
    const si = await confirmar({
      titulo: 'Quitar el logo',
      mensaje: 'El programa vuelve a salir con su ícono.',
      textoConfirmar: 'Quitar',
      peligroso: true,
    })
    if (!si) return
    const listo = await guardar(() => api.delete<FichaPrograma>(ruta), 'Logo quitado.')
    if (listo) setFicha(listo.respuesta)
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border p-3">
      <IconoDePrograma programa={{ ...programa, ficha }} grande />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">Logo</p>
        <p className={`text-xs ${errores.imagen ? 'text-destructive' : 'text-muted-foreground'}`}>
          {errores.imagen ?? 'JPG, PNG o WEBP de hasta 2 MB.'}
        </p>
      </div>
      <input
        ref={archivo}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label="Logo del programa"
        className="hidden"
        onChange={(e) => void subir(e.target.files?.[0])}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={guardando}
        onClick={() => archivo.current?.click()}
      >
        <ImageUp aria-hidden />
        {ficha.tieneImagen ? 'Cambiar' : 'Subir'}
      </Button>
      {ficha.tieneImagen && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive"
          disabled={guardando}
          onClick={() => void quitar()}
        >
          Quitar
        </Button>
      )}
      {dialogo}
    </div>
  )
}

/** Unir un programa repetido con el correcto (el servidor pasa sus equipos y licencias, y lo manda a la papelera) */
function useUnir() {
  const { guardando, guardar } = useGuardarSoftware()
  const [confirmar, dialogo] = useConfirmar()
  const unir = async (repetido: Programa, correcto: Programa) => {
    const n = repetido.ficha.instalaciones
    const si = await confirmar({
      titulo: `Unir “${repetido.ficha.nombreMostrar}” con “${correcto.ficha.nombreMostrar}”`,
      mensaje: `${n === 1 ? 'Su equipo pasa' : `Sus ${n} equipos pasan`} a “${correcto.ficha.nombreMostrar}”, junto con sus licencias, y “${repetido.ficha.nombreMostrar}” se va a la papelera. Para separarlos después habría que cambiar cada equipo.`,
      textoConfirmar: 'Unir',
    })
    if (!si) return false
    return !!(await guardar(
      () =>
        api.post(`${API_PROGRAMAS}/${repetido.slug}/${repetido.ficha.id}/unir`, {
          correctoId: correcto.ficha.id,
        }),
      `Unidos en ${correcto.ficha.nombreMostrar}.`,
    ))
  }
  return { unir, guardando, dialogo }
}

/** Los que parecen repetidos: se unen uno por uno, revisando cuál queda */
export function UnirRepetidos({
  pares,
  alTerminar,
  alUnir,
}: {
  pares: { repetido: Programa; correcto: Programa }[]
  alTerminar: () => void
  alUnir: (correcto: number) => void
}) {
  const { unir, guardando, dialogo } = useUnir()
  return (
    <FormularioDePanel
      titulo="Nombres que parecen repetidos"
      descripcion="Se diferencian solo por un espacio o una letra. Los equipos pasan al nombre correcto."
      alEnviar={alTerminar}
      pie={
        <Button type="submit" variant="outline" className="flex-1">
          Cerrar
        </Button>
      }
    >
      {pares.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ya no quedan repetidos.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {pares.map(({ repetido, correcto }) => (
            <li key={repetido.ficha.id} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1 text-sm">
                <p>
                  <s className="text-muted-foreground">{repetido.ficha.nombreMostrar}</s>{' '}
                  <span aria-label="pasa a">→</span>{' '}
                  <strong className="font-medium">{correcto.ficha.nombreMostrar}</strong>
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {repetido.ficha.instalaciones} y {correcto.ficha.instalaciones} equipos
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={guardando}
                onClick={() =>
                  void unir(repetido, correcto).then((si) => si && alUnir(correcto.ficha.id))
                }
              >
                Unir
              </Button>
            </li>
          ))}
        </ul>
      )}
      {dialogo}
    </FormularioDePanel>
  )
}

/** Unir este programa con otro que se elige a mano */
export function UnirConOtro({
  programa,
  programas,
  alTerminar,
  alUnir,
}: {
  programa: Programa
  programas: Programa[]
  alTerminar: () => void
  alUnir: (correcto: number) => void
}) {
  const [elegido, setElegido] = useState('')
  const [error, setError] = useState('')
  const { unir, guardando, dialogo } = useUnir()
  const otros = programas.filter(
    (p) => p.slug === programa.slug && p.ficha.id !== programa.ficha.id,
  )
  const enviar = async () => {
    const correcto = otros.find((p) => String(p.ficha.id) === elegido)
    if (!correcto) {
      setError('Elige con cuál se une.')
      return
    }
    if (await unir(programa, correcto)) {
      alTerminar()
      alUnir(correcto.ficha.id)
    }
  }
  return (
    <FormularioDePanel
      titulo={`Unir ${programa.ficha.nombreMostrar} con otro`}
      descripcion="Si es el mismo programa con dos nombres: queda el que elijas y este se va a la papelera."
      alEnviar={() => void enviar()}
      pie={<Botones guardando={guardando} texto="Unir" alCancelar={alTerminar} />}
    >
      <Campo etiqueta="Queda como" htmlFor="unir-con" error={error}>
        <Seleccion
          id="unir-con"
          valor={elegido}
          invalido={!!error}
          alCambiar={(v) => {
            setElegido(v)
            setError('')
          }}
          opciones={otros.map((p) => ({
            valor: String(p.ficha.id),
            titulo: `${p.ficha.nombreMostrar} (${p.ficha.instalaciones})`,
          }))}
        />
      </Campo>
      {dialogo}
    </FormularioDePanel>
  )
}
