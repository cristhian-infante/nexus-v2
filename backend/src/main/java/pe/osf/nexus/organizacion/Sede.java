package pe.osf.nexus.organizacion;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import org.hibernate.annotations.SQLRestriction;

/** Sede (Oficina Surco, Planta PDP…). Por ahora solo se lee. */
@Entity
@Table(name = "sedes")
@SQLRestriction("deleted_at IS NULL")
@Getter
public class Sede {

    @Id
    private Long id;

    @Column(nullable = false)
    private String nombre;

    @Column(nullable = false)
    private boolean estado;
}
