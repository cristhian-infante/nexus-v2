import { createContext, useContext } from 'react'

/** Abrir el escáner desde la vista rápida ("Escanear otro"): lo pone el armazón */
export const AbrirEscaner = createContext<(() => void) | null>(null)
export const useAbrirEscaner = () => useContext(AbrirEscaner)
