package pe.osf.nexus.actas;

import java.time.LocalDateTime;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.notificaciones.DisenoCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.EnPalabras;
import pe.osf.nexus.notificaciones.EquiposEnCorreo;
import pe.osf.nexus.notificaciones.EquiposEnCorreo.Equipo;

/**
 * Lo que cuenta el correo de cada aviso de un acta. A la persona se le habla de su equipo por su modelo y su número de
 * serie (el código de inventario no lo conoce); a TI, por el código.
 */
@Component
@RequiredArgsConstructor
public class CorreoDeActa {

    private static final String NO_COINCIDE = "¿Algo no coincide? No la firmes: recházala ahí mismo y cuéntanos qué pasó.";

    private final JdbcTemplate bd;
    private final EquiposEnCorreo equipos;

    /** Lo del acta que se dice en el correo */
    private record Acta(String codigo, String tipo, LocalDateTime emitida, String emisor, String persona, Equipo equipo) {

        /** "tu laptop", o "tu equipo" si no se sabe */
        String tuEquipo() {
            return "tu " + (equipo == null ? "equipo" : equipo.tipo().nombre());
        }

        String elEquipo() {
            return equipo == null ? "el equipo" : equipo.tipo().conArticulo();
        }

        String figura() {
            return equipo == null ? "documento" : equipo.figura();
        }

        boolean esDevolucion() {
            return "DEVOLUCION".equals(tipo);
        }

        String primerPaso() {
            return esDevolucion() ? "Devuelto" : "VENTA".equals(tipo) ? "Vendido" : "Entregado";
        }

        String nombrePersona() {
            return EnPalabras.primerNombre(persona, "El colaborador");
        }

        String referencia() {
            return "Acta " + codigo;
        }

        String referenciaParaTi() {
            return "Acta " + codigo + (equipo == null ? "" : ", " + equipo.tipo().nombre() + " " + equipo.etiqueta());
        }
    }

    /**
     * @param tipo    el del aviso: por_firmar, recordatorio_firma, firmada, rechazada, papel_rechazado, venta_anulada, anulada,
     *                monto, informe_por_firmar o informe_rechazado
     * @param detalle el motivo o la observación que alguien escribió, si hay
     */
    public DisenoCorreo diseno(long actaId, String tipo, String detalle) {
        Acta a = leer(actaId);

        return switch (tipo) {
            case "por_firmar" -> porFirmar(a, detalle);
            case "recordatorio_firma" -> porFirmar(a, null)
                    .conAsunto("Recordatorio: falta tu firma en el acta de " + a.tuEquipo())
                    .conAyuda((a.emitida() == null || a.emitida().toLocalDate().equals(java.time.LocalDate.now()) ? "" : "Te espera desde " + EnPalabras.cuando(a.emitida()) + ". ") + NO_COINCIDE);
            case "monto" -> DisenoCorreo.de(Situacion.FIRMAR, a.figura(), "Tu devolución ya tiene el monto", "{nombre}, revísalo antes de firmar el acta.")
                    .conAsunto("Revisa y firma la devolución de " + a.tuEquipo())
                    .conPasos(1, a.primerPaso(), EnPalabras.quienYCuando(a.emisor(), a.emitida()), "Tu firma", "Te toca", "Respaldado", "Se guarda el acta")
                    .conFicha(a.equipo() == null ? null : a.equipo().breve()).conBoton("Revisar y firmar").conAyuda(NO_COINCIDE).conReferencia(a.referencia());
            case "informe_por_firmar" -> DisenoCorreo.de(Situacion.FIRMAR, a.figura(), "Revisa el informe de " + a.tuEquipo(),
                            "{nombre}, TI revisó el equipo que devolviste. Léelo y fírmalo.")
                    .conAsunto("Firma el informe técnico de " + a.tuEquipo())
                    .conPasos(1, "Revisado", "Por TI", "Tu firma", "Te toca", "Acta", "La firmas después")
                    .conFicha(a.equipo() == null ? null : a.equipo().breve()).conBoton("Revisar y firmar")
                    .conAyuda("¿No estás de acuerdo? Recházalo ahí mismo y cuéntanos por qué.").conReferencia(a.referencia());
            case "firmada" -> DisenoCorreo.de(Situacion.LISTO, a.figura(), a.nombrePersona() + " firmó el acta",
                            "{nombre}, la " + nombreDelTipo(a) + " de " + a.elEquipo() + " quedó respaldada.")
                    .conAsunto(personaCompleta(a) + " firmó el acta de " + a.elEquipo())
                    .conPasos(3, a.primerPaso(), EnPalabras.quienYCuando(a.emisor(), a.emitida()), "Firmado", personaCompleta(a), "Respaldado", "Con su PDF")
                    .conFicha(paraTi(a)).conCita(a.nombrePersona() + " escribió", detalle).conReferencia(a.referencia());
            case "rechazada" -> DisenoCorreo.de(Situacion.CORREGIR, a.figura(), a.nombrePersona() + " no firmó el acta",
                            "{nombre}, corrige lo que indica y envíasela de nuevo.")
                    .conAsunto(personaCompleta(a) + " rechazó el acta de " + a.elEquipo())
                    .conPasos(1, a.primerPaso(), EnPalabras.quienYCuando(a.emisor(), a.emitida()), "Por corregir", "Te toca", "Firma", personaCompleta(a))
                    .conCita(a.nombrePersona() + " escribió", detalle).conBoton("Corregir el acta").conReferencia(a.referenciaParaTi());
            case "informe_rechazado" -> DisenoCorreo.de(Situacion.CORREGIR, a.figura(), a.nombrePersona() + " no aceptó el informe",
                            "{nombre}, corrige el informe técnico y se le enviará de nuevo.")
                    .conAsunto(personaCompleta(a) + " rechazó el informe técnico de " + a.elEquipo())
                    .conPasos(1, "Devuelto", personaCompleta(a), "Por corregir", "Te toca", "Firma", personaCompleta(a))
                    .conCita(a.nombrePersona() + " escribió", detalle).conReferencia(a.referenciaParaTi());
            case "papel_rechazado" -> DisenoCorreo.de(Situacion.CORREGIR, a.figura(), "Falta algo en tu acta en papel",
                            "{nombre}, vuelve a subirla o fírmala en {app}.")
                    .conAsunto("Tu acta en papel no se aceptó")
                    .conPasos(1, a.primerPaso(), EnPalabras.quienYCuando(a.emisor(), a.emitida()), "Tu firma", "Te toca", "Respaldado", "Se guarda el acta")
                    .conCita("TI lo explica así", detalle).conReferencia(a.referencia());
            case "venta_anulada" -> DisenoCorreo.de(Situacion.CORREGIR, a.figura(), "Se anuló la venta de " + a.elEquipo(), "{nombre}, ya no tienes que firmar nada.")
                    .conAsunto("Se anuló la venta de " + a.elEquipo()).conCita("Motivo", detalle).conReferencia(a.referencia());
            case "anulada" -> DisenoCorreo.de(Situacion.CORREGIR, a.figura(), "Se anuló un acta que firmaste",
                            "{nombre}, ya no tiene efecto. No tienes que hacer nada.")
                    .conAsunto("Se anuló el acta de " + a.tuEquipo()).conFicha(a.equipo() == null ? null : a.equipo().breve()).conCita("Motivo", detalle)
                    .conReferencia(a.referencia());
            default -> throw new IllegalArgumentException("Aviso de acta desconocido: " + tipo);
        };
    }

