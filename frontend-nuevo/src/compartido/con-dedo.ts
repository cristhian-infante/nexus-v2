/** Se usa con el dedo (celular o tablet): ahí enfocar un campo saca el teclado, que tapa media pantalla */
export const conDedo = () => window.matchMedia('(pointer: coarse)').matches
