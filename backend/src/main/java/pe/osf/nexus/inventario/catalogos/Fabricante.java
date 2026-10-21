package pe.osf.nexus.inventario.catalogos;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.SQLRestriction;
import pe.osf.nexus.comun.EntidadConPapelera;

/**
 * Fabricante (Lenovo, HP…). Los tipos de activo que fabrica están en fabricante_tipo_activo y
 * definen qué tipos se ofrecen al elegirlo en el formulario de equipos y modelos.
 */
@Entity
@Table(name = "fabricantes")
@SQLRestriction("deleted_at IS NULL")
@Getter
@Setter
public class Fabricante extends EntidadConPapelera {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String nombre;

    @Column(nullable = false)
    private boolean estado = true;
}
