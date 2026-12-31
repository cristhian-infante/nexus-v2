import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { dibujoDe } from '@/compartido/icono-equipo'
import { equipoParaLaPersona, type DetalleActa } from './modelo'

interface Guia {
  titulo: string
  pasos: string[]
  dibujo: (serie: string) => ReactNode
}

const COMPARA = 'Compáralo con el de arriba.'

/** La etiqueta con el número; uno largo se aprieta para que entre */
const etiqueta = (x: number, y: number, serie: string) => (
  <>
    <rect x={x} y={y} width="112" height="36" rx="4" fill="#fff" />
    <text x={x + 9} y={y + 14} fontSize="10" fill="#53658a">
      S/N
    </text>
    <text
      x={x + 9}
      y={y + 28}
      fontSize="12.5"
      fontWeight="700"
      fill="#10264f"
      textLength={serie.length > 11 ? 94 : undefined}
      lengthAdjust="spacingAndGlyphs"
    >
      {serie}
    </text>
  </>
)

const base = (serie: string) => (
  <>
    <rect x="40" y="18" width="220" height="136" rx="12" fill="#2b4a86" />
    <path
      d="M100 38h100M100 47h100M100 56h100"
      stroke="#10264f"
      strokeWidth="4"
      strokeLinecap="round"
    />
    {[56, 244].map((x) =>
      [34, 138].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="6" fill="#10264f" />),
    )}
    {etiqueta(94, 90, serie)}
  </>
)

const parteDeAtras = (serie: string) => (
  <>
    <rect x="40" y="26" width="220" height="118" rx="12" fill="#2b4a86" />
    <rect x="40" y="26" width="220" height="26" rx="12" fill="#10264f" />
    <rect x="58" y="112" width="34" height="18" rx="3" fill="#10264f" />
    <path d="M75 130v26" stroke="#10264f" strokeWidth="5" />
    {etiqueta(124, 80, serie)}
  </>
)

const telefono = (x: number, dentro: ReactNode) => (
  <>
    <rect x={x} y="8" width="104" height="154" rx="14" fill="#10264f" />
    <rect x={x + 7} y="18" width="90" height="134" rx="6" fill="#fff" />
    {dentro}
  </>
)

const marcarImei = (imei: string) => (
  <>
    {telefono(
      26,
      <>
        <text x="78" y="48" textAnchor="middle" fontSize="21" fontWeight="700" fill="#0a46c4">
          *#06#
        </text>
        {[72, 92, 112, 132].map((y) =>
          [54, 78, 102].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="7" fill="#c4d5ec" />),
        )}
      </>,
    )}
    <path
      d="M142 85h20M154 76l10 9-10 9"
      fill="none"
      stroke="#0a46c4"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {telefono(
      176,
      <>
        <text x="190" y="74" fontSize="11" fill="#53658a">
          IMEI
        </text>
        <text x="190" y="90" fontSize="9.4" fontWeight="700" fill="#10264f" textLength="76">
          {imei}
        </text>
      </>,
    )}
  </>
)

const enAjustes = (serie: string) =>
  telefono(
    98,
    <>
      <text x="114" y="40" fontSize="11" fontWeight="700" fill="#0a46c4">
        Acerca de
      </text>
      <path d="M114 54h60M114 66h44" stroke="#c4d5ec" strokeWidth="5" strokeLinecap="round" />
      <text x="114" y="92" fontSize="10" fill="#53658a">
        N.º de serie
      </text>
      <text
        x="114"
        y="107"
        fontSize="10.5"
        fontWeight="700"
        fill="#10264f"
        textLength={serie.length > 11 ? 74 : undefined}
        lengthAdjust="spacingAndGlyphs"
      >
        {serie}
      </text>
    </>,
  )

