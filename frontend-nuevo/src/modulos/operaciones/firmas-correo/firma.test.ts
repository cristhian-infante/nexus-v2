import { describe, expect, it } from 'vitest'
import {
  alinear,
  type CampoFirma,
  chocaConOtro,
  datosParaDibujar,
  type DatosFirma,
  SIN_ESCRIBIR,
  formatearCelular,
  mayusculasIniciales,
  nombreDelArchivo,
  textoDelCampo,
} from './firma'

const DAHALLANA: DatosFirma = {
  personaId: 1,
  nombres: 'DAHALLANA MARIA',
  apellidos: 'ALVAREZ FLORES',
  cargo: 'AUXILIAR DE TESORERIA',
  correo: 'Dahallana.Alvarez@OSF.pe',
  direccion: 'MANUEL OLGUIN 211 - OF. 1201\nSURCO, LIMA, PERÚ',
  sede: 'Oficina Surco',
  empresa: 'OCEANO SEAFOOD S.A.',
  empresaId: 1,
  nombreFirma: null,
  sedeId: 21,
  celular: '959745039',
}

function campo(cambios: Partial<CampoFirma>): CampoFirma {
  return { id: 'a', tipo: 'nombre', x: 0, y: 0, tamano: 20, color: '#000000', ...cambios }
}

