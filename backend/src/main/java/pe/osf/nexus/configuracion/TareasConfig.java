package pe.osf.nexus.configuracion;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Las tareas @Scheduled (avisar tickets vencidos, cerrar resueltos…) solo corren con
 * NEXUS_TAREAS_ACTIVAS=true: mientras v1 siga en uso, sus tareas son las que corren, y así no se
 * envían avisos dos veces.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "nexus.tareas.activas", havingValue = "true")
public class TareasConfig {
}
