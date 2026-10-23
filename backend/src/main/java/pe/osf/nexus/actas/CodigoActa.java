package pe.osf.nexus.actas;

import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.Filas;

/**
 * Código correlativo de un acta (CodigoService de v1): {ABREV_EMPRESA}{CMP|DEV|VEN}{NNNN}, por
 * empresa y tipo, sin reiniciar por año (OSFCMP0366). Correcciones: se bloquea el prefijo durante la
 * transacción (v1 dependía solo del UNIQUE) y el mayor número se busca como número, no como texto
 * (pasado el 9999 el orden de texto de v1 fallaba).
 */
@Component
@RequiredArgsConstructor
public class CodigoActa {

    private final JdbcTemplate bd;

    /** Debe llamarse dentro de una transacción: el bloqueo dura hasta que termina. */
    public String generar(Long empresaId, String tipoDocumento) {
        String abreviatura = empresaId == null ? null
                : Filas.primeraONula(bd.query("SELECT abreviatura FROM empresas WHERE id = ?", (r, n) -> r.getString(1), empresaId));
        String prefijo = (abreviatura == null ? "GEN" : abreviatura).toUpperCase(Locale.ROOT) + switch (tipoDocumento) {
            case "ENTREGA" -> "CMP";
            case "VENTA" -> "VEN";
            default -> "DEV";
        };

        bd.query("SELECT pg_advisory_xact_lock(hashtext(?))", r -> { }, "acta:" + prefijo);
        long mayor = bd.queryForObject("""
                SELECT COALESCE(MAX(CAST(SUBSTRING(codigo_documento FROM CHAR_LENGTH(?) + 1) AS bigint)), 0) FROM actas
                 WHERE codigo_documento LIKE ? AND SUBSTRING(codigo_documento FROM CHAR_LENGTH(?) + 1) ~ '^[0-9]+$'
                """, Long.class, prefijo, prefijo + "%", prefijo);

        return prefijo + "%04d".formatted(mayor + 1);
    }
}
