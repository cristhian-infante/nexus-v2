package pe.osf.nexus.organizacion;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import org.hibernate.annotations.SQLRestriction;

/**
 * Empresa del holding (OSF, PLX…). Su abreviatura es el prefijo de la etiqueta de los equipos.
 * Por ahora solo se lee: el módulo de Organización la administrará.
 */
@Entity
@Table(name = "empresas")
@SQLRestriction("deleted_at IS NULL")
@Getter
public class Empresa {

    @Id
    private Long id;

    @Column(name = "razon_social", nullable = false)
    private String razonSocial;

    private String abreviatura;

    private String ruc;

    @Column(nullable = false)
    private boolean estado;

    /** Las externas (leasing, alquiler) no pertenecen al holding: sus equipos se consideran alquilados */
    @Column(name = "pertenece_holding", nullable = false)
    private boolean perteneceHolding;
}
