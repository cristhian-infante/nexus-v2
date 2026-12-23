import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { EJEMPLO_IP, EJEMPLO_MAC, formatearIp, formatearMac } from './red'

/** Un campo de MAC o de IP: toma su formato mientras se escribe, sin que el cursor salte al corregir en el medio */
export function EntradaDeRed({
  tipo,
  alCambiar,
  className,
  ...resto
}: {
  tipo: 'mac' | 'ip'
  value: string
  alCambiar: (valor: string) => void
} & Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'>) {
  const formatear = tipo === 'mac' ? formatearMac : formatearIp
  return (
    <Input
      placeholder={tipo === 'mac' ? EJEMPLO_MAC : EJEMPLO_IP}
      inputMode={tipo === 'ip' ? 'decimal' : undefined}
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
