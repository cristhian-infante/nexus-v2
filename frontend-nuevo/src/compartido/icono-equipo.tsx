import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const traza = (d: string, clase = 'traza') => <path pathLength={1} className={clase} d={d} />

/** Un dibujo por tipo de equipo; las clases (tapa, traza, luz, papel, vibra) hacen su gesto en index.css */
const DIBUJOS = {
  laptop: (
    <>
      <g className="tapa">
        <path className="lleno" d="M5 5h14v10H5z" />
        {traza('M8 8.5h5')}
        {traza('M8 11h8', 'traza traza-2')}
      </g>
      <path d="M2.5 18.5h19l-1.5-3H4z" />
    </>
  ),
  pc: (
    <>
      <path className="lleno" d="M14.5 3.5h6v17h-6z" />
      <path d="M16.5 7h2M16.5 9.5h2" />
      <circle className="luz" cx="17.5" cy="16.5" r="1" fill="currentColor" />
      <path d="M2.5 6.5h9v8h-9zM7 14.5v4M4.5 18.5h5" />
      {traza('M4.5 9h4')}
    </>
  ),
  monitor: (
    <>
      <path className="lleno" d="M3 4h18v12H3z" />
      <path d="M12 16v4M8 20h8" />
      {traza('M6 12.5l3.5-3 3 2L18 7.5')}
    </>
  ),
  celular: (
    <g className="vibra">
      <path className="lleno" d="M7 2.5h10v19H7z" />
      <path d="M11 18.8h2" />
      {traza('M9.5 7h5')}
      {traza('M9.5 10h3.5', 'traza traza-2')}
    </g>
  ),
  tableta: (
    <>
      <path className="lleno" d="M4.5 3h15v18h-15z" />
      <path d="M11 18.3h2" />
      {traza('M7.5 7h9')}
      {traza('M7.5 10h6', 'traza traza-2')}
    </>
  ),
  impresora: (
    <>
      <path d="M7 8V3.5h10V8" />
      <path className="lleno" d="M3 8h18v8h-3.5M6.5 16H3V8" />
      <circle className="luz" cx="17.7" cy="11" r=".8" fill="currentColor" />
      <g className="papel">
        <path d="M6.5 13.5h11v7h-11z" />
        <path d="M9 17h6" />
      </g>
    </>
  ),
  modem: (
    <>
      <path className="lleno" d="M3 13.5h18v6H3z" />
      <circle className="luz" cx="6.5" cy="16.5" r=".9" fill="currentColor" />
      <path d="M10 16.5h8M12 13.5v-3" />
      {traza('M9.2 8.2a4 4 0 0 1 5.6 0')}
      {traza('M6.5 5.5a7.8 7.8 0 0 1 11 0', 'traza traza-2')}
    </>
  ),
  proyector: (
    <>
      <path className="lleno" d="M3 8h18v9H3z" />
      <circle cx="15.5" cy="12.5" r="2.8" />
      <circle className="luz" cx="15.5" cy="12.5" r=".9" fill="currentColor" />
      {traza('M6 12.5h4')}
      <path d="M6 17v2M18 17v2" />
    </>
  ),
  servidor: (
    <>
      <path className="lleno" d="M4 4h16v7H4zM4 13h16v7H4z" />
      <circle className="luz" cx="7.5" cy="7.5" r=".9" fill="currentColor" />
      <circle className="luz" cx="7.5" cy="16.5" r=".9" fill="currentColor" />
      {traza('M11.5 7.5h5')}
      {traza('M11.5 16.5h5', 'traza traza-2')}
    </>
  ),
  ups: (
    <>
      <path className="lleno" d="M6 3h12v18H6z" />
      {traza('M12.8 7l-3 4.5h4.4l-3 4.5')}
      <path d="M9.5 18.5h5" />
    </>
  ),
  otro: (
    <>
      <path className="lleno" d="M4 8l8-4 8 4v8.5l-8 4-8-4z" />
      {traza('M4 8l8 4 8-4M12 12v8.5')}
    </>
  ),
} satisfies Record<string, ReactNode>

/** Los tipos son un catálogo editable: se reconocen por su nombre; el que no, lleva el dibujo genérico */
const RECONOCER: [RegExp, keyof typeof DIBUJOS][] = [
  [/laptop|notebook|port[aá]til/i, 'laptop'],
  [/tablet/i, 'tableta'],
  [/smartphone|celular|tel[eé]fono/i, 'celular'],
  [/monitor|pantalla/i, 'monitor'],
  [/impresora|esc[aá]ner|multifuncional/i, 'impresora'],
  [/m[oó]dem|router|switch|access point/i, 'modem'],
  [/proyector/i, 'proyector'],
  [/servidor/i, 'servidor'],
  [/\bups\b/i, 'ups'],
  [/\bpc\b|computadora|desktop|cpu/i, 'pc'],
]

export const dibujoDe = (tipo: string | null | undefined): keyof typeof DIBUJOS =>
  RECONOCER.find(([patron]) => tipo && patron.test(tipo))?.[1] ?? 'otro'

export function IconoDeEquipo({
  tipo,
  alAbrir = false,
  className,
}: {
  tipo: string | null | undefined
  /** Hace su gesto apenas aparece (en una ficha); en las listas, solo al pasar el cursor */
  alAbrir?: boolean
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn(
        'gesto size-5 shrink-0 overflow-visible',
        alAbrir && 'gesto-al-abrir',
        className,
      )}
    >
      {DIBUJOS[dibujoDe(tipo)]}
    </svg>
  )
}

/** El mismo ícono en su círculo celeste, para las listas */
export function CuadroDeEquipo({
  tipo,
  className,
}: {
  tipo: string | null | undefined
  className?: string
}) {
  return (
    <span
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-full bg-accent text-primary',
        className,
      )}
    >
      <IconoDeEquipo tipo={tipo} />
    </span>
  )
}
