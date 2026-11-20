import { BarcodeFormat, EncodeHintType, QRCodeWriter } from '@zxing/library';

/** Datos de una etiqueta (GET /api/inventario/equipos/etiquetas) */
export interface EquipoEtiqueta {
  etiqueta: string;
  numeroSerie: string | null;
  tipo: string | null;
  modelo: string | null;
  empresa: { razonSocial: string; logoUrl: string | null } | null;
}

export interface DatosEtiquetas {
  equipos: EquipoEtiqueta[];
  total: number;
  recortado: boolean;
  maximo: number;
}

export interface TamanoEtiqueta {
  id: string;
  nombre: string;
  ancho: number;
  alto: number;
}

/** El primero es el de por defecto: 62×29 = cinta Brother QL DK-11209 (la que usa TI) */
export const TAMANOS_ETIQUETA: TamanoEtiqueta[] = [
  { id: '62x29', nombre: '62 × 29 mm', ancho: 62, alto: 29 },
  { id: '60x30', nombre: '60 × 30 mm', ancho: 60, alto: 30 },
  { id: '50x25', nombre: '50 × 25 mm', ancho: 50, alto: 25 },
];

/** La misma clave que v1, así se recuerda el tamaño elegido */
const CLAVE_TAMANO = 'nexus.etiquetas.tamano.v2';

export function tamanoGuardado(): TamanoEtiqueta {
  try {
    const id = localStorage.getItem(CLAVE_TAMANO);
    return TAMANOS_ETIQUETA.find((t) => t.id === id) ?? TAMANOS_ETIQUETA[0];
  } catch {
    return TAMANOS_ETIQUETA[0];
  }
}

export function guardarTamano(tamano: TamanoEtiqueta): void {
  try {
    localStorage.setItem(CLAVE_TAMANO, tamano.id);
  } catch {
    // Sin almacenamiento (modo privado): se usa el de por defecto la próxima vez
  }
}

function escapar(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * QR vectorial (SVG) con solo el texto de la etiqueta, como v1: corrección M (tolera ~15 % de daño)
 * y un módulo de margen.
 */
export function qrSvg(texto: string, tamano: string): string {
  const pistas = new Map<EncodeHintType, unknown>([
    [EncodeHintType.MARGIN, 1],
    [EncodeHintType.ERROR_CORRECTION, 'M'],
  ]);
  // Con ancho y alto 0 la matriz sale a escala 1: un punto por módulo
  const matriz = new QRCodeWriter().encode(texto, BarcodeFormat.QR_CODE, 0, 0, pistas);
  const n = matriz.getWidth();
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (matriz.get(x, y)) {
        d += `M${x} ${y}h1v1h-1z`;
      }
    }
  }

  return `<svg viewBox="0 0 ${n} ${n}" width="${tamano}" height="${tamano}" shape-rendering="crispEdges" role="img" aria-label="Código QR de ${escapar(texto)}"><path d="${d}" fill="#000"/></svg>`;
}

/**
 * La etiqueta física (EtiquetaEquipo de v1) como HTML con estilos en línea, para que se vea igual
 * en la vista previa y en el iframe de impresión. Las medidas base son de 60×30 mm y se escalan por
 * el lado más ajustado.
 */
