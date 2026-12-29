package pe.osf.nexus.inventario.asignaciones;

import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.BorrarAlConfirmar;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Los informes técnicos de devoluciones que se deshicieron al restaurar un equipo. Salen de su asignación (vuelve a estar
 * vigente y puede devolverse otra vez, con otro informe) y se guardan aparte con su PDF.
 */
@Service
@RequiredArgsConstructor
public class InformesDeshechos {

    private final JdbcTemplate bd;
    private final Archivos archivos;
    private final InformeTecnicoPdf pdf;

    /**
     * @param firmado iba con un acta firmada: queda anulado; si no, va a la papelera
     * @return el id con el que queda guardado
     */
    @Transactional
    public long deshacer(long asignacionId, long restauracionId, String motivo, boolean firmado) {
        String ruta;
        try {
            byte[] documento = pdf.de(asignacionId);
            ruta = "informes-tecnicos/deshechos/" + asignacionId + "-" + UUID.randomUUID() + ".pdf";
            archivos.guardar(ruta, documento);
        } catch (NoEncontrado sinArchivo) {
            // El PDF que se subió ya no está en el disco: se guardan sus datos igual
            ruta = null;
        }
        long id = bd.queryForObject("""
                INSERT INTO informes_tecnicos_deshechos (restauracion_id, equipo_id, asignacion_id, motivo, datos, ruta_pdf, deleted_at, eliminado_por)
                SELECT ?, i.equipo_id, i.asignacion_id, ?, to_jsonb(i), ?, CASE WHEN ? THEN NULL ELSE date_trunc('second', now()) END, ?
                  FROM informes_tecnicos i WHERE i.asignacion_id = ? RETURNING id
                """, Long.class, restauracionId, motivo, ruta, firmado, UsuarioActual.id(), asignacionId);
        List<String> anteriores = bd.queryForList("SELECT ruta_archivo FROM informes_tecnicos WHERE asignacion_id = ?", String.class, asignacionId);
        bd.update("DELETE FROM informes_tecnicos WHERE asignacion_id = ?", asignacionId);
        if (ruta != null) {
            BorrarAlConfirmar.archivos(archivos, anteriores);
        }

        return id;
    }

    public Path pdf(long id) {
        String ruta = bd.queryForList("SELECT ruta_pdf FROM informes_tecnicos_deshechos WHERE id = ?", String.class, id).stream()
                .filter(java.util.Objects::nonNull).findFirst().orElse(null);
        Path archivo = ruta == null ? null : archivos.buscar(ruta);
        if (archivo == null) {
            throw new NoEncontrado("No se encontró el PDF del informe técnico.");
        }

        return archivo;
    }

    @Transactional
    public void eliminarDefinitivo(long id) {
        List<String> rutas = bd.query("""
                SELECT ruta_pdf, datos ->> 'firma_usuario_ruta' FROM informes_tecnicos_deshechos WHERE id = ? AND deleted_at IS NOT NULL
                """, (r, n) -> java.util.Arrays.asList(r.getString(1), r.getString(2)), id).stream().findFirst()
                .orElseThrow(() -> new NoEncontrado("El informe técnico no está en la papelera."));
        bd.update("DELETE FROM informes_tecnicos_deshechos WHERE id = ?", id);
        BorrarAlConfirmar.archivos(archivos, rutas);
    }
}
