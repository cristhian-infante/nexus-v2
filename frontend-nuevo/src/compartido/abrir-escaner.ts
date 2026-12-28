import { createContext, useContext } from 'react'

/** Abrir el escáner desde el buscador de Equipos o la vista rápida ("Escanear otro"): lo pone el armazón */
export const AbrirEscaner = createContext<(() => void) | null>(null)
export const useAbrirEscaner = () => useContext(AbrirEscaner)

/** Abrir el buscador del centro (Ctrl K) desde los accesos de Inicio */
export const AbrirBuscador = createContext<(() => void) | null>(null)
export const useAbrirBuscador = () => useContext(AbrirBuscador)