export function htmlEtiqueta(equipo: EquipoEtiqueta, tamano: TamanoEtiqueta): string {
  const s = Math.min(tamano.ancho / 60, tamano.alto / 30);
  const mm = (valor: number) => `${(valor * s).toFixed(2)}mm`;
  const relleno = 1.8;
  const banda = 3.2;
  const separacion = 1.2;
  const qr = (tamano.alto - (relleno * 2 + banda + separacion) * s) / s;
  // Pensado para 10 caracteres (OSFCMP0010); si es más largo se achica para no salirse
  const fuenteCodigo = 4.6 * Math.min(1, 10 / Math.max(equipo.etiqueta.length, 1));
  const recortar = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';

  const logo = equipo.empresa?.logoUrl
    ? `<img src="${escapar(equipo.empresa.logoUrl)}" alt="${escapar(equipo.empresa.razonSocial)}" style="max-width:100%;max-height:${mm(5.6)};object-fit:contain;object-position:left">`
    : `<span style="${recortar}font-weight:700;text-transform:uppercase;font-size:${mm(2.4)}">${escapar(equipo.empresa?.razonSocial ?? '')}</span>`;
  // Marca y modelo (o el tipo, si el equipo no los tiene) y debajo la serie
  const primeraLinea = equipo.modelo || equipo.tipo || 'Sin marca ni modelo';
  const fuenteMarca = 2.4 * Math.min(1, 20 / Math.max(primeraLinea.length, 1));
  const segundaLinea = equipo.numeroSerie ? `S/N: ${equipo.numeroSerie}` : (equipo.modelo ? (equipo.tipo ?? '') : '');

  return `
<div class="etiqueta" style="position:relative;display:flex;flex-direction:column;flex-shrink:0;overflow:hidden;box-sizing:border-box;background:#fff;color:#000;width:${tamano.ancho}mm;height:${tamano.alto}mm;padding:${mm(relleno)};font-family:Arial,Helvetica,sans-serif">
  <div style="display:flex;flex:1;min-height:0;gap:${mm(1.6)}">
    <div style="display:flex;flex:1;min-width:0;flex-direction:column;justify-content:space-between">
      <div style="display:flex;align-items:center;height:${mm(5.6)}">${logo}</div>
      <div style="min-width:0">
        <div style="font-weight:600;text-transform:uppercase;line-height:1;font-size:${mm(1.9)}">Código</div>
        <div style="white-space:nowrap;font-weight:800;line-height:1.25;letter-spacing:-0.025em;font-size:${mm(fuenteCodigo)}">${escapar(equipo.etiqueta)}</div>
      </div>
      <div style="min-width:0;line-height:1.25">
        <div style="${recortar}font-weight:700;text-transform:uppercase;font-size:${mm(fuenteMarca)}">${escapar(primeraLinea)}</div>
        <div style="${recortar}font-size:${mm(1.9)}">${escapar(segundaLinea)}</div>
      </div>
    </div>
    <div style="display:flex;flex-shrink:0;align-items:center">${qrSvg(equipo.etiqueta, mm(qr))}</div>
  </div>
  <div style="display:flex;flex-shrink:0;align-items:center;justify-content:center;box-sizing:border-box;border:1px solid #000;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;height:${mm(banda)};margin-top:${mm(separacion)};font-size:${mm(1.9)};background-image:radial-gradient(#000 0.6px,transparent 0.6px);background-size:${mm(0.9)} ${mm(0.9)}">
    <span style="background:#fff;padding:0 1.5mm">No remover</span>
  </div>
</div>`;
}

/**
 * Imprime desde un iframe oculto (window.print() de la página imprimiría toda la app): solo las
 * etiquetas, con @page del tamaño de la etiqueta y una por hoja.
 */
export async function imprimirEtiquetas(equipos: EquipoEtiqueta[], tamano: TamanoEtiqueta): Promise<void> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument!;
  const ventana = iframe.contentWindow!;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><base href="${escapar(document.baseURI)}"><title>Etiquetas</title><style>
    @page { size: ${tamano.ancho}mm ${tamano.alto}mm; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .etiqueta { break-after: page; page-break-after: always; }
    .etiqueta:last-child { break-after: auto; page-break-after: auto; }
  </style></head><body>${equipos.map((equipo) => htmlEtiqueta(equipo, tamano)).join('')}</body></html>`);
  doc.close();

  // Esperar los logos antes de abrir el diálogo (sin bloquear si alguno no carga)
  await Promise.all(
    Array.from(doc.images).map(
      (imagen) =>
        new Promise<void>((listo) => {
          if (imagen.complete) {
            return listo();
          }
          imagen.addEventListener('load', () => listo(), { once: true });
          imagen.addEventListener('error', () => listo(), { once: true });
          setTimeout(listo, 3000);
        }),
    ),
  );

  let limpiado = false;
  const limpiar = () => {
    if (!limpiado) {
      limpiado = true;
      iframe.remove();
    }
  };
  ventana.addEventListener('afterprint', () => setTimeout(limpiar, 0), { once: true });
  setTimeout(limpiar, 60_000); // por si el navegador no avisa al terminar
  ventana.focus();
  ventana.print();
}

/** Etiquetas de un rango que se pueden pedir de una vez */
export const MAXIMO_RANGO = 500;

/**
 * Las etiquetas de un rango, "PLXCMP0012" a "PLXCMP0024": mismo prefijo, el número va de uno a otro y se rellena con
 * ceros como el de "desde". Devuelve el error para mostrar si no es un rango válido.
 */
export function etiquetasDelRango(desde: string, hasta: string): { etiquetas: string[] } | { error: string } {
  const inicio = /^([A-Z]+)(\d+)$/.exec(desde.trim().toUpperCase());
  const fin = /^([A-Z]+)(\d+)$/.exec(hasta.trim().toUpperCase());
  if (!inicio || !fin) {
    return { error: 'Escribe las dos etiquetas completas, por ejemplo PLXCMP0012 y PLXCMP0024.' };
  }
  if (inicio[1] !== fin[1]) {
    return { error: `Las dos etiquetas deben empezar igual (${inicio[1]} y ${fin[1]} no coinciden).` };
  }
  const [a, b] = [Number(inicio[2]), Number(fin[2])].sort((x, y) => x - y);
  if (b - a + 1 > MAXIMO_RANGO) {
    return { error: `El rango tiene ${b - a + 1} etiquetas: el máximo es ${MAXIMO_RANGO}.` };
  }
  const ancho = inicio[2].length;

  return { etiquetas: Array.from({ length: b - a + 1 }, (_, i) => inicio[1] + String(a + i).padStart(ancho, '0')) };
}
