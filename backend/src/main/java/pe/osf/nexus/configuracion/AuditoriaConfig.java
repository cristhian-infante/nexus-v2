package pe.osf.nexus.configuracion;

import java.time.LocalDateTime;
import java.util.Optional;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.auditing.DateTimeProvider;
import org.springframework.data.domain.AuditorAware;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;
import pe.osf.nexus.comun.UsuarioActual;

/** creado_por y actualizado_por se llenan con el usuario del token (como auth()->id() en v1). */
@Configuration
@EnableJpaAuditing(auditorAwareRef = "usuarioActual", dateTimeProviderRef = "ahora")
public class AuditoriaConfig {

    @Bean
    AuditorAware<Long> usuarioActual() {
        return () -> Optional.ofNullable(UsuarioActual.id());
    }

    /** Hora local sin zona ni fracciones, como guarda Laravel los timestamp(0) without time zone */
    @Bean
    DateTimeProvider ahora() {
        return () -> Optional.of(LocalDateTime.now().withNano(0));
    }
}
