/*
 * El núcleo de la portada de ingreso: una red de puntos con anillos que giran y una luz que late, dentro de una
 * constelación que llena el fondo. Empieza formando el símbolo OV y se inclina y enciende hacia el puntero.
 */

/** Lo que hay encima del dibujo: de su lugar sale el del núcleo, y detrás de lo que se lee la red va más tenue */
export interface Zonas {
  logo: HTMLElement
  titulo: HTMLElement
  textos: HTMLElement
  empresas: HTMLElement
  tarjeta: HTMLElement
}

interface Punto {
  x: number
  y: number
  z: number
  /** Su lugar en el símbolo OV */
  sx: number
  sy: number
  sz: number
  azar: number
  vecinos: number[]
  /** En pantalla: posición, profundidad, brillo propio y luz del puntero */
  px: number
  py: number
  pz: number
  brillo: number
  luz: number
}

interface Estrella {
  x: number
  y: number
  fase: number
  radio: number
  opacidad: number
  px: number
  py: number
  cerca: number
  luz: number
}

const PUNTOS = 1100
const VUELTA = Math.PI * 2
const COMPUTADORA = 1024
const SIMBOLO = '/images/marca/simbolo.svg'
/** Cuánto se queda el símbolo antes de convertirse en el núcleo */
const PAUSA_SIMBOLO = 1500
/** Al abrir en el celular: el símbolo está en el centro, donde lo dejó la pantalla de inicio del teléfono, y viaja */
const PAUSA_CENTRO = 620
const DURACION_VIAJE = 1150
/** El ancho del símbolo en el centro; el mismo de #arranque, en index.html */
const anchoEnCentro = (ancho: number) => Math.min(ancho * 0.44, 180)
const DURACION_ONDA = 1600
const FUERA = -10_000

/** Radio, inclinación (x, z), velocidad, arcos, grosor y color de cada anillo; `marcas`: las rayas de instrumento */
const ANILLOS = [
  {
    radio: 0.86,
    incX: 1.25,
    incZ: 0.2,
    giro: 0.5,
    grosor: 2.4,
    color: '120,214,255',
    arcos: [
      [0, 1.9],
      [2.3, 2.9],
      [3.3, 5.6],
    ],
  },
  {
    radio: 0.94,
    incX: -1.1,
    incZ: 0.75,
    giro: -0.36,
    grosor: 1.3,
    color: '70,165,255',
    arcos: [
      [0, 2.6],
      [3.2, 3.7],
      [4.1, 5.9],
    ],
  },
  {
    radio: 0.76,
    incX: 0.5,
    incZ: -1.05,
    giro: 0.7,
    grosor: 1.6,
    color: '90,190,255',
    arcos: [
      [0, 1.2],
      [1.6, 3.9],
      [4.4, 5.2],
    ],
  },
  {
    radio: 1.03,
    incX: 0,
    incZ: 0,
    giro: 0.14,
    grosor: 1,
    color: '80,165,255',
    marcas: 120,
    arcos: [[0, VUELTA]],
  },
  {
    radio: 1.1,
    incX: 0,
    incZ: 0,
    giro: -0.22,
    grosor: 3,
    color: '95,200,255',
    arcos: [
      [0.2, 1.15],
      [1.5, 1.7],
      [2.4, 4.1],
      [4.4, 4.55],
      [5.1, 5.9],
    ],
  },
]

const entre = (valor: number, minimo: number, maximo: number) =>
  Math.min(maximo, Math.max(minimo, valor))

