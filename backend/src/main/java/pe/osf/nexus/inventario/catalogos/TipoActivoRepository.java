package pe.osf.nexus.inventario.catalogos;

import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TipoActivoRepository extends JpaRepository<TipoActivo, Long> {

    /** Búsqueda por nombre o abreviatura, sin distinguir mayúsculas (como v1). Sin búsqueda llega "": trae todo. */
    @Query("""
            SELECT t FROM TipoActivo t
             WHERE LOWER(t.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                OR LOWER(t.abreviatura) LIKE LOWER(CONCAT('%', :busqueda, '%'))
            """)
    Page<TipoActivo> buscar(@Param("busqueda") String busqueda, Pageable pagina);

    List<TipoActivo> findByEstadoTrueOrderByNombre();

    /**
     * ¿Otro tipo (también en la papelera, como el unique de Laravel) ya usa ese valor? Se compara
     * sin mayúsculas: "Laptop" y "laptop" son el mismo tipo.
     */
    @Query(nativeQuery = true, value = """
            SELECT EXISTS (SELECT 1 FROM tipo_activos
                            WHERE LOWER(nombre) = LOWER(:nombre) AND (CAST(:exceptoId AS bigint) IS NULL OR id <> :exceptoId))
            """)
    boolean nombreEnUso(@Param("nombre") String nombre, @Param("exceptoId") Long exceptoId);

    @Query(nativeQuery = true, value = """
            SELECT EXISTS (SELECT 1 FROM tipo_activos
                            WHERE LOWER(abreviatura) = LOWER(:abreviatura) AND (CAST(:exceptoId AS bigint) IS NULL OR id <> :exceptoId))
            """)
    boolean abreviaturaEnUso(@Param("abreviatura") String abreviatura, @Param("exceptoId") Long exceptoId);

    /** Papelera: lo eliminado, con quién lo eliminó */
    @Query(nativeQuery = true,
            value = """
                    SELECT t.id, t.nombre, t.abreviatura, t.deleted_at AS eliminado_en, u.name AS eliminado_por
                      FROM tipo_activos t LEFT JOIN users u ON u.id = t.eliminado_por
                     WHERE t.deleted_at IS NOT NULL
                       AND (LOWER(t.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                            OR LOWER(t.abreviatura) LIKE LOWER(CONCAT('%', :busqueda, '%')))
                     ORDER BY t.deleted_at DESC
                    """,
            countQuery = """
                    SELECT COUNT(*) FROM tipo_activos t
                     WHERE t.deleted_at IS NOT NULL
                       AND (LOWER(t.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                            OR LOWER(t.abreviatura) LIKE LOWER(CONCAT('%', :busqueda, '%')))
                    """)
    Page<EnPapelera> papelera(@Param("busqueda") String busqueda, Pageable pagina);

    interface EnPapelera {
        Long getId();

        String getNombre();

        String getAbreviatura();

        java.time.LocalDateTime getEliminadoEn();

        String getEliminadoPor();
    }
}
