package pe.osf.nexus.inventario.catalogos;

import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ModeloRepository extends JpaRepository<Modelo, Long> {

    /** Búsqueda por nombre del modelo, del fabricante o del tipo (como v1). Sin búsqueda llega "". */
    @EntityGraph(attributePaths = {"fabricante", "tipoActivo"})
    @Query("""
            SELECT m FROM Modelo m
             WHERE LOWER(m.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                OR LOWER(m.fabricante.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                OR LOWER(m.tipoActivo.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
            """)
    Page<Modelo> buscar(@Param("busqueda") String busqueda, Pageable pagina);

    @EntityGraph(attributePaths = {"fabricante", "tipoActivo"})
    List<Modelo> findByEstadoTrueOrderByNombre();

    /**
     * ¿Otro modelo (también en la papelera) del mismo fabricante y tipo ya usa ese nombre? Sin distinguir mayúsculas.
     * El mismo nombre puede repetirse en otro fabricante o tipo ("Otro" de NETCOM y "Otro" de TP-Link).
     */
    @Query(nativeQuery = true, value = """
            SELECT EXISTS (SELECT 1 FROM modelos
                            WHERE LOWER(TRIM(nombre)) = LOWER(:nombre) AND fabricante_id = :fabricanteId AND tipo_activo_id = :tipoActivoId
                              AND (CAST(:exceptoId AS bigint) IS NULL OR id <> :exceptoId))
            """)
    boolean nombreEnUso(@Param("nombre") String nombre, @Param("fabricanteId") Long fabricanteId, @Param("tipoActivoId") Long tipoActivoId,
                        @Param("exceptoId") Long exceptoId);

    /** ¿El fabricante tiene asociado ese tipo de activo? (fabricante_tipo_activo) */
    @Query(nativeQuery = true, value = """
            SELECT EXISTS (SELECT 1 FROM fabricante_tipo_activo
                            WHERE fabricante_id = :fabricanteId AND tipo_activo_id = :tipoActivoId AND deleted_at IS NULL)
            """)
    boolean fabricanteTieneTipo(@Param("fabricanteId") long fabricanteId, @Param("tipoActivoId") long tipoActivoId);

    @Query(nativeQuery = true,
            value = """
                    SELECT m.id, m.nombre, f.nombre AS fabricante, t.nombre AS tipo_activo,
                           m.deleted_at AS eliminado_en, u.name AS eliminado_por
                      FROM modelos m
                      JOIN fabricantes f ON f.id = m.fabricante_id
                      JOIN tipo_activos t ON t.id = m.tipo_activo_id
                      LEFT JOIN users u ON u.id = m.eliminado_por
                     WHERE m.deleted_at IS NOT NULL
                       AND (LOWER(m.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                            OR LOWER(f.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                            OR LOWER(t.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%')))
                     ORDER BY m.deleted_at DESC
                    """,
            countQuery = """
                    SELECT COUNT(*) FROM modelos m
                      JOIN fabricantes f ON f.id = m.fabricante_id
                      JOIN tipo_activos t ON t.id = m.tipo_activo_id
                     WHERE m.deleted_at IS NOT NULL
                       AND (LOWER(m.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                            OR LOWER(f.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                            OR LOWER(t.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%')))
                    """)
    Page<EnPapelera> papelera(@Param("busqueda") String busqueda, Pageable pagina);

    interface EnPapelera {
        Long getId();

        String getNombre();

        String getFabricante();

        String getTipoActivo();

        LocalDateTime getEliminadoEn();

        String getEliminadoPor();
    }
}
