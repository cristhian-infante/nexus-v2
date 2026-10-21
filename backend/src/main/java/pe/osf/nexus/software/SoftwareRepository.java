package pe.osf.nexus.software;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SoftwareRepository extends JpaRepository<Software, Long> {

    List<Software> findByTipoAndEstadoTrueOrderByNombre(String tipo);
}
