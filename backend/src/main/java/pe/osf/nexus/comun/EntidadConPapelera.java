package pe.osf.nexus.comun;

import jakarta.persistence.Column;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.MappedSuperclass;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.CreatedBy;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedBy;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

/**
 * Columnas comunes de las tablas de v1: fechas de Laravel (created_at, updated_at), papelera
 * (deleted_at) y quién creó, actualizó o eliminó el registro. Fechas y autores se llenan solos.
 *
 * Cada entidad agrega {@code @SQLRestriction("deleted_at IS NULL")}: lo que está en la papelera
 * no aparece en las consultas normales; la papelera se consulta con SQL nativo.
 */
@MappedSuperclass
@EntityListeners(AuditingEntityListener.class)
@Getter
@Setter
public abstract class EntidadConPapelera {

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime creadoEn;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime actualizadoEn;

    @Column(name = "deleted_at")
    private LocalDateTime eliminadoEn;

    @CreatedBy
    @Column(name = "creado_por", updatable = false)
    private Long creadoPor;

    @LastModifiedBy
    @Column(name = "actualizado_por")
    private Long actualizadoPor;

    @Column(name = "eliminado_por")
    private Long eliminadoPor;

    /** Manda el registro a la papelera (como el soft delete de Laravel). */
    public void enviarAPapelera(Long usuarioId) {
        this.eliminadoEn = LocalDateTime.now().withNano(0);
        this.eliminadoPor = usuarioId;
    }
}