describe('firma de correo', () => {
  it('lo que TI ajustó solo para esa persona gana al teléfono, la web y la dirección de su sede', () => {
    const sede = [
      {
        id: 'u1',
        direccion: 'Av. Sede 1',
        telefono: '+51 700 0000',
        web: 'www.osf.pe',
        sedeIds: [21],
      },
    ]
    expect(textoDelCampo(campo({ tipo: 'telefono' }), DAHALLANA, sede)).toBe('+51 700 0000')
    const ajustada = {
      ...DAHALLANA,
      telefono: '+51 1 700 1111',
      web: 'www.plx.pe',
      direccionFirma: 'Calle Propia 9',
    }
    expect(textoDelCampo(campo({ tipo: 'telefono' }), ajustada, sede)).toBe('+51 1 700 1111')
    expect(textoDelCampo(campo({ tipo: 'web' }), ajustada, sede)).toBe('www.plx.pe')
    expect(textoDelCampo(campo({ tipo: 'direccion' }), ajustada, sede)).toBe('Calle Propia 9')
  })

  it('pone mayúsculas iniciales y deja en minúscula las palabras cortas', () => {
    expect(mayusculasIniciales('AUXILIAR DE TESORERIA')).toBe('Auxiliar de Tesoreria')
    expect(mayusculasIniciales('de la planta')).toBe('De la Planta')
  })

  it('en el puesto las siglas se quedan en mayúsculas', () => {
    expect(
      textoDelCampo(campo({ tipo: 'cargo', formato: 'titulo' }), {
        ...DAHALLANA,
        cargo: 'ASISTENTE DE INFRAESTRUCTURA TI',
      }),
    ).toBe('Asistente de Infraestructura TI')
  })

  it('el nombre puede ser un nombre y un apellido, o el que la persona eligió para su firma', () => {
    expect(
      textoDelCampo(
        campo({ formato: 'titulo', soloPrimerNombre: true, soloPrimerApellido: true }),
        DAHALLANA,
      ),
    ).toBe('Dahallana Alvarez')
    expect(
      textoDelCampo(campo({ formato: 'titulo' }), {
        ...DAHALLANA,
        nombreFirma: 'dahallana alvarez',
      }),
    ).toBe('Dahallana Alvarez')
    expect(textoDelCampo(campo({ tipo: 'icono', icono: 'linkedin' }), DAHALLANA)).toBe('')
  })

  it('arma el nombre con todos los nombres o solo el primero, con el formato elegido', () => {
    expect(textoDelCampo(campo({ formato: 'titulo' }), DAHALLANA)).toBe(
      'Dahallana Maria Alvarez Flores',
    )
    expect(textoDelCampo(campo({ formato: 'titulo', soloPrimerNombre: true }), DAHALLANA)).toBe(
      'Dahallana Alvarez Flores',
    )
    expect(textoDelCampo(campo({ tipo: 'cargo', formato: 'mayusculas' }), DAHALLANA)).toBe(
      'AUXILIAR DE TESORERIA',
    )
  })

  it('el correo va en minúsculas, la dirección conserva sus dos líneas y el texto es el de la plantilla', () => {
    expect(textoDelCampo(campo({ tipo: 'correo', formato: 'mayusculas' }), DAHALLANA)).toBe(
      'dahallana.alvarez@osf.pe',
    )
    expect(textoDelCampo(campo({ tipo: 'direccion', formato: 'titulo' }), DAHALLANA)).toBe(
      'Manuel Olguin 211 - Of. 1201\nSurco, Lima, Perú',
    )
    expect(textoDelCampo(campo({ tipo: 'texto', texto: '+51 716 6601' }), DAHALLANA)).toBe(
      '+51 716 6601',
    )
  })

  it('la dirección, el teléfono y la web salen de los de su sede', () => {
    const ubicaciones = [
      {
        id: 'lima',
        direccion: 'Manuel Olguin 211',
        telefono: '+51 716 6601',
        web: 'www.osf.pe',
        sedeIds: [3],
      },
      {
        id: 'piura',
        direccion: 'Av. Ramón Mujica 108',
        telefono: '+073 - 326112',
        web: null,
        sedeIds: [21],
      },
    ]
    expect(textoDelCampo(campo({ tipo: 'direccion' }), DAHALLANA, ubicaciones)).toBe(
      'Av. Ramón Mujica 108',
    )
    expect(textoDelCampo(campo({ tipo: 'telefono' }), DAHALLANA, ubicaciones)).toBe('+073 - 326112')
    // Su sede no tiene web: el dato queda vacío (y su ícono no se dibuja)
    expect(textoDelCampo(campo({ tipo: 'web' }), DAHALLANA, ubicaciones)).toBe('')
    // Sin persona, la primera dirección (para acomodar la plantilla)
    expect(textoDelCampo(campo({ tipo: 'web' }), null, ubicaciones)).toBe('www.osf.pe')
  })

  it('el celular es el de su línea, con el formato de Perú; sin línea no sale', () => {
    expect(textoDelCampo(campo({ tipo: 'celular' }), DAHALLANA)).toBe('+51 959 745 039')
    expect(textoDelCampo(campo({ tipo: 'celular' }), { ...DAHALLANA, celular: null })).toBe('')
    expect(formatearCelular('016166000')).toBe('016166000')
  })

  it('sin persona muestra un ejemplo para acomodar la plantilla', () => {
    expect(textoDelCampo(campo({ tipo: 'cargo' }), null)).toBe('Cargo de la persona')
  })

  it('el archivo lleva el primer nombre y el primer apellido, sin tildes', () => {
    expect(nombreDelArchivo({ ...DAHALLANA, nombres: 'José Luis', apellidos: 'Peña Ríos' })).toBe(
      'firma-jose-pena.png',
    )
  })

  it('lo escrito gana al dato de siempre, y sin nada se ven los ejemplos', () => {
    expect(datosParaDibujar(SIN_ESCRIBIR, null)).toBeNull()
    const ajustada = datosParaDibujar({ ...SIN_ESCRIBIR, cargo: ' Tesorera ' }, DAHALLANA)
    expect(ajustada).toMatchObject({
      cargo: 'Tesorera',
      correo: DAHALLANA.correo,
      nombreFirma: null,
    })
    const aMano = datosParaDibujar({ ...SIN_ESCRIBIR, nombre: 'Rosa Peña' }, null)
    expect(textoDelCampo(campo({}), aMano)).toBe('Rosa Peña')
    expect(textoDelCampo(campo({ tipo: 'telefono' }), aMano)).toBe('')
    expect(nombreDelArchivo(aMano)).toBe('firma-rosa-pena.png')
  })

  it('al arrastrar se pega a los otros datos y no se monta encima', () => {
    const cajas = [
      { id: 'a', x: 50, y: 20, ancho: 100, alto: 20 },
      { id: 'b', x: 200, y: 100, ancho: 80, alto: 20 },
    ]
    expect(alinear(cajas, 'b', 53, 100, 8)).toEqual({ x: 50, y: 100, guiaX: 50, guiaY: null })
    expect(alinear(cajas, 'b', 90, 100, 8).guiaX).toBeNull()
    expect(chocaConOtro(cajas, 'b', 60, 25)).toBe(true)
    expect(chocaConOtro(cajas, 'b', 50, 40)).toBe(false)
  })
})
