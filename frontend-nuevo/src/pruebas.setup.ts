import '@testing-library/jest-dom/vitest'

// jsdom no trae las vistas previas de archivos ni matchMedia (las usan las fotos y el panel lateral)
let vistas = 0
URL.createObjectURL = () => `blob:vista-${++vistas}`
URL.revokeObjectURL = () => {}
window.matchMedia ??= (consulta: string) =>
  ({
    matches: false,
    media: consulta,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList

// Los buscadores de opciones (cmdk) miden su lista y llevan la opción activa a la vista
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Element.prototype.scrollIntoView ??= () => {}
