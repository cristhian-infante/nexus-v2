package pe.osf.nexus.seguridad.dominio;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.SQLRestriction;

/**
 * Usuario de Nexus (tabla {@code users} de v1). Entra con su cuenta de Microsoft: se le reconoce
 * por {@code entra_object_id} y, si aún no lo tiene, por su correo.
 *
 * <p>Solo se guarda lo que cambió: la hora de cada ingreso no debe pisar lo que otro editó mientras tanto.
 */
@Entity
@Table(name = "users")
@DynamicUpdate
@SQLRestriction("deleted_at IS NULL")
@Getter
@Setter
public class Usuario {

    /**
     * Cómo identifica Spatie Permission (v1) a un usuario en model_has_roles y
     * model_has_permissions: el nombre de la clase de Laravel.
     */
    public static final String MODELO_V1 = "App\\Models\\User";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "name", nullable = false)
    private String nombre;

    @Column(name = "email")
    private String correo;

    @Column(name = "estado", nullable = false)
    private boolean activo = true;

    @Column(name = "persona_id")
    private Long personaId;

    @Column(name = "entra_object_id", length = 36)
    private String entraObjectId;

    @Column(name = "entra_ultimo_login_at")
    private LocalDateTime entraUltimoLoginAt;

    @Column(name = "area_ad", length = 150)
    private String areaAd;

    @Column(name = "jefe_ad_nombre", length = 150)
    private String jefeAdNombre;

    @Column(name = "jefe_ad_correo", length = 150)
    private String jefeAdCorreo;

    @Column(name = "created_at")
    private LocalDateTime creadoEn;

    @Column(name = "updated_at")
    private LocalDateTime actualizadoEn;

    @Column(name = "deleted_at")
    private LocalDateTime eliminadoEn;
}
