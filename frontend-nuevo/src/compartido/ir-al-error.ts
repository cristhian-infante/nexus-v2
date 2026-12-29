import { useEffect, useRef, useState } from 'react'

/**
 * Al enviar un formulario con algo por corregir, lleva al primer campo con error (puede estar fuera de la vista) y
 * cuenta cuántos hay. Sirve igual para lo que falta antes de enviar y para lo que rechaza el servidor.
 */
export function useIrAlError<T extends HTMLElement>() {
  const zona = useRef<T>(null)
  const porIr = useRef(false)
  const [cuantos, setCuantos] = useState(0)

  // En cada cambio del formulario: los errores llegan después de enviar, a veces cuando responde el servidor
  useEffect(() => {
    const campos = zona.current?.querySelectorAll<HTMLElement>('[data-con-error]') ?? []
    setCuantos(campos.length)
    if (!porIr.current || !campos.length) return
    porIr.current = false
    campos[0].querySelector<HTMLElement>('input, textarea, select, button')?.focus({
      preventScroll: true,
    })
    campos[0].scrollIntoView({ block: 'center', behavior: 'smooth' })
  })

  return {
    zona,
    cuantos,
    /** Llamarlo al enviar */
    alEnviar: () => {
      porIr.current = true
    },
  }
}

export const avisoDeErrores = (cuantos: number) =>
  cuantos === 1 ? 'Falta corregir 1 dato.' : `Falta corregir ${cuantos} datos.`