/** Puntos repartidos en tres capas de una esfera, unidos a sus vecinos más próximos */
function crearRed() {
  const angulo = Math.PI * (3 - Math.sqrt(5))
  const puntos = Array.from({ length: PUNTOS }, (_, i): Punto => {
    const y = 1 - (2 * (i + 0.5)) / PUNTOS
    const r = Math.sqrt(1 - y * y)
    const capa = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1)
    const radio =
      capa < 0.34 ? 0.2 + capa * 0.42 : capa < 0.7 ? 0.27 + capa * 0.5 : 0.484 + capa * 0.28
    return {
      x: Math.cos(angulo * i) * r * radio,
      y: y * radio,
      z: Math.sin(angulo * i) * r * radio,
      sx: 0,
      sy: 0,
      sz: 0,
      azar: Math.random(),
      vecinos: [],
      px: 0,
      py: 0,
      pz: 0,
      brillo: 0,
      luz: 0,
    }
  })
  const uniones: [Punto, Punto][] = []
  puntos.forEach((a, i) => {
    const cercanos: [number, number][] = []
    for (let j = Math.max(0, i - 90); j < Math.min(PUNTOS, i + 90); j++) {
      const b = puntos[j]
      if (j !== i) cercanos.push([(a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2, j])
    }
    cercanos.sort((m, n) => m[0] - n[0])
    for (const [, j] of cercanos.slice(0, 3)) {
      if (!a.vecinos.includes(j)) {
        a.vecinos.push(j)
        puntos[j].vecinos.push(i)
        uniones.push([a, puntos[j]])
      }
    }
  })
  return { puntos, uniones }
}

/** Reparte los puntos dentro del símbolo; se emparejan por altura para que al abrirse no se crucen */
async function formarSimbolo(puntos: Punto[]) {
  const imagen = new Image()
  imagen.src = SIMBOLO
  await imagen.decode()
  const lienzo = document.createElement('canvas')
  const ancho = (lienzo.width = imagen.width)
  const alto = (lienzo.height = imagen.height)
  const pincel = lienzo.getContext('2d')!
  pincel.drawImage(imagen, 0, 0)
  const { data } = pincel.getImageData(0, 0, ancho, alto)
  const llenos: number[] = []
  for (let i = 0; i < ancho * alto; i++) {
    if (data[i * 4 + 3] > 150) llenos.push(i)
  }
  // `llenos` va de arriba hacia abajo
  const porAltura = [...puntos].sort((a, b) => a.y - b.y)
  porAltura.forEach((p, i) => {
    const pixel = llenos[Math.floor(((i + Math.random()) / PUNTOS) * llenos.length)]
    p.sx = (((pixel % ancho) - ancho / 2) * 1.75) / ancho
    p.sy = ((Math.floor(pixel / ancho) - alto / 2) * 1.75) / ancho
    p.sz = (Math.random() - 0.5) * 0.05
  })
}

/** Un punto de luz ya dibujado: copiarlo es mucho más rápido que difuminar cada vez */
function crearDestello() {
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = 48
  const pincel = lienzo.getContext('2d')!
  const luz = pincel.createRadialGradient(24, 24, 0, 24, 24, 24)
  luz.addColorStop(0, 'rgba(255,255,255,1)')
  luz.addColorStop(0.18, 'rgba(150,225,255,.85)')
  luz.addColorStop(1, 'rgba(40,140,255,0)')
  pincel.fillStyle = luz
  pincel.fillRect(0, 0, 48, 48)
  return lienzo
}

/**
 * Dibuja el núcleo en `lienzo` y su luz en `fondo`. Quien pidió menos movimiento lo ve quieto, y en un equipo lento
 * se dibuja con menos detalle. Devuelve cómo apagarlo.
 */
