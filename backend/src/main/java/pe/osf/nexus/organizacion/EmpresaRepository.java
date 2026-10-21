package pe.osf.nexus.organizacion;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EmpresaRepository extends JpaRepository<Empresa, Long> {

    List<Empresa> findAllByOrderByRazonSocial();

    List<Empresa> findByEstadoTrueOrderByRazonSocial();
}
