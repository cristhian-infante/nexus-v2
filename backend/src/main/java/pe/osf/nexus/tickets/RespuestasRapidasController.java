package pe.osf.nexus.tickets;

import java.util.LinkedHashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;

/**
 * Respuestas rápidas de la mesa de ayuda: textos que TI usa seguido al responder. Son del equipo de TI (quien ve
 * todos los tickets las usa y las cuida). El cuerpo puede llevar {nombre}, {codigo} y {tecnico}; se completan en
 * pantalla al usarla.
 */
@RestController
@RequestMapping("/api/soporte/respuestas-rapidas")
@PreAuthorize("hasAuthority('soporte.tickets.ver-todos')")
@RequiredArgsConstructor
public class RespuestasRapidasController {

    public record RespuestaRapida(long id, String titulo, String cuerpo) {
    }

    public record DatosRespuesta(String titulo, String cuerpo) {
    }

    private final NamedParameterJdbcTemplate bd;

    @GetMapping
    public List<RespuestaRapida> listar() {
        return bd.query("SELECT id, titulo, cuerpo FROM ticket_respuestas_rapidas ORDER BY lower(titulo)",
                (r, n) -> new RespuestaRapida(r.getLong("id"), r.getString("titulo"), r.getString("cuerpo")));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public RespuestaRapida crear(@RequestBody DatosRespuesta datos) {
        var limpios = validar(datos, null);
        long id = bd.queryForObject("""
                INSERT INTO ticket_respuestas_rapidas (titulo, cuerpo, creado_por) VALUES (:titulo, :cuerpo, :quien) RETURNING id
                """, limpios.addValue("quien", Quien.actual().id()), Long.class);

        return new RespuestaRapida(id, (String) limpios.getValue("titulo"), (String) limpios.getValue("cuerpo"));
    }

    @PutMapping("/{id}")
    @Transactional
    public RespuestaRapida editar(@PathVariable long id, @RequestBody DatosRespuesta datos) {
        var limpios = validar(datos, id);
        int cambiadas = bd.update("""
                UPDATE ticket_respuestas_rapidas SET titulo = :titulo, cuerpo = :cuerpo, updated_at = now() WHERE id = :id
                """, limpios.addValue("id", id));
        if (cambiadas == 0) {
            throw new NoEncontrado("La respuesta rápida ya no existe.");
        }

        return new RespuestaRapida(id, (String) limpios.getValue("titulo"), (String) limpios.getValue("cuerpo"));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable long id) {
        if (bd.update("DELETE FROM ticket_respuestas_rapidas WHERE id = :id", new MapSqlParameterSource("id", id)) == 0) {
            throw new NoEncontrado("La respuesta rápida ya no existe.");
        }
    }

    /** Título (3 a 80, sin repetir) y cuerpo (hasta 4000) obligatorios; se guardan sin espacios de sobra. */
    private MapSqlParameterSource validar(DatosRespuesta datos, Long id) {
        String titulo = datos.titulo() == null ? "" : datos.titulo().strip();
        String cuerpo = datos.cuerpo() == null ? "" : datos.cuerpo().strip();
        var errores = new LinkedHashMap<String, String>();
        if (titulo.length() < 3 || titulo.length() > 80) {
            errores.put("titulo", "Ponle un nombre corto (de 3 a 80 caracteres).");
        } else if (Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM ticket_respuestas_rapidas WHERE lower(titulo) = lower(:titulo) AND id <> COALESCE(CAST(:id AS bigint), 0))
                """, new MapSqlParameterSource("titulo", titulo).addValue("id", id), Boolean.class))) {
            errores.put("titulo", "Ya hay una respuesta rápida con ese nombre.");
        }
        if (cuerpo.isEmpty()) {
            errores.put("cuerpo", "Escribe el texto de la respuesta.");
        } else if (cuerpo.length() > 4000) {
            errores.put("cuerpo", "El texto no puede pasar de 4000 caracteres.");
        }
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }

        return new MapSqlParameterSource("titulo", titulo).addValue("cuerpo", cuerpo);
    }
}