export function encenderNucleo(
  fondo: HTMLCanvasElement,
  lienzo: HTMLCanvasElement,
  zonas: Zonas,
  desdeElCentro = false,
) {
  const x = lienzo.getContext('2d')
  const xFondo = fondo.getContext('2d')
  if (!x || !xFondo) return () => {}

  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
  const { puntos, uniones } = crearRed()
  const destello = crearDestello()
  const senales = Array.from({ length: 16 }, () => ({
    de: Math.floor(Math.random() * PUNTOS),
    a: -1,
    avance: 1,
  }))
  const apagar = new AbortController()
  const { signal } = apagar

  let ancho = 0
  let alto = 0
  let cx = 0
  let cy = 0
  let R = 0
  let estrellas: Estrella[] = []
  let hilos: [Estrella, Estrella, number][] = []
  let raton = { x: FUERA, y: FUERA }
  /** Hacia dónde se inclina: el último lugar del puntero, para volver suave cuando se va */
  let mira = { x: 0, y: 0 }
  let ondas: { x: number; y: number; desde: number }[] = []
  /** 1: es el símbolo; 0: es el núcleo */
  let simbolo = 0
  /** Adónde va el núcleo, y cuándo salió del centro (0: todavía no) */
  let destino = { cx: 0, cy: 0, R: 0 }
  let salida = 0
  let metaSimbolo = 0
  let encima = 0
  let inclinacion = -0.25
  let rotacion = 0
  let desvio = 0
  let giro = 0
  let voz = 0
  let anterior = 0
  let cuadro = 0
  /** Cuánto detalle se quita: 0 nada, 1 sin la red del fondo en movimiento, 2 además la mitad de cuadros */
  let ahorro = 0
  let demora = 16
  let par = false

  const lejos = (px: number, py: number) => Math.hypot(px - raton.x, py - raton.y)
  const luzEn = (px: number, py: number, radio: number) => {
    x.drawImage(destello, px - radio, py - radio, radio * 2, radio * 2)
  }

  /** El lugar de algo dentro del lienzo, aunque la página esté desplazada */
  function lugar(zona: HTMLElement) {
    const origen = lienzo.getBoundingClientRect()
    const c = zona.getBoundingClientRect()
    return new DOMRect(c.x - origen.x, c.y - origen.y, c.width, c.height)
  }

  function medir() {
    const caja = lienzo.getBoundingClientRect()
    if (!caja.width) return
    const nitidez = Math.min(devicePixelRatio || 1, 1.5)
    ancho = caja.width
    alto = caja.height
    lienzo.width = ancho * nitidez
    lienzo.height = alto * nitidez
    x!.setTransform(nitidez, 0, 0, nitidez, 0, 0)

    const titulo = lugar(zonas.titulo)
    if (ancho >= COMPUTADORA) {
      const hueco = lugar(zonas.tarjeta).left - titulo.right
      R = Math.min(alto * 0.33, Math.max(165, hueco * 0.54))
      cx = titulo.right + R * 1.13
      cy = alto * 0.47
    } else {
      const logo = lugar(zonas.logo)
      const hueco = titulo.top - logo.bottom
      R = Math.min(ancho * 0.3, Math.max(62, hueco * 0.46))
      cx = ancho - R * 1.2
      cy = Math.max(R * 1.1, logo.bottom + hueco * 0.5)
    }
    destino = { cx, cy, R }
    tejer()
    pintarFondo(nitidez)
    if (quieto) dibujar(0)
  }

  /** La constelación: puntos separados alrededor del núcleo, cada uno unido a sus dos más próximos */
  function tejer() {
    const paso = ancho >= COMPUTADORA ? 104 : 78
    const cajas = [zonas.textos, zonas.logo, zonas.empresas].map(lugar)
    const tapa = (px: number, py: number) =>
      cajas.some(
        (c) =>
          c.width > 0 &&
          px > c.left - 14 &&
          px < c.right + 14 &&
          py > c.top - 12 &&
          py < c.bottom + 12,
      )
    // Siempre la misma red para el mismo tamaño: al redimensionar no salta
    let semilla = 7
    const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647
    estrellas = []
    for (let fila = -paso / 2; fila < alto + paso; fila += paso) {
      for (let col = -paso / 2; col < ancho + paso; col += paso) {
        const px = col + (azar() - 0.5) * paso * 0.85
        const py = fila + (azar() - 0.5) * paso * 0.85
        const suerte = azar()
        if (Math.hypot(px - cx, py - cy) < R * 1.24) continue
        estrellas.push({
          x: px,
          y: py,
          fase: suerte * VUELTA,
          radio: suerte > 0.8 ? 2.6 : suerte > 0.4 ? 1.8 : 1.2,
          opacidad: tapa(px, py) ? 0.22 : 1,
          px,
          py,
          cerca: 0,
          luz: 0,
        })
      }
    }
    hilos = []
    for (const a of estrellas) {
      estrellas
        .map((b) => ({ b, d: Math.hypot(a.x - b.x, a.y - b.y) }))
        .filter(({ b, d }) => b !== a && d < paso * 1.55)
        .sort((m, n) => m.d - n.d)
        .slice(0, 2)
        .forEach(({ b }) => {
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2
          if (
            Math.hypot(mx - cx, my - cy) > R * 1.2 &&
            !hilos.some((h) => h[0] === b && h[1] === a)
          ) {
            hilos.push([a, b, tapa(mx, my) ? 0.3 : 1])
          }
        })
    }
  }

  /** La luz sale del núcleo y se apaga hacia los bordes: lo que se lee queda sobre lo oscuro */
  function pintarFondo(nitidez: number) {
    fondo.width = ancho * nitidez
    fondo.height = alto * nitidez
    const f = xFondo!
    f.setTransform(nitidez, 0, 0, nitidez, 0, 0)
    const luz = f.createRadialGradient(
      cx,
      cy,
      0,
      cx,
      cy,
      Math.max(R * 3.3, Math.hypot(ancho, alto) / 2),
    )
    luz.addColorStop(0, '#0d4cc4')
    luz.addColorStop(0.2, '#0a3a9c')
    luz.addColorStop(0.4, '#072868')
    luz.addColorStop(0.65, '#041640')
    luz.addColorStop(1, '#020a20')
    f.fillStyle = luz
    f.fillRect(0, 0, ancho, alto)
    // Un grano muy fino evita que el degradado se vea en franjas
    const grano = document.createElement('canvas')
    grano.width = grano.height = 128
    const g = grano.getContext('2d')!
    const ruido = g.createImageData(128, 128)
    for (let i = 0; i < ruido.data.length; i += 4) {
      ruido.data.fill(Math.random() * 255, i, i + 3)
      ruido.data[i + 3] = 7
    }
    g.putImageData(ruido, 0, 0)
    f.fillStyle = f.createPattern(grano, 'repeat')!
    f.fillRect(0, 0, ancho, alto)
  }

  function lineas(pares: { px: number; py: number }[]) {
    x!.beginPath()
    for (let i = 0; i < pares.length; i += 2) {
      x!.moveTo(pares[i].px, pares[i].py)
      x!.lineTo(pares[i + 1].px, pares[i + 1].py)
    }
    x!.stroke()
  }

  function dibujarConstelacion(s: number, presencia: number) {
    const diagonal = Math.hypot(ancho, alto)
    const vaiven = ahorro ? 0 : 7
    for (const p of estrellas) {
      p.px = p.x + Math.sin(s * 0.45 + p.fase) * vaiven
      p.py = p.y + Math.cos(s * 0.38 + p.fase * 1.7) * vaiven
      p.luz = Math.exp(-((lejos(p.px, p.py) / 170) ** 2))
      p.cerca = Math.min(1, 1.25 - (Math.hypot(p.px - cx, p.py - cy) / diagonal) * 1.3)
    }
    // Por grupos de brillo: un solo trazo por grupo
    const grupos: Estrella[][] = [[], [], [], []]
    for (const [a, b, opacidad] of hilos) {
      const v = (0.24 * Math.min(a.cerca, b.cerca) + 0.6 * Math.max(a.luz, b.luz)) * opacidad
      grupos[entre(Math.floor(v * 5), 0, 3)].push(a, b)
    }
    x!.lineWidth = 1
    x!.globalAlpha = presencia
    grupos.forEach((grupo, n) => {
      x!.strokeStyle = `rgba(${n > 1 ? '150,222,255' : '92,168,255'},${0.13 + n * 0.17})`
      lineas(grupo)
    })
    for (const p of estrellas) {
      const opacidad = entre((0.62 * p.cerca + p.luz) * p.opacidad, 0, 1)
      x!.globalAlpha = opacidad * presencia
      x!.fillStyle = p.luz > 0.4 ? '#e2f6ff' : '#7cc0ff'
      x!.beginPath()
      x!.arc(p.px, p.py, p.radio + p.luz * 1.1, 0, VUELTA)
      x!.fill()
      if (p.radio > 2.4 || p.luz > 0.55) {
        x!.globalAlpha = (opacidad * presencia) / 2
        luzEn(p.px, p.py, 11)
      }
    }
    x!.globalAlpha = 1
  }

  function dibujarLuz(s: number, forma: number) {
    const halo = x!.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.35)
    halo.addColorStop(0, `rgba(26,110,255,${0.2 * forma})`)
    halo.addColorStop(0.72, `rgba(26,120,255,${0.2 * forma})`)
    halo.addColorStop(1, 'rgba(20,90,255,0)')
    x!.fillStyle = halo
    x!.fillRect(cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8)

    const latido = 1 + 0.07 * Math.sin(s * 2.2) + encima * 0.22
    const centro = x!.createRadialGradient(cx, cy, 0, cx, cy, R * 0.5 * latido)
    centro.addColorStop(0, `rgba(225,248,255,${0.85 * forma})`)
    centro.addColorStop(0.14, `rgba(120,214,255,${0.55 * forma})`)
    centro.addColorStop(0.5, `rgba(30,130,255,${0.22 * forma})`)
    centro.addColorStop(1, 'rgba(20,100,255,0)')
    x!.fillStyle = centro
    x!.fillRect(cx - R * 0.7, cy - R * 0.7, R * 1.4, R * 1.4)
  }

  function ubicarPuntos(t: number, forma: number) {
    const s = t / 1000
    const angulo = rotacion + desvio
    const [ca, sa] = [Math.cos(angulo), Math.sin(angulo)]
    const [cb, sb] = [Math.cos(inclinacion), Math.sin(inclinacion)]
    const hayRaton = raton.x > FUERA
    for (const p of puntos) {
      const respira =
        1 + 0.022 * Math.sin(s * 1.3 + p.x * 4 + p.y * 3) + 0.018 * Math.sin(s * 0.9 + p.z * 5)
      const [ex, ey, ez] = [p.x * respira, p.y * respira, p.z * respira]
      const gx = ex * ca + ez * sa
      const gz = ez * ca - ex * sa
      // Cada punto sale del símbolo a su tiempo
      const paso = entre(forma * 1.5 - p.azar * 0.5, 0, 1)
      const m = paso * paso * (3 - 2 * paso)
      const fx = p.sx + (gx - p.sx) * m
      const fy = p.sy + (ey * cb - gz * sb - p.sy) * m
      const fz = p.sz + (gz * cb + ey * sb - p.sz) * m

      const cercania = 1 / (1 - fz * 0.22)
      const px = cx + fx * R * cercania
      const py = cy + fy * R * cercania
      let luz = 0
      if (fz > -0.25) {
        luz = Math.exp(-((lejos(px, py) / (R * 0.42)) ** 2) * 2.2)
        for (const o of ondas) {
          const avance = (t - o.desde) / DURACION_ONDA
          const borde = (Math.hypot(px - o.x, py - o.y) - avance * R * 2.2) / (R * 0.16)
          luz = Math.max(luz, Math.exp(-borde * borde) * (1 - avance))
        }
      }
      p.luz += (luz - p.luz) * (luz > p.luz ? 0.22 : 0.07)
      const empuje = 1 + p.luz * 0.2 * m
      const atrae = hayRaton ? p.luz * 0.12 : 0
      p.px = cx + (px - cx) * empuje + (px - raton.x) * atrae
      p.py = cy + (py - cy) * empuje + (py - raton.y) * atrae
      p.pz = fz
      p.brillo = simbolo > 0.5 ? 0.85 : 0.1 + 0.62 * Math.max(0, (fz + 0.6) / 1.2) ** 1.5
    }
  }

  function dibujarAnillos(s: number, forma: number) {
    const haciaX = encima * ((mira.x - cx) / R)
    const haciaY = encima * ((mira.y - cy) / R)
    ANILLOS.forEach((q, k) => {
      const plano = !q.incX
      const incX = q.incX + (plano ? -haciaY * 0.42 : Math.sin(s * 0.3 + k) * 0.14 - haciaY * 0.5)
      const incY = haciaX * (plano ? 0.42 : 0.5)
      const angulo = giro * q.giro
      const radio = q.radio * (0.6 + 0.4 * forma)
      const [ci, si] = [Math.cos(incX), Math.sin(incX)]
      const [cz, sz] = [Math.cos(q.incZ), Math.sin(q.incZ)]
      const [cy2, sy2] = [Math.cos(incY), Math.sin(incY)]
      const en = (a: number, lejania = 1) => {
        const ax = Math.cos(a + angulo) * radio * lejania
        const ay = Math.sin(a + angulo) * radio * lejania
        const by = ay * ci
        const bz = ay * si
        const dx = ax * cz - by * sz
        const dy = ax * sz + by * cz
        const ex = dx * cy2 + bz * sy2
        const ez = bz * cy2 - dx * sy2
        const cercania = R / (1 - ez * 0.22)
        return { px: cx + ex * cercania, py: cy + dy * cercania, z: ez }
      }

      if (q.marcas) {
        const cortas: { px: number; py: number }[] = []
        const largas: { px: number; py: number }[] = []
        for (let i = 0; i < q.marcas; i++) {
          const a = (i / q.marcas) * VUELTA
          if (i % 10) cortas.push(en(a), en(a, 1.022))
          else largas.push(en(a), en(a, 1.05))
        }
        x!.lineWidth = 1
        x!.strokeStyle = `rgba(${q.color},${0.5 * forma})`
        lineas(cortas)
        x!.lineWidth = 1.6
        x!.strokeStyle = `rgba(170,232,255,${0.85 * forma})`
        lineas(largas)
      }

      // Lo que pasa por detrás del núcleo, más tenue
      const opacidad = plano ? (q.marcas ? 0.28 : 0.75) : 0.9
      for (const detras of plano ? [false] : [true, false]) {
        x!.beginPath()
        for (const [desde, hasta] of q.arcos) {
          const largo = (hasta - desde) * forma
          const tramos = Math.max(1, Math.ceil(largo / 0.06))
          let sigue = false
          for (let i = 0; i <= tramos; i++) {
            const p = en(desde + (largo * i) / tramos)
            const va = plano || p.z < -0.02 === detras
            if (va && sigue) x!.lineTo(p.px, p.py)
            else if (va) x!.moveTo(p.px, p.py)
            sigue = va
          }
        }
        x!.strokeStyle = `rgba(${q.color},${(detras ? 0.22 : opacidad) * forma})`
        x!.lineWidth = q.grosor * (detras ? 0.7 : 1) * Math.sqrt(R / 290)
        x!.stroke()
      }
      if (!plano) {
        x!.globalAlpha = forma
        for (const [desde] of q.arcos.slice(0, 2)) {
          const p = en(desde)
          if (p.z > -0.1) luzEn(p.px, p.py, 11)
        }
        x!.globalAlpha = 1
      }
    })
    dibujarVoz(s, forma, haciaX, haciaY)
  }

  /** Las barras alrededor del centro, como una voz: crecen cuando el puntero está encima */
  function dibujarVoz(s: number, forma: number, haciaX: number, haciaY: number) {
    voz += (encima * 0.7 + 0.3 - voz) * 0.06
    const base = R * 0.6
    const ox = cx + haciaX * R * 0.03
    const oy = cy + haciaY * R * 0.03
    const barras: { px: number; py: number }[] = []
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * VUELTA - giro * 0.05
      const fuerza =
        Math.sin(a * 3 + s * 2.1) * Math.sin(a * 7 - s * 3.3) * 0.75 +
        Math.sin(a * 2 - s * 1.4) * 0.45
      const punta = base + R * 0.1 * voz * forma * Math.abs(fuerza) + 1.2
      const [ca, sa] = [Math.cos(a), Math.sin(a)]
      barras.push({ px: ox + ca * base, py: oy + sa * base })
      barras.push({ px: ox + ca * punta, py: oy + sa * punta })
    }
    x!.strokeStyle = `rgba(150,226,255,${0.62 * forma})`
    x!.lineWidth = Math.max(1, R * 0.007)
    lineas(barras)
  }

  function dibujarRed(forma: number) {
    if (forma > 0.5) {
      const grupos: Punto[][] = [[], [], [], [], [], []]
      for (const [a, b] of uniones) {
        const v = ((a.brillo + b.brillo) * 0.3 + (a.luz + b.luz) * 0.45) * (forma - 0.5) * 2
        if (v > 0.04) grupos[Math.min(5, Math.floor(v * 6))].push(a, b)
      }
      grupos.forEach((grupo, n) => {
        x!.strokeStyle =
          n > 3 ? `rgba(150,226,255,${0.35 + n * 0.09})` : `rgba(64,150,255,${0.12 + n * 0.15})`
        x!.lineWidth = n > 3 ? 1.1 : 0.8
        lineas(grupo)
      })
    }
    // Tres colores por cuatro brillos
    const grupos: Punto[][] = Array.from({ length: 12 }, () => [])
    for (const p of puntos) {
      const color = p.luz > 0.35 ? 8 : p.azar > 0.86 ? 4 : 0
      grupos[color + Math.min(3, Math.floor((p.brillo + p.luz * 0.6) * 4))].push(p)
    }
    const escala = (R / 290) ** 0.4
    grupos.forEach((grupo, n) => {
      x!.fillStyle = ['#4ea6ff', '#a9e3ff', '#e6f8ff'][n >> 2]
      x!.globalAlpha = 0.16 + (n & 3) * 0.27
      x!.beginPath()
      for (const p of grupo) {
        const r = (0.7 + p.brillo * 1.15 + p.luz * 1.7) * escala
        // Los más chicos, cuadrados: no se nota y cuesta mucho menos
        if (r < 1.25) x!.rect(p.px - r * 0.88, p.py - r * 0.88, r * 1.76, r * 1.76)
        else {
          x!.moveTo(p.px + r, p.py)
          x!.arc(p.px, p.py, r, 0, VUELTA)
        }
      }
      x!.fill()
    })
    for (const p of puntos) {
      if ((p.luz > 0.45 && p.azar > 0.62) || (p.azar > 0.965 && p.pz > 0)) {
        x!.globalAlpha = 0.28 + p.luz * 0.3
        luzEn(p.px, p.py, (8 + p.luz * 11) * Math.min(1, R / 270))
      }
    }
    x!.globalAlpha = 1
  }

  /** Las señales que viajan de un punto a otro */
  function dibujarSenales(pasaron: number) {
    for (const senal of senales) {
      senal.avance += (pasaron / 520) * (1 + encima)
      if (senal.avance >= 1) {
        if (senal.a >= 0) senal.de = senal.a
        const { vecinos } = puntos[senal.de]
        senal.a = vecinos[Math.floor(Math.random() * vecinos.length)]
        senal.avance = 0
      }
      const de = puntos[senal.de]
      const a = puntos[senal.a]
      const z = de.pz + (a.pz - de.pz) * senal.avance
      if (z > 0) {
        x!.globalAlpha = Math.min(1, z * 2)
        luzEn(de.px + (a.px - de.px) * senal.avance, de.py + (a.py - de.py) * senal.avance, 9)
      }
    }
    x!.globalAlpha = 1
  }

  /** Lleva el núcleo del centro a su lugar; devuelve cuánto avanzó, de 0 a 1 */
  function viajar(t: number) {
    if (!desdeElCentro || quieto) return 1
    const avance = salida ? entre((t - salida) / DURACION_VIAJE, 0, 1) : 0
    const k = avance < 0.5 ? 4 * avance ** 3 : 1 - (2 - 2 * avance) ** 3 / 2
    const inicial = anchoEnCentro(ancho) / 1.75
    cx = ancho / 2 + (destino.cx - ancho / 2) * k
    cy = alto / 2 + (destino.cy - alto / 2) * k
    R = inicial + (destino.R - inicial) * k
    return avance
  }

  function dibujar(t: number, pasaron = 0) {
    const s = t / 1000
    const avance = viajar(t)
    simbolo += (metaSimbolo - simbolo) * (1 - Math.exp(-pasaron / 420))
    const forma = 1 - simbolo
    encima += ((lejos(cx, cy) < R * 1.25 ? 1 : 0) - encima) * 0.08
    rotacion += pasaron * 0.00022 * (1 - encima * 0.6)
    giro += (pasaron / 1000) * (1 + encima * 1.6)
    desvio += (((encima * (mira.x - cx)) / R) * 0.55 - desvio) * 0.07
    inclinacion += (-0.25 - ((encima * (mira.y - cy)) / R) * 0.45 - inclinacion) * 0.07
    ondas = ondas.filter((o) => t - o.desde < DURACION_ONDA)

    x!.clearRect(0, 0, ancho, alto)
    if (avance > 0.35) dibujarConstelacion(s, (avance - 0.35) / 0.65)
    dibujarLuz(s, forma)
    ubicarPuntos(t, forma)
    if (forma > 0.02) dibujarAnillos(s, forma)
    dibujarRed(forma)
    if (forma > 0.8 && !quieto) dibujarSenales(pasaron)
  }

  function seguir(t: number) {
    cuadro = requestAnimationFrame(seguir)
    if (!ancho) return
    const pasaron = Math.min(50, t - anterior)
    par = !par
    if (ahorro > 1 && par) return
    anterior = t
    dibujar(t, pasaron)
    // Si el equipo no alcanza a dibujarlo con soltura, se le quita detalle
    demora += (pasaron - demora) * 0.03
    if (ahorro < 2 && demora > 30) {
      ahorro++
      demora = 16
    }
  }

  const mover = (e: PointerEvent) => {
    const origen = lienzo.getBoundingClientRect()
    raton = mira = { x: e.clientX - origen.left, y: e.clientY - origen.top }
  }
  const soltar = () => {
    raton = { x: FUERA, y: FUERA }
  }

  const alMedir = new ResizeObserver(medir)
  alMedir.observe(lienzo)
  alMedir.observe(zonas.titulo)
  signal.addEventListener('abort', () => alMedir.disconnect())
  medir()

  if (!quieto) {
    addEventListener('pointermove', mover, { signal, passive: true })
    addEventListener(
      'pointerdown',
      (e) => {
        mover(e)
        const enTarjeta = e.target instanceof Node && zonas.tarjeta.contains(e.target)
        if (!enTarjeta && lejos(cx, cy) < R * 1.1) {
          ondas.push({ ...raton, desde: performance.now() })
        }
      },
      { signal, passive: true },
    )
    // Al levantar el dedo ya no hay puntero
    addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && soltar(), { signal })
    document.documentElement.addEventListener('pointerleave', soltar, { signal })

    let espera = 0
    signal.addEventListener('abort', () => {
      cancelAnimationFrame(cuadro)
      clearTimeout(espera)
    })
    const empezar = () => {
      if (signal.aborted) return
      anterior = performance.now()
      cuadro = requestAnimationFrame(seguir)
    }
    formarSimbolo(puntos)
      .then(() => {
        simbolo = metaSimbolo = 1
        espera = window.setTimeout(
          () => {
            metaSimbolo = 0
            salida = performance.now()
          },
          desdeElCentro ? PAUSA_CENTRO : PAUSA_SIMBOLO,
        )
      })
      // Sin el símbolo, empieza directamente como núcleo
      .catch(() => {
        salida = performance.now()
      })
      .finally(empezar)
  }

  return () => apagar.abort()
}
