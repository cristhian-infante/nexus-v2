package pe.osf.nexus.inventario.lineas;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import pe.osf.nexus.comun.Pagina;

/** Lo común a los listados de líneas y sus catálogos: contar, recortar la página y leer fechas. */
final class Paginado {

    static final int POR_PAGINA = 10;

    private Paginado() {
    }

    /**
     * @param desde   "FROM ... WHERE ..." (con los filtros ya puestos en {@code parametros})
     * @param select  "SELECT ..." sin el FROM
     * @param ordenSql lo que va después de ORDER BY
     */
    static <T> Pagina<T> pagina(NamedParameterJdbcTemplate bd, String select, String desde, String ordenSql, MapSqlParameterSource parametros,
                                int pagina, RowMapper<T> fila) {
        long total = bd.queryForObject("SELECT COUNT(*) " + desde, parametros, Long.class);
        int ultima = (int) Math.max(1, Math.ceil(total / (double) POR_PAGINA));
        int actual = Math.min(Math.max(pagina, 1), ultima);
        parametros.addValue("limite", POR_PAGINA).addValue("desplazamiento", (actual - 1) * POR_PAGINA);
        var filas = bd.query(select + " " + desde + " ORDER BY " + ordenSql + " LIMIT :limite OFFSET :desplazamiento", parametros, fila);

        return new Pagina<>(filas, actual, POR_PAGINA, total, ultima);
    }

    static LocalDateTime fechaHora(ResultSet r, String columna) throws SQLException {
        Timestamp valor = r.getTimestamp(columna);

        return valor == null ? null : valor.toLocalDateTime();
    }

    static java.time.LocalDate fecha(ResultSet r, String columna) throws SQLException {
        java.sql.Date valor = r.getDate(columna);

        return valor == null ? null : valor.toLocalDate();
    }

    /** Sin espacios de más (tampoco los invisibles que trae lo copiado de Excel o de una lista de Microsoft). */
    static String limpio(String texto) {
        if (texto == null) {
            return null;
        }
        String limpio = texto.replaceAll("[\\s\\u00A0\\u2007\\u202F]+", " ").trim();

        return limpio.isEmpty() ? null : limpio;
    }

    static String busqueda(String texto) {
        return "%" + (texto == null ? "" : texto.trim()) + "%";
    }
}