    private static DisenoCorreo porFirmar(Acta a, String motivo) {
        boolean conLinea = a.equipo() != null && !a.equipo().lineas().isEmpty();
        String titular = motivo != null ? "Vuelve a firmar el acta de " + a.tuEquipo()
                : a.esDevolucion() ? "Falta tu firma en la devolución"
                : "VENTA".equals(a.tipo()) ? "Tu compra solo espera tu firma"
                : conLinea ? EnPalabras.inicial(a.tuEquipo()) + " y tu línea esperan tu firma"
                : EnPalabras.inicial(a.tuEquipo()) + " solo espera tu firma";
        String frase = a.esDevolucion() ? "{nombre}, revisa que el acta diga cómo devolviste " + a.elEquipo() + "."
                : "{nombre}, revisa que todo coincida con lo que recibiste.";

        return DisenoCorreo.de(Situacion.FIRMAR, a.figura(), titular, frase)
                .conAsunto(a.esDevolucion() ? "Firma la devolución de " + a.tuEquipo() : "Firma el acta de " + a.tuEquipo())
                .conPasos(1, a.primerPaso(), EnPalabras.quienYCuando(a.emisor(), a.emitida()), "Tu firma", "Te toca", "Respaldado", "Se guarda el acta")
                .conFicha(a.equipo() == null ? null : a.esDevolucion() ? a.equipo().breve() : a.equipo().paraComprobar())
                .conCita("TI te pide firmarla de nuevo", motivo).conAyuda(NO_COINCIDE).conReferencia(a.referencia());
    }

    private static DisenoCorreo.Ficha paraTi(Acta a) {
        return a.equipo() == null ? null : a.equipo().paraTi();
    }

    private static String nombreDelTipo(Acta a) {
        return a.esDevolucion() ? "devolución" : "VENTA".equals(a.tipo()) ? "venta" : "entrega";
    }

    private static String personaCompleta(Acta a) {
        return a.persona() == null ? "El colaborador" : a.persona();
    }

    private Acta leer(long actaId) {
        Map<String, Object> f = bd.queryForMap("""
                SELECT ac.codigo_documento, ac.tipo_documento, ac.created_at, u.name AS emisor, p.nombres, p.apellidos, a.id AS asignacion_id, a.equipo_id
                  FROM actas ac JOIN asignaciones a ON a.id = ac.asignacion_id
                  LEFT JOIN personas p ON p.id = a.persona_id LEFT JOIN users u ON u.id = ac.creado_por
                 WHERE ac.id = ?
                """, actaId);
        String persona = EnPalabras.nombreCorto((String) f.get("nombres"), (String) f.get("apellidos"));

        return new Acta(f.get("codigo_documento").toString(), f.get("tipo_documento").toString(),
                f.get("created_at") == null ? null : ((java.sql.Timestamp) f.get("created_at")).toLocalDateTime(),
                EnPalabras.nombreDeUsuario((String) f.get("emisor")), persona.isEmpty() ? null : persona,
                equipos.buscar(f.get("equipo_id") == null ? null : ((Number) f.get("equipo_id")).longValue(), ((Number) f.get("asignacion_id")).longValue()));
    }
}
