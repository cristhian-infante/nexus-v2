package pe.osf.nexus.software;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import org.hibernate.annotations.SQLRestriction;

/**
 * Software del catálogo (sistemas operativos y aplicaciones). Por ahora solo se lee: el módulo de
 * Software y licencias lo administrará.
 */
@Entity
@Table(name = "software")
@SQLRestriction("deleted_at IS NULL")
@Getter
public class Software {

    public static final String SISTEMA_OPERATIVO = "sistema_operativo";
    public static final String APLICACION = "aplicacion";

    @Id
    private Long id;

    @Column(nullable = false, length = 30)
    private String tipo;

    @Column(nullable = false, length = 100)
    private String nombre;

    @Column(name = "nombre_mostrar", length = 150)
    private String nombreMostrar;

    @Column(nullable = false, length = 50)
    private String version;

    @Column(name = "es_antivirus", nullable = false)
    private boolean esAntivirus;

    @Column(nullable = false)
    private boolean estado;

    /** "Microsoft Windows 11 Pro": nombre_mostrar o nombre + versión (como v1) */
    public String getNombreCompleto() {
        if (nombreMostrar != null && !nombreMostrar.isBlank()) {
            return nombreMostrar;
        }

        return (nombre + " " + (version == null ? "" : version)).trim().replaceAll("\\s+", " ");
    }
}
