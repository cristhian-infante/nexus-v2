package pe.osf.nexus.inventario.equipos;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EquipoRepository extends JpaRepository<Equipo, Long> {

    @EntityGraph(attributePaths = {"tipoActivo", "fabricante", "modelo", "empresa", "sede"})
    Optional<Equipo> findByEtiqueta(String etiqueta);

    /**
     * Etiquetas de los otros equipos vigentes que ya usan esta MAC (en WiFi o Ethernet), comparando
     * sin separadores ni mayúsculas (regla MacDisponible de v1).
     */
    @Query(nativeQuery = true, value = """
            SELECT etiqueta FROM equipos
             WHERE deleted_at IS NULL AND (CAST(:exceptoId AS bigint) IS NULL OR id <> :exceptoId)
               AND (UPPER(REGEXP_REPLACE(COALESCE(mac_wifi, ''), '[^0-9a-fA-F]', '', 'g')) = :mac
                    OR UPPER(REGEXP_REPLACE(COALESCE(mac_ethernet, ''), '[^0-9a-fA-F]', '', 'g')) = :mac)
             ORDER BY etiqueta
            """)
    List<String> conMac(@Param("mac") String macNormalizada, @Param("exceptoId") Long exceptoId);

    /** ¿Otro equipo (también en la papelera: el unique de la base los incluye) tiene esa serie? */
    @Query(nativeQuery = true, value = """
            SELECT EXISTS (SELECT 1 FROM equipos
                            WHERE (UPPER(TRIM(numero_serie)) = UPPER(TRIM(:serie)) OR TRIM(imei_2) = TRIM(:serie)) AND (CAST(:exceptoId AS bigint) IS NULL OR id <> :exceptoId))
            """)
    boolean serieEnUso(@Param("serie") String serie, @Param("exceptoId") Long exceptoId);

    /**
     * El número más alto usado con ese prefijo (OSFLAP0007 → 7), contando también la papelera: el
     * unique de etiqueta la incluye. v1 tomaba el último por id y sin la papelera, y podía repetir.
     */
    @Query(nativeQuery = true, value = """
            SELECT COALESCE(MAX(CAST(SUBSTRING(etiqueta FROM CHAR_LENGTH(:prefijo) + 1) AS integer)), 0)
              FROM equipos
             WHERE etiqueta LIKE CONCAT(:prefijo, '%') AND SUBSTRING(etiqueta FROM CHAR_LENGTH(:prefijo) + 1) ~ '^[0-9]+$'
            """)
    int mayorNumeroDeEtiqueta(@Param("prefijo") String prefijo);

    /** La etiqueta del último equipo registrado de esa empresa y tipo (papelera incluida), sea cual sea su prefijo */
    @Query(nativeQuery = true, value = """
            SELECT etiqueta FROM equipos WHERE empresa_id = :empresa AND tipo_activo_id = :tipo ORDER BY id DESC LIMIT 1
            """)
    String ultimaEtiquetaDe(@Param("empresa") long empresaId, @Param("tipo") long tipoActivoId);

    /** Bloquea la generación de etiquetas de un prefijo hasta el fin de la transacción (dos altas a la vez). */
    @Query(nativeQuery = true, value = "SELECT pg_advisory_xact_lock(hashtext(CONCAT('etiqueta:', :prefijo)))")
    Object bloquearPrefijo(@Param("prefijo") String prefijo);

    /** Software instalado (ids), sin las filas en la papelera de equipo_software */
    @Query(nativeQuery = true, value = "SELECT software_id FROM equipo_software WHERE equipo_id = :equipo AND deleted_at IS NULL")
    List<Long> softwareInstalado(@Param("equipo") long equipoId);

    @Modifying
    @Query(nativeQuery = true, value = """
            INSERT INTO equipo_estado_historial (equipo_id, estado_anterior, estado_nuevo, motivo, usuario_id, fecha_cambio)
            VALUES (:equipo, :anterior, :nuevo, :motivo, :usuario, now())
            """)
    void registrarCambioDeEstado(@Param("equipo") long equipoId, @Param("anterior") String anterior, @Param("nuevo") String nuevo,
                                 @Param("motivo") String motivo, @Param("usuario") Long usuarioId);

    @Query(nativeQuery = true,
            value = """
                    SELECT e.id, e.etiqueta AS nombre, t.nombre AS tipo, e.numero_serie AS serie,
                           e.deleted_at AS eliminado_en, u.name AS eliminado_por
                      FROM equipos e
                      LEFT JOIN tipo_activos t ON t.id = e.tipo_activo_id
                      LEFT JOIN users u ON u.id = e.eliminado_por
                     WHERE e.deleted_at IS NOT NULL
                       AND (e.etiqueta ILIKE CONCAT('%', :busqueda, '%') OR COALESCE(e.numero_serie, '') ILIKE CONCAT('%', :busqueda, '%'))
                     ORDER BY e.deleted_at DESC
                    """,
            countQuery = """
                    SELECT COUNT(*) FROM equipos e
                     WHERE e.deleted_at IS NOT NULL
                       AND (e.etiqueta ILIKE CONCAT('%', :busqueda, '%') OR COALESCE(e.numero_serie, '') ILIKE CONCAT('%', :busqueda, '%'))
                    """)
    Page<EnPapelera> papelera(@Param("busqueda") String busqueda, Pageable pagina);

    /** ¿Tiene una asignación vigente? (no se manda a la papelera un equipo entregado) */
    @Query(nativeQuery = true, value = """
            SELECT EXISTS (SELECT 1 FROM asignaciones WHERE equipo_id = :equipo AND fecha_devolucion IS NULL AND deleted_at IS NULL)
            """)
    boolean tieneAsignacionVigente(@Param("equipo") long equipoId);

    interface EnPapelera {
        Long getId();

        String getNombre();

        String getTipo();

        String getSerie();

        LocalDateTime getEliminadoEn();

        String getEliminadoPor();
    }
}
