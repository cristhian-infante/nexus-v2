package pe.osf.nexus.configuracion;

import java.io.IOException;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * En producción el Angular compilado va dentro del jar (classpath:/static), así la aplicación y la
 * API comparten dominio y cookie de sesión. Las rutas de Angular (/inventario/equipos/…) devuelven
 * index.html para que el enrutador del navegador las resuelva; la API y el login nunca caen aquí.
 * En desarrollo no hay static: Angular corre con ng serve y su proxy.
 */
@Configuration
public class FrontendConfig implements WebMvcConfigurer {

    private static final String[] DEL_SERVIDOR = {"api/", "oauth2/", "auth/", "actuator/"};

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registro) {
        registro.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .resourceChain(true)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected Resource getResource(String ruta, Resource carpeta) throws IOException {
                        for (String prefijo : DEL_SERVIDOR) {
                            if (ruta.startsWith(prefijo)) {
                                return null;
                            }
                        }

                        Resource archivo = carpeta.createRelative(ruta);
                        if (archivo.exists() && archivo.isReadable()) {
                            return archivo;
                        }

                        // Una ruta de Angular (sin extensión): la resuelve index.html
                        Resource indice = new ClassPathResource("static/index.html");
                        return !ruta.contains(".") && indice.exists() ? indice : null;
                    }
                });
    }
}
