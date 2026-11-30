package pe.osf.nexus.inventario.catalogos;

import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FabricanteRepository extends JpaRepository<Fabricante, Long> {

    /** Sin búsqueda llega "": trae todo. */
    @Query("SELECT f FROM Fabricante f WHERE LOWER(f.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))")
    Page<Fabricante> buscar(@Param("busqueda") String busqueda, Pageable pagina);

    List<Fabricante> findByEstadoTrueOrderByNombre();

    /** ¿Otro fabricante (también en la papelera) ya usa ese nombre? Sin distinguir mayúsculas. */
    @Query(nativeQuery = true, value = """
            SELECT EXISTS (SELECT 1 FROM fabricantes
                            WHERE LOWER(nombre) = LOWER(:nombre) AND (CAST(:exceptoId AS bigint) IS NULL OR id <> :exceptoId))
            """)
    boolean nombreEnUso(@Param("nombre") String nombre, @Param("exceptoId") Long exceptoId);

    /** Tipos de activo de cada fabricante (pares fabricante_id, tipo_activo_id, nombre del tipo) */
    @Query(nativeQuery = true, value = """
            SELECT ft.fabricante_id AS fabricanteId, t.id AS tipoActivoId, t.nombre AS tipoActivo, t.categoria AS categoria
              FROM fabricante_tipo_activo ft JOIN tipo_activos t ON t.id = ft.tipo_activo_id AND t.deleted_at IS NULL
             WHERE ft.deleted_at IS NULL AND ft.fabricante_id IN (:fabricantes)
             ORDER BY t.nombre
            """)
    List<TipoDeFabricante> tiposDe(@Param("fabricantes") List<Long> fabricantes);

    @Query(nativeQuery = true,
            value = """
                    SELECT f.id, f.nombre, f.deleted_at AS eliminado_en, u.name AS eliminado_por
                      FROM fabricantes f LEFT JOIN users u ON u.id = f.eliminado_por
                     WHERE f.deleted_at IS NOT NULL AND LOWER(f.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                     ORDER BY f.deleted_at DESC
                    """,
            countQuery = """
                    SELECT COUNT(*) FROM fabricantes f
                     WHERE f.deleted_at IS NOT NULL AND LOWER(f.nombre) LIKE LOWER(CONCAT('%', :busqueda, '%'))
                    """)
    Page<EnPapelera> papelera(@Param("busqueda") String busqueda, Pageable pagina);

    interface TipoDeFabricante {
        Long getFabricanteId();

        Long getTipoActivoId();

        String getTipoActivo();

        String getCategoria();
    }

    interface EnPapelera {
        Long getId();

        String getNombre();

        LocalDateTime getEliminadoEn();

        String getEliminadoPor();
    }
}
