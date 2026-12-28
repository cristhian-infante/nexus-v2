import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { EJEMPLO_IP, EJEMPLO_MAC, formatearImei, formatearIp, formatearMac } from './red'

const TIPOS = {
  mac: { formatear: formatearMac, ejemplo: EJEMPLO_MAC, teclado: undefined },
  ip: { formatear: formatearIp, ejemplo: EJEMPLO_IP, teclado: 'decimal' },
  imei: {
    formatear: formatearImei,
    ejemplo: '15 números',
    teclado: 'numeric',
  },
} as const

/** Un campo de MAC, de IP o de IMEI: toma su formato mientras se escribe, sin que el cursor salte al corregir en el medio */
export function EntradaDeRed({
  tipo,
  alCambiar,
  className,
  ...resto
}: {
  tipo: keyof typeof TIPOS
  value: string
  alCambiar: (valor: string) => void
} & Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'>) {
  const { formatear, ejemplo, teclado } = TIPOS[tipo]
  return (
    <Input
      placeholder={ejemplo}
      inputMode={teclado}
      autoComplete="off"
      spellCheck={false}
      className={cn('font-mono', className)}
      onChange={(e) => {
        const campo = e.currentTarget
        const escrito = campo.value
        const cursor = campo.selectionStart ?? escrito.length
        const nuevo = formatear(escrito)
        campo.value = nuevo
        const lugar =
          cursor === escrito.length ? nuevo.length : formatear(escrito.slice(0, cursor)).length
        campo.setSelectionRange(lugar, lugar)
        alCambiar(nuevo)
      }}
      {...resto}
    />
  )
}
