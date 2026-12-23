export const escapar = (t: string) =>
  t.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string,
  )

/** Un dato dentro del texto: una pieza que se borra entera */
const pieza = (dato: string, nombres: Record<string, string>) =>
  `<span data-dato="${dato}" contenteditable="false">${escapar(nombres[dato])}</span>`

/** Del texto guardado (`**negrita**` y `{dato}`) a lo que se ve en la hoja */
export const aHtml = (texto: string, nombres: Record<string, string>): string =>
  escapar(texto)
    .replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>')
    .replace(/\{(\w+)\}/g, (todo, dato: string) => (dato in nombres ? pieza(dato, nombres) : todo))

/** De lo que se escribió en la hoja al texto que se guarda */
export function aTexto(nodo: Node): string {
  let texto = ''
  for (const hijo of nodo.childNodes) {
    if (hijo.nodeType === Node.TEXT_NODE) {
      texto += (hijo.textContent ?? '').replace(/\u00a0/g, ' ')
    } else if (hijo instanceof HTMLElement) {
      if (hijo.dataset.dato) texto += `{${hijo.dataset.dato}}`
      else if (hijo.tagName === 'BR') texto += '\n'
      else {
        const dentro = aTexto(hijo)
        const negrita = /^(B|STRONG)$/.test(hijo.tagName) && dentro.trim()
        const parrafo = /^(DIV|P)$/.test(hijo.tagName) && texto
        texto += (parrafo ? '\n' : '') + (negrita ? `**${dentro}**` : dentro)
      }
    }
  }
  return texto
}

/** Pone un dato donde está el cursor (o al final, si el cursor no está en este texto) */
export function insertarDato(
  caja: HTMLElement,
  dato: string,
  nombres: Record<string, string>,
  donde: Range | null,
) {
  const lugar = donde && caja.contains(donde.startContainer) ? donde : document.createRange()
  if (lugar !== donde) {
    lugar.selectNodeContents(caja)
    lugar.collapse(false)
  }
  const plantilla = document.createElement('template')
  plantilla.innerHTML = pieza(dato, nombres)
  const nueva = plantilla.content.firstChild as HTMLElement
  lugar.deleteContents()
  lugar.insertNode(nueva)
  // Sin un espacio detrás, el cursor no tiene dónde quedarse
  const sigue = nueva.nextSibling?.textContent ?? ''
  if (!/^\s/.test(sigue)) nueva.after('\u00a0')
  const cursor = document.createRange()
  cursor.setStart(nueva.nextSibling as Node, 1)
  caja.focus()
  const seleccion = window.getSelection()
  seleccion?.removeAllRanges()
  seleccion?.addRange(cursor)
  caja.dispatchEvent(new Event('input', { bubbles: true }))
}
