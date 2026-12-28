/** Direcciones MAC e IP, e IMEI: cómo se escriben y qué les falta (las mismas reglas que valida el servidor al guardar) */

export const EJEMPLO_MAC = 'AA:BB:CC:DD:EE:FF'
export const EJEMPLO_IP = '192.168.1.10'

const MAC_ENTERA =
  /(?<![0-9a-f])(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}(?![0-9a-f])|(?<![0-9a-f])(?:[0-9a-f]{4}\.){2}[0-9a-f]{4}(?![0-9a-f])/i
const IP_ENTERA = /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/

/** Al escribir: en mayúsculas y de dos en dos. Si se pega con texto alrededor ("MAC: aa-bb…"), se queda con la MAC */
export const formatearMac = (valor: string) =>
  (
    (valor.match(MAC_ENTERA)?.[0] ?? valor)
      .replace(/[^0-9a-f]/gi, '')
      .toUpperCase()
      .slice(0, 12)
      .match(/.{1,2}/g) ?? []
  ).join(':')

/** Al escribir: hasta cuatro números; el punto se pone solo después de tres cifras y la coma vale como punto */
export const formatearIp = (valor: string) =>
  valor.match(IP_ENTERA)?.[0] ??
  valor
    .replace(/[,\s]/g, '.')
    .replace(/[^\d.]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\./, '')
    .replace(/\d{3}(?=\d)/g, '$&.')
    .split('.')
    .slice(0, 4)
    .join('.')

export function errorDeMac(valor: string): string | undefined {
  const cifras = valor.replace(/[^0-9a-f]/gi, '').length
  if (!valor || cifras === 12) return undefined
  return `Está incompleta: van ${cifras} de 12 caracteres.`
}

export function errorDeIp(valor: string): string | undefined {
  if (!valor) return undefined
  const partes = valor.split('.')
  if (partes.some((p) => Number(p) > 255)) return 'Cada número va de 0 a 255.'
  if (partes.length < 4 || partes.some((p) => !p))
    return `Está incompleta: son cuatro números, como ${EJEMPLO_IP}.`
  return undefined
}

const IMEI_ENTERO = /(?<!\d)\d{15}(?!\d)/

/** Al escribir: solo números, hasta 15. Si se pega con texto alrededor ("IMEI: 35…"), se queda con el IMEI */
export const formatearImei = (valor: string) =>
  valor.match(IMEI_ENTERO)?.[0] ?? valor.replace(/\D/g, '').slice(0, 15)

export function errorDeImei(valor: string): string | undefined {
  if (!valor) return undefined
  if (valor.length !== 15) return `Está incompleto: van ${valor.length} de 15 números.`
  return imeiCuadra(valor) ? undefined : 'No parece un IMEI real: revisa si hay un número cambiado.'
}

/** El último número de un IMEI se calcula con los otros 14: si no sale igual, alguno está mal copiado */
export const imeiCuadra = (imei: string) =>
  [...imei].reduce((suma, cifra, i) => {
    const n = Number(cifra) * (i % 2 ? 2 : 1)
    return suma + (n > 9 ? n - 9 : n)
  }, 0) %
    10 ===
  0
