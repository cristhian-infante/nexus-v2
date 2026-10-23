package pe.osf.nexus;

import java.util.TimeZone;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class NexusApplication {

	/**
	 * v1 corre con APP_TIMEZONE=America/Lima: las fechas de la base (timestamp sin zona) están en
	 * hora de Lima. La JVM usa la misma zona para LocalDateTime.now() y para la sesión de
	 * PostgreSQL (now()). Va en un bloque estático para que también rija en las pruebas.
	 */
	public static final String ZONA_HORARIA = "America/Lima";

	static {
		TimeZone.setDefault(TimeZone.getTimeZone(ZONA_HORARIA));
	}

	public static void main(String[] args) {
		SpringApplication.run(NexusApplication.class, args);
	}

}
