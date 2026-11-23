package pe.osf.nexus.inventario.equipos;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.List;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.type.SqlTypes;
import pe.osf.nexus.comun.EntidadConPapelera;
import pe.osf.nexus.inventario.catalogos.Fabricante;
import pe.osf.nexus.inventario.catalogos.Modelo;
import pe.osf.nexus.inventario.catalogos.TipoActivo;
import pe.osf.nexus.organizacion.Empresa;
import pe.osf.nexus.organizacion.Sede;

/** Equipo del inventario. Su clave en las rutas es la etiqueta (OSFLAP0001), como en v1. */
@Entity
@Table(name = "equipos")
@SQLRestriction("deleted_at IS NULL")
@Getter
@Setter
public class Equipo extends EntidadConPapelera {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String etiqueta;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private EstadoEquipo estado = EstadoEquipo.DISPONIBLE;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tipo_activo_id")
    private TipoActivo tipoActivo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fabricante_id")
    private Fabricante fabricante;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "modelo_id")
    private Modelo modelo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "empresa_id")
    private Empresa empresa;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sede_id")
    private Sede sede;

    @Column(name = "numero_serie")
    private String numeroSerie;

    /** El segundo IMEI de un celular de doble SIM (el primero va en numeroSerie) */
    @Column(name = "imei_2")
    private String imei2;

    private String color;

    private String ip;

    @Column(name = "mac_wifi")
    private String macWifi;

    @Column(name = "mac_ethernet")
    private String macEthernet;

    @Column(name = "nombre_pc")
    private String nombrePc;

    @Column(name = "nombre_usuario_pc")
    private String nombreUsuarioPc;

    private String dominio;

    @Column(name = "os_licenciado", nullable = false)
    private boolean osLicenciado;

    /** Wireguard u Otro (CHECK de v1) */
    private String vpn;

    @Column(name = "ultimo_mantenimiento")
    private LocalDate ultimoMantenimiento;

    @Column(name = "notas_condicion")
    private String notasCondicion;

    @Column(name = "motivo_baja")
    private String motivoBaja;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "accesos_remotos", columnDefinition = "json")
    private List<AccesoRemoto> accesosRemotos;
}
