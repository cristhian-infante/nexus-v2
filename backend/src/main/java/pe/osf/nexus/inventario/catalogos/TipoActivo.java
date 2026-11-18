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

/** Tipo de activo (Laptop, Monitor…). Su abreviatura forma la etiqueta del equipo: OSF + LAP + 0001. */
@Entity
@Table(name = "tipo_activos")
@SQLRestriction("deleted_at IS NULL")
@Getter
@Setter
public class TipoActivo extends EntidadConPapelera {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String nombre;

    private String abreviatura;

    private String descripcion;

    /** Activo o inactivo: los inactivos no se ofrecen al registrar equipos */
    @Column(nullable = false)
    private boolean estado = true;

    /**
     * COMPUTO, MOVIL, CONECTIVIDAD o PERIFERICO: decide qué se pide al asignarlo (nombre del PC y checklist en
     * cómputo; línea en móvil y conectividad)
     */
    @Column(nullable = false, length = 20)
    private String categoria = "COMPUTO";

    /** Equipo fijo (impresora, PC, servidor…): se ubica en un lugar de la sede, no va con una persona */
    @Column(nullable = false)
    private boolean fijo;
}
