package pe.osf.nexus.organizacion;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SedeRepository extends JpaRepository<Sede, Long> {

    List<Sede> findAllByOrderByNombre();

    List<Sede> findByEstadoTrueOrderByNombre();
}
