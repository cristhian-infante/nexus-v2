/** Una página de un listado del servidor (comun/Pagina.java): la primera página es la 1 */
export interface Pagina<T> {
  datos: T[]
  pagina: number
  porPagina: number
  total: number
  ultimaPagina: number
}