/** Dónde lleva su número cada tipo de equipo */
function guiaDe(tipo: string | null | undefined, esImei: boolean): Guia {
  switch (dibujoDe(tipo)) {
    case 'laptop':
      return {
        titulo: 'Busca el número debajo de la laptop',
        pasos: [
          'Apágala, ciérrala y dale la vuelta.',
          'Busca «S/N» en la etiqueta o grabado en la base.',
          COMPARA,
        ],
        dibujo: base,
      }
    case 'celular':
      return esImei
        ? {
            titulo: 'Haz que el celular te lo muestre',
            pasos: [
              'Abre el teléfono y marca *#06#. No hace falta llamar.',
              'Aparecerá el IMEI. Si salen dos, basta con que uno coincida.',
              COMPARA,
            ],
            dibujo: marcarImei,
          }
        : {
            titulo: 'Búscalo en los ajustes del celular',
            pasos: [
              'Abre Ajustes y entra a «Acerca del teléfono».',
              'Busca «N.º de serie».',
              COMPARA,
            ],
            dibujo: enAjustes,
          }
    case 'tableta':
      return {
        titulo: 'Búscalo en los ajustes de la tableta',
        pasos: [
          'Abre Ajustes y entra a «Acerca de la tableta».',
          esImei ? 'Busca «IMEI».' : 'Busca «N.º de serie».',
          COMPARA,
        ],
        dibujo: enAjustes,
      }
    case 'impresora':
      return {
        titulo: 'Busca la etiqueta de atrás',
        pasos: [
          'Mira la parte de atrás. En algunos modelos está debajo de la tapa.',
          'Busca «S/N» o «Serial».',
          COMPARA,
        ],
        dibujo: parteDeAtras,
      }
    case 'pc':
      return {
        titulo: 'Busca la etiqueta de la torre',
        pasos: ['Mira a los costados y atrás de la torre.', 'Busca «S/N» o «Serial».', COMPARA],
        dibujo: parteDeAtras,
      }
    case 'proyector':
    case 'modem':
      return {
        titulo: 'Busca la etiqueta de abajo',
        pasos: ['Desconéctalo y dale la vuelta.', 'Busca «S/N» o «Serial».', COMPARA],
        dibujo: base,
      }
    default:
      return {
        titulo: 'Busca la etiqueta del equipo',
        pasos: ['Suele estar atrás o debajo.', 'Busca «S/N» o «Serial».', COMPARA],
        dibujo: parteDeAtras,
      }
  }
}

/**
 * Con qué comprueba la persona que el equipo del acta es el que recibió: su número de serie y cómo encontrarlo. El
 * código de inventario solo se menciona, porque no todos los equipos llevan su etiqueta.
 */
export function ComprobarEquipo({ acta, abierta }: { acta: DetalleActa; abierta: boolean }) {
  const equipo = acta.snapshot?.equipo
  const serie = equipo?.numero_serie?.trim() || null
  const color = equipo?.color?.trim() || null
  const movil = ['celular', 'tableta'].includes(dibujoDe(equipo?.tipo))
  const esImei = movil && /^\d{15}$/.test(serie ?? '')
  const guia = guiaDe(equipo?.tipo, esImei)
  return (
    <section className="flex flex-col">
      <p className="text-lg leading-tight font-semibold text-balance">
        {equipoParaLaPersona(acta) ?? 'Tu equipo'}
      </p>
      {(serie || color) && (
        <p className="mt-2.5 rounded-lg bg-accent/60 px-3.5 py-2.5">
          <span className="block text-sm text-muted-foreground">
            {serie ? (esImei ? 'IMEI' : 'N.º de serie') : 'Color'}
          </span>
          <span className="text-xl font-semibold break-all tabular-nums">{serie ?? color}</span>
        </p>
      )}
      <details open={abierta} className="group mt-1">
        <summary className="-ml-2 flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-sm font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          {serie ? '¿Cómo lo verifico?' : '¿Qué reviso?'}
          <ChevronDown className="size-4 transition-[rotate] group-open:rotate-180" aria-hidden />
        </summary>
        <div className="flex flex-col gap-2.5 pb-1 text-sm">
          {serie ? (
            <>
              <svg
                viewBox="0 0 300 170"
                role="img"
                aria-label="Dónde está el número en el equipo"
                className="max-h-44 w-full rounded-lg bg-[#d8eefe] p-3"
              >
                {guia.dibujo(serie)}
              </svg>
              <h4 className="font-medium">{guia.titulo}</h4>
              <ol className="list-decimal space-y-1 pl-5 text-pretty">
                {guia.pasos.map((paso) => (
                  <li key={paso}>{paso}</li>
                ))}
              </ol>
            </>
          ) : (
            <p className="text-pretty">
              TI no registró su número de serie. Comprueba que el modelo{color && ' y el color'}{' '}
              sean los de tu equipo. Si tienes dudas, pregúntale a {acta.creadaPor ?? 'TI'} antes de
              firmar.
            </p>
          )}
          {equipo?.etiqueta && (
            <p className="text-pretty text-muted-foreground">
              ¿Tiene pegada una etiqueta de inventario? Debe decir{' '}
              <b className="font-medium text-foreground">{equipo.etiqueta}</b>. Si no la tiene, no
              pasa nada.
            </p>
          )}
        </div>
      </details>
    </section>
  )
}
