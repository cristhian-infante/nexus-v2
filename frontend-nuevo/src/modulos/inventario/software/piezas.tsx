import { useState } from 'react'
import { AppWindow, Cpu, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { urlApi } from '@/nucleo/api'
import { apiDe, textoVence, type Programa, type Vigencia } from './modelo'

export const TONOS = {
  bien: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  pronto: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  mal: 'bg-destructive/10 text-destructive',
  neutro: 'bg-muted text-muted-foreground',
}

export function Marca({ tono, children }: { tono: keyof typeof TONOS; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums',
        TONOS[tono],
      )}
    >
      {children}
    </span>
  )
}

const TONO_DE_VIGENCIA: Record<Vigencia, keyof typeof TONOS> = {
  sin_vencimiento: 'neutro',
  vigente: 'bien',
  por_vencer: 'pronto',
  vencida: 'mal',
}

export const MarcaDeVigencia = ({
  vigencia,
  dias,
}: {
  vigencia: Vigencia
  dias: number | null
}) => <Marca tono={TONO_DE_VIGENCIA[vigencia]}>{textoVence(dias)}</Marca>

/** El logo de la aplicación o, sin él, un ícono según lo que es */
export function IconoDePrograma({ programa, grande }: { programa: Programa; grande?: boolean }) {
  const { ficha, slug } = programa
  // Con la fecha del último cambio: un logo nuevo no se queda con el que guardó el navegador
  const url = ficha.tieneImagen
    ? urlApi(`${apiDe(slug)}/${ficha.id}/imagen?v=${encodeURIComponent(ficha.actualizadoEn ?? '')}`)
    : null
  const [rota, setRota] = useState<string | null>(null)
  const Icono = ficha.esAntivirus ? ShieldCheck : slug === 'aplicaciones' ? AppWindow : Cpu
  const conLogo = url && rota !== url
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-md border',
        grande ? 'size-11' : 'size-9',
        conLogo ? 'bg-white p-1' : 'bg-muted/60 text-muted-foreground',
      )}
    >
      {conLogo ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          className="size-full object-contain"
          onError={() => setRota(url)}
        />
      ) : (
        <Icono className={grande ? 'size-5' : 'size-4'} aria-hidden />
      )}
    </span>
  )
}
