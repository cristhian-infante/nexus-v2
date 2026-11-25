package pe.osf.nexus.actas;

import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Código correlativo de un acta: {ENT|DEV|VEN}-{AÑO}-{NNNN} (ENT-2026-0008), por tipo y año de
 * creación; el correlativo reinicia cada año y ya no depende de la empresa (el formato de v1,
 * OSFCMP0366, se confundía con las etiquetas de inventario). Las actas anteriores conservan su
 * código: está impreso en PDFs firmados. Se bloquea el prefijo durante la transacción y el mayor
 * número se busca como número, no como texto.
 */
@Component
@RequiredArgsConstructor
public class CodigoActa {

    private final JdbcTemplate bd;

    /**
     * Debe llamarse dentro de una transacción: el bloqueo dura hasta que termina. La empresa ya no
     * forma parte del código; el parámetro se conserva para quienes lo llaman.
     */
    public String generar(Long empresaId, String tipoDocumento) {
        String prefijo = switch (tipoDocumento) {
            case "ENTREGA" -> "ENT";
            case "VENTA" -> "VEN";
            default -> "DEV";
        } + "-" + LocalDate.now().getYear() + "-";

        bd.query("SELECT pg_advisory_xact_lock(hashtext(?))", r -> { }, "acta:" + prefijo);
        long mayor = bd.queryForObject("""
                SELECT COALESCE(MAX(CAST(SUBSTRING(codigo_documento FROM CHAR_LENGTH(?) + 1) AS bigint)), 0) FROM actas
                 WHERE codigo_documento LIKE ? AND SUBSTRING(codigo_documento FROM CHAR_LENGTH(?) + 1) ~ '^[0-9]+$'
                """, Long.class, prefijo, prefijo + "%", prefijo);

        return prefijo + "%04d".formatted(mayor + 1);
    }
}
