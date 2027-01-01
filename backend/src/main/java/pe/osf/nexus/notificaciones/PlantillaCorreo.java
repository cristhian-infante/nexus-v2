package pe.osf.nexus.notificaciones;

import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.imageio.ImageIO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ImagenDeCorreo;
import pe.osf.nexus.comun.Marca;
import pe.osf.nexus.notificaciones.DisenoCorreo.Avance;
import pe.osf.nexus.notificaciones.DisenoCorreo.Ficha;
import pe.osf.nexus.notificaciones.DisenoCorreo.Paso;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;

/**
 * El HTML de los correos. Va con tablas y estilos en línea porque Outlook para Windows no entiende otra cosa; todo lo que
 * hay que leer y el botón son texto, así que sirve aunque el programa de correo no muestre las imágenes. Los dibujos
 * (recursos de {@code correo/}, uno por figura y situación) van dentro del correo; se vuelven a generar con
 * {@code docs/dibujos-correo}.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class PlantillaCorreo {

    static final String LEMA = "Todo conectado. Todo respaldado.";
    /** El dibujo de lo que no se reconoce */
    private static final String FIGURA_DE_RESERVA = "documento";
    private static final int MAXIMO_CITA = 400;
    private static final int ANCHO_FOTO = 152;
    private static final int ALTO_FOTO = 128;
    private static final String TINTA = "#10264f";
    private static final String GRIS = "#53658a";
    /** La franja del logo: el modo oscuro de los correos cambia los fondos claros, pero este lo respeta. Va también como degradado, que nunca se cambia */
    private static final String NOCHE = "#04123a";
    private static final String AZUL = "#0a46c4";
    private static final String LETRA = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;";

    private final Archivos archivos;
    private final Map<String, byte[]> recursos = new ConcurrentHashMap<>();

    public record Armado(String html, List<ImagenDeCorreo> imagenes) {
    }

    /** @param nombre el de quien lo recibe, para llamarlo por su nombre ("" si no se sabe) */
    public Armado armar(String nombre, Correo correo) {
        var d = correo.diseno() == null ? sencillo(correo) : correo.diseno();
        String boton = d.boton() == null ? correo.textoBoton() : d.boton();
        var imagenes = new ArrayList<ImagenDeCorreo>();
        imagenes.add(new ImagenDeCorreo("logo", "image/png", recurso("logo.png")));
        imagenes.add(new ImagenDeCorreo("dibujo", "image/gif", dibujo(d.figura(), d.situacion())));

        String frase = conNombre(d.frase(), nombre);
        var cuerpo = new StringBuilder();
        cuerpo.append(encabezado(d, frase)).append(pasos(d));
        if (d.ficha() != null) {
            imagenes.add(miniatura(d.ficha()));
            cuerpo.append(fila(ficha(d.ficha(), correo.url())));
        }
        if (d.cita() != null) {
            cuerpo.append(fila(cita(d)));
        }
        if (correo.url() != null && boton != null) {
            cuerpo.append(fila(boton(correo.url(), boton)));
        }
        if (d.ayuda() != null) {
            cuerpo.append(fila(parrafo(d.ayuda())));
        }
        if (d.referencia() != null) {
            cuerpo.append(fila(parrafo(d.referencia())));
        }

        return new Armado(pagina(frase, cuerpo.toString()), List.copyOf(imagenes));
    }

    /** Un aviso sin diseño propio: su título y su mensaje, con la misma forma */
    private static DisenoCorreo sencillo(Correo c) {
        return DisenoCorreo.de(Situacion.EN_CURSO, FIGURA_DE_RESERVA, c.asunto().replaceFirst("^\\[[^]]*]\\s*", ""), c.mensaje())
                .conCita("Detalle", c.detalle()).conReferencia(c.destacado());
    }

    static String conNombre(String frase, String nombre) {
        String texto = frase.replace("{app}", Marca.nombre());

        return nombre.isBlank() ? EnPalabras.inicial(texto.replace("{nombre}, ", "")) : texto.replace("{nombre}", nombre);
    }

    // ── Partes ────────────────────────────────────────────────────────────────

    private static String pagina(String resumen, String cuerpo) {
        String app = e(Marca.nombre());

        return """
                <!DOCTYPE html>
                <html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\
                <meta name="format-detection" content="telephone=no"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>%s</title>
                <style>@media only screen and (max-width:620px){.fo{padding:0!important}.la{padding-left:20px!important;padding-right:20px!important}\
                .im,.tx{display:block!important;width:100%%!important;box-sizing:border-box}.im{padding:14px 0 0!important}.tx{padding:4px 20px 24px!important}\
                .ti{font-size:26px!important}.lo{padding-left:20px!important}.pa{font-size:13px!important}}</style></head>
                <body style="margin:0;padding:0;background:#e9eef6">
                <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">%s</div>
                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" bgcolor="#e9eef6"><tr><td class="fo" align="center" style="padding:26px 12px">
                <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%%;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden">
                <tr><td class="lo" bgcolor="%s" style="padding:18px 34px;background:%s linear-gradient(%s,%s)"><img src="cid:logo" width="340" height="56" alt="%s" style="display:block;border:0;max-width:100%%;height:auto;%sfont-size:26px;font-weight:700;color:#ffffff"></td></tr>
                %s<tr><td height="30" style="height:30px;font-size:0;line-height:0">&nbsp;</td></tr>
                <tr><td class="la" bgcolor="%s" style="padding:22px 34px;background:%s;%sfont-size:13px;line-height:1.5;color:#dbe9ff"><span style="font-size:18px;font-weight:700;color:#ffffff">%s</span><br>Aviso automático de %s. Elige cuáles recibir en Mi perfil.</td></tr>
                </table></td></tr></table></body></html>
                """.formatted(app, e(resumen), NOCHE, NOCHE, NOCHE, NOCHE, app, LETRA, cuerpo, AZUL, AZUL, LETRA, LEMA, app);
    }

    /** La franja de color. La tabla va de derecha a izquierda: en el celular el dibujo queda arriba y el titular debajo */
    private static String encabezado(DisenoCorreo d, String frase) {
        String fondo = d.situacion().fondo;

        return """
                <tr><td bgcolor="%s" style="background:%s"><table role="presentation" dir="rtl" width="100%%" cellpadding="0" cellspacing="0" border="0"><tr>
                <td class="im" dir="ltr" width="250" align="center" valign="middle" style="padding:8px 0"><img src="cid:dibujo" width="240" height="222" alt="" style="display:block;border:0;margin:0 auto"></td>
                <td class="tx" dir="ltr" align="left" valign="middle" style="padding:20px 0 20px 34px;%scolor:%s"><h1 class="ti" style="margin:0 0 12px;font-size:30px;line-height:1.15;font-weight:700;letter-spacing:-.5px;color:%s">%s</h1><p style="margin:0;font-size:16px;line-height:1.5;color:#2c4069">%s</p></td>
                </tr></table></td></tr>
                """.formatted(fondo, fondo, LETRA, TINTA, TINTA, e(d.titular()), e(frase));
    }

    private static String pasos(DisenoCorreo d) {
        if (d.pasos().isEmpty()) {
            return "";
        }
        int ancho = 100 / d.pasos().size();
        var celdas = new StringBuilder();
        for (int i = 0; i < d.pasos().size(); i++) {
            Paso p = d.pasos().get(i);
            boolean ultimo = i == d.pasos().size() - 1;
            String color = p.avance() == Avance.HECHO ? AZUL : "#d9e2ef";
            String punto = p.avance() == Avance.ACTUAL
                    ? "<div style=\"width:8px;height:8px;border:5px solid " + d.situacion().pasoActual + ";border-radius:9px;background:#ffffff;font-size:0;line-height:0\">&nbsp;</div>"
                    : "<div style=\"width:18px;height:18px;border-radius:9px;background:" + color + ";font-size:0;line-height:0\">&nbsp;</div>";
            String raya = ultimo ? "&nbsp;"
                    : "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td height=\"4\" bgcolor=\"" + color
                            + "\" style=\"height:4px;font-size:0;line-height:0;background:" + color + "\">&nbsp;</td></tr></table>";
            celdas.append("""
                    <td width="%d%%" valign="top" style="width:%d%%"><table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0"><tr>\
                    <td width="18" style="width:18px">%s</td><td valign="middle" style="font-size:0;line-height:0">%s</td></tr>\
                    <tr><td colspan="2" class="pa" style="padding:8px 10px 0 0;%sfont-size:14px;line-height:1.35;color:%s"><b style="color:%s">%s</b><br>%s</td></tr></table></td>
                    """.formatted(ancho, ancho, punto, raya, LETRA, p.avance() == Avance.ACTUAL ? TINTA : GRIS, p.avance() == Avance.FALTA ? GRIS : TINTA,
                    e(p.titulo()), e(p.detalle())));
        }

        return fila("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr>" + celdas + "</tr></table>");
    }

    private static String ficha(Ficha f, String url) {
        var html = new StringBuilder("""
                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f6fd" style="background:#f1f6fd;border-radius:12px"><tr>
                <td width="76" style="width:76px;padding:14px 0 14px 14px"><img src="cid:equipo" width="76" height="64" alt="" style="display:block;border:0;border-radius:8px"></td>
                <td valign="middle" style="padding:14px 14px 14px 16px;%sfont-size:14px;line-height:1.4;color:%s"><b style="font-size:17px;color:%s">%s</b>""".formatted(LETRA,
                GRIS, TINTA, e(f.nombre())));
        if (f.dato() != null) {
            html.append("<br>").append(e(f.dato()));
            if (f.valor() != null) {
                html.append(" <b style=\"font-size:16px;color:").append(TINTA).append(";white-space:nowrap\">").append(e(f.valor())).append("</b>");
            }
        }
        html.append("</td></tr>");
        if (f.pista() != null) {
            html.append(bajoLaFicha(e(f.pista()) + (f.guia() == null || url == null ? ""
                    : " <a href=\"" + e(conGuia(url)) + "\" style=\"color:" + AZUL + ";font-weight:600;white-space:nowrap\">" + e(f.guia()) + "</a>")));
        }
        if (f.ademas() != null && !f.ademas().isEmpty()) {
            var ademas = new StringBuilder("<b style=\"color:" + TINTA + "\">" + e(f.tituloAdemas()) + "</b> ");
            for (String cosa : f.ademas()) {
                ademas.append("<span style=\"display:inline-block;background:#ffffff;border-radius:6px;padding:3px 10px;margin:2px 2px 2px 0\">").append(e(cosa))
                        .append("</span> ");
            }
            html.append(bajoLaFicha(ademas.toString()));
        }

        return html.append("</table>").toString();
    }

    private static String bajoLaFicha(String contenido) {
        return "<tr><td colspan=\"2\" style=\"padding:0 14px 14px\"><div style=\"border-top:1px solid #d5e0f0;padding-top:12px;" + LETRA
                + "font-size:14px;line-height:1.5;color:#2c4069\">" + contenido + "</div></td></tr>";
    }

    /** El mismo enlace, con la guía para comprobar el número ya abierta */
    static String conGuia(String url) {
        return url + (url.contains("?") ? "&" : "?") + "guia=1";
    }

    private static String cita(DisenoCorreo d) {
        String texto = d.cita().texto().strip();
        if (texto.length() > MAXIMO_CITA) {
            texto = texto.substring(0, MAXIMO_CITA).strip() + "…";
        }

        return "<div style=\"background:#f1f6fd;border-radius:14px 14px 14px 3px;padding:14px 18px;" + LETRA + "font-size:16px;line-height:1.5;color:" + TINTA
                + "\"><b style=\"font-size:14px;color:" + GRIS + "\">" + e(d.cita().quien()) + "</b><br>" + e(texto).replace("\n", "<br>") + "</div>";
    }

    private static String boton(String url, String texto) {
        return """
                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="%s" style="background:%s;border-radius:10px;mso-padding-alt:16px 12px">\
                <a href="%s" style="display:block;padding:16px 12px;%sfont-size:17px;line-height:1.3;font-weight:700;color:#ffffff;text-decoration:none">%s</a></td></tr></table>\
                """.formatted(AZUL, AZUL, e(url), LETRA, e(texto));
    }

    private static String parrafo(String texto) {
        return "<p style=\"margin:0;" + LETRA + "font-size:14px;line-height:1.5;color:" + GRIS + "\">" + e(texto.replace("{app}", Marca.nombre())) + "</p>";
    }

    private static String fila(String contenido) {
        return "<tr><td class=\"la\" style=\"padding:20px 34px 0\">" + contenido + "</td></tr>\n";
    }

    private static String e(String texto) {
        return texto == null ? "" : HtmlUtils.htmlEscape(texto, "UTF-8");
    }

    // ── Imágenes ──────────────────────────────────────────────────────────────

    private byte[] dibujo(String figura, Situacion situacion) {
        byte[] imagen = recurso(figura + "-" + situacion.archivo + ".gif");

        return imagen != null ? imagen : recurso(FIGURA_DE_RESERVA + "-" + situacion.archivo + ".gif");
    }

    /** La foto del modelo si tiene (y se puede leer); si no, su dibujo */
    private ImagenDeCorreo miniatura(Ficha f) {
        Path foto = f.foto() == null ? null : archivos.buscar(f.foto());
        if (foto != null) {
            try {
                BufferedImage original = ImageIO.read(foto.toFile());
                if (original != null) {
                    return new ImagenDeCorreo("equipo", "image/jpeg", reducir(original));
                }
            } catch (IOException | RuntimeException ex) {
                log.debug("La foto {} no se puede usar en el correo: {}", f.foto(), ex.getMessage());
            }
        }
        byte[] imagen = recurso(f.figura() + ".png");

        return new ImagenDeCorreo("equipo", "image/png", imagen != null ? imagen : recurso(FIGURA_DE_RESERVA + ".png"));
    }

    /** Entera y centrada sobre blanco: las fotos llegan de varios MB y de cualquier forma */
    static byte[] reducir(BufferedImage original) throws IOException {
        double escala = Math.min((double) ANCHO_FOTO / original.getWidth(), (double) ALTO_FOTO / original.getHeight());
        int ancho = Math.max(1, (int) Math.round(original.getWidth() * escala));
        int alto = Math.max(1, (int) Math.round(original.getHeight() * escala));
        var lienzo = new BufferedImage(ANCHO_FOTO, ALTO_FOTO, BufferedImage.TYPE_INT_RGB);
        var g = lienzo.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, ANCHO_FOTO, ALTO_FOTO);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.drawImage(original.getScaledInstance(ancho, alto, java.awt.Image.SCALE_AREA_AVERAGING), (ANCHO_FOTO - ancho) / 2, (ALTO_FOTO - alto) / 2, null);
        g.dispose();
        var salida = new ByteArrayOutputStream();
        ImageIO.write(lienzo, "jpg", salida);

        return salida.toByteArray();
    }

    /** null si no existe */
    private byte[] recurso(String archivo) {
        byte[] contenido = recursos.computeIfAbsent(archivo, a -> {
            try (InputStream entrada = PlantillaCorreo.class.getResourceAsStream("/correo/" + a)) {
                return entrada == null ? new byte[0] : entrada.readAllBytes();
            } catch (IOException ex) {
                throw new UncheckedIOException(ex);
            }
        });

        return contenido.length == 0 ? null : contenido;
    }
}
