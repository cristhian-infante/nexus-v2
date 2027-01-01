/*
 * Genera desde simbolo.svg y logo.svg los íconos del sistema, el logo de los correos y el de las imágenes de los
 * enlaces. Necesita Playwright y Google Chrome:
 *   node docs/marca/generar.cjs
 * Al cambiar el dibujo hay que subir también las versiones (?v=) de index.html, sw.js, MarcaController y VistaDeEnlace.
 * En el sistema el logo se dibuja con src/diseno/logo.tsx.
 */
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const RAIZ = path.join(__dirname, '../..')
const PUBLICO = path.join(RAIZ, 'frontend-nuevo/public')
const FUENTES = path.join(RAIZ, 'frontend-nuevo/node_modules/@fontsource-variable/archivo/files')
const enBase64 = (archivo, tipo) =>
  `data:${tipo};base64,${fs.readFileSync(archivo).toString('base64')}`
const SIMBOLO = enBase64(path.join(__dirname, 'simbolo.svg'), 'image/svg+xml')
const LOGO = enBase64(path.join(__dirname, 'logo.svg'), 'image/svg+xml')
const LOGO_SVG = fs.readFileSync(path.join(__dirname, 'logo.svg'), 'utf8')
const LETRA = enBase64(path.join(FUENTES, 'archivo-latin-wdth-normal.woff2'), 'font/woff2')

/** El fondo de los íconos del celular: el mismo de la pantalla de inicio de la app (MarcaController) */
const NOCHE = '#04123a'
/** Las medidas son las de logo.tsx con la letra en 16 px */
const FRASE = ['Orden', 'Registro', 'Verificación', 'Evidencia', 'Conexión']
  .map((palabra) => `${palabra}<i>.</i>`)
  .join(' ')
const conFrase = (ancho, { logo = LOGO, frase = '#33466b', punto = '#0a86ff' } = {}) => `<style>
  @font-face { font-family: Archivo; src: url(${LETRA}); font-weight: 100 700 }
  .logo { position: relative; width: 398px; height: 66px; zoom: ${ancho / 398} }
  .logo .p { position: absolute; left: 153px; top: 50.5px; font: 600 10.15px/15px Archivo; letter-spacing: .01em; white-space: nowrap; color: ${frase} }
  .logo i { font-style: normal; color: ${punto} }
  .logo .s { position: absolute; left: 0; top: 0; width: 389px; height: 64px; object-fit: cover }
</style><div class="logo"><img class="s" src="${logo}"><span class="p">${FRASE}</span></div>`

/** Un .ico con PNG adentro */
function ico(imagenes) {
  const cabecera = Buffer.alloc(6 + 16 * imagenes.length)
  cabecera.writeUInt16LE(1, 2)
  cabecera.writeUInt16LE(imagenes.length, 4)
  let desde = cabecera.length
  imagenes.forEach(({ lado, png }, i) => {
    const e = 6 + 16 * i
    cabecera.writeUInt8(lado, e)
    cabecera.writeUInt8(lado, e + 1)
    cabecera.writeUInt16LE(1, e + 4)
    cabecera.writeUInt16LE(32, e + 6)
    cabecera.writeUInt32LE(png.length, e + 8)
    cabecera.writeUInt32LE(desde, e + 12)
    desde += png.length
  })
  return Buffer.concat([cabecera, ...imagenes.map((i) => i.png)])
}

;(async () => {
  const navegador = await chromium.launch({ channel: 'chrome' })
  const icono = async (lado, ocupa, fondo = 'transparent', esquina = 0) => {
    const p = await navegador.newPage({ viewport: { width: lado, height: lado } })
    await p.setContent(
      `<body style="margin:0;height:100vh;display:grid;place-items:center"><div style="position:fixed;inset:0;z-index:-1;background:${fondo};border-radius:${esquina * 100}%"></div><img src="${SIMBOLO}" style="width:${ocupa * 100}%">`,
    )
    const png = await p.screenshot({ omitBackground: true })
    await p.close()
    return png
  }
  const guardar = (ruta, datos) => fs.writeFileSync(path.join(PUBLICO, ruta), datos)
  guardar('favicon-96x96.png', await icono(96, 1))
  // Con fondo propio: sin él, algunos celulares les ponen uno blanco
  guardar('icons/icon-192.png', await icono(192, 0.76, NOCHE, 0.22))
  guardar('icons/icon-512.png', await icono(512, 0.76, NOCHE, 0.22))
  // El de la barra de estado del celular: Android solo usa su silueta, así que va sin fondo
  guardar('icons/aviso-96.png', await icono(96, 0.94))
  guardar('icons/icon-maskable-512.png', await icono(512, 0.66, NOCHE))
  guardar('apple-touch-icon.png', await icono(180, 0.8, NOCHE))
  const chicos = []
  for (const lado of [16, 32, 48]) chicos.push({ lado, png: await icono(lado, 1) })
  guardar('favicon.ico', ico(chicos))

  // Correos: se muestra a 340 × 56 sobre una franja azul, sin fondo propio (en modo oscuro se vería el recuadro)
  const claro = LOGO_SVG.replace('color="#0b1f45"', 'color="#fff"')
  const correo = await navegador.newPage({
    viewport: { width: 340, height: 56 },
    deviceScaleFactor: 2,
  })
  await correo.setContent(`<body style="margin:0;">${conFrase(340, { logo: `data:image/svg+xml;base64,${Buffer.from(claro).toString('base64')}`, frase: '#d9e8fb', punto: '#22c8ff' })}`)
  await correo.evaluate(() => document.fonts.ready)
  await correo.screenshot({
    path: path.join(RAIZ, 'backend/src/main/resources/correo/logo.png'),
    omitBackground: true,
  })

  // Enlaces: solo se cambia el logo; el dibujo de cada uno queda como está. inicio.jpg es una foto del ingreso
  const enlaces = path.join(PUBLICO, 'images/enlaces')
  const enlace = await navegador.newPage({ viewport: { width: 1200, height: 630 } })
  for (const archivo of fs.readdirSync(enlaces).filter((a) => a !== 'inicio.jpg')) {
    const ruta = path.join(enlaces, archivo)
    await enlace.setContent(
      `<body style="margin:0"><img src="${enBase64(ruta, 'image/jpeg')}" style="display:block"><div style="position:absolute;left:0;top:0;width:676px;height:215px;background:#fff"></div><div style="position:absolute;left:70px;top:88px">${conFrase(480)}</div>`,
    )
    await enlace.evaluate(() => document.fonts.ready)
    await enlace.screenshot({ path: ruta, type: 'jpeg', quality: 90 })
  }
  await navegador.close()
})()
