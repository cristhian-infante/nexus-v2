package pe.osf.nexus.inventario.catalogos;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.SQLRestriction;
import pe.osf.nexus.comun.EntidadConPapelera;

/** Modelo de un fabricante para un tipo de activo, con sus especificaciones (las hereda el equipo). */
@Entity
@Table(name = "modelos")
@SQLRestriction("deleted_at IS NULL")
@Getter
@Setter
public class Modelo extends EntidadConPapelera {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "tipo_activo_id", nullable = false)
    private TipoActivo tipoActivo;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "fabricante_id", nullable = false)
    private Fabricante fabricante;

    @Column(nullable = false, length = 150)
    private String nombre;

    private String cpu;

    @Column(name = "ram_gb")
    private Integer ramGb;

    @Column(name = "disco_duro_gb")
    private Integer discoDuroGb;

    @Column(name = "tipo_disco_duro")
    private String tipoDiscoDuro;

    @Column(name = "ssd_gb")
    private Integer ssdGb;

    private String gpu;

    private String motherboard;

    @Column(nullable = false)
    private boolean estado = true;

    /** Foto del modelo en el disco de archivos (la muestra la ficha de sus equipos sin foto propia) */
    @Column(name = "ruta_imagen")
    private String rutaImagen;

    /**
     * Precio de reposición de referencia: se propone al asignar un equipo del modelo. La asignación guarda su copia,
     * así que cambiarlo no toca asignaciones ni actas ya hechas.
     */
    @Column(name = "precio_reposicion")
    private BigDecimal precioReposicion;

    @Column(name = "moneda_reposicion")
    private String monedaReposicion;

    /** Cuándo se puso o se confirmó el precio: al año se pide revisarlo */
    @Column(name = "precio_actualizado_en")
    private LocalDateTime precioActualizadoEn;

    /** "Lenovo ThinkPad E14", como nombre_completo de v1 */
    public String getNombreCompleto() {
        return fabricante.getNombre() + " " + nombre;
    }
}
