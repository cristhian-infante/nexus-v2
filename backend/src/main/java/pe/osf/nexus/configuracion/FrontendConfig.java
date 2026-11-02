package pe.osf.nexus.configuracion;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.config.annotation.ContentNegotiationConfigurer;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * En producción el Angular compilado va dentro del jar (classpath:/static), así la aplicación y la
 * API comparten dominio y cookie de sesión. Las rutas de Angular (/inventario/equipos/…) devuelven
 * index.html para que el enrutador del navegador las resuelva; la API y el login nunca caen aquí.
 * En desarrollo no hay static: Angular corre con ng serve y su proxy.
 *
 * La página de la aplicación se sirve sin caché (no-store): así, después de cerrar sesión, el botón
 * Atrás del navegador no muestra la última pantalla guardada, sino que la vuelve a pedir y la guardia
 * de Angular manda a la portada de ingreso. Los .js y .css con hash sí se pueden guardar.
 */
@Configuration
public class FrontendConfig implements WebMvcConfigurer {

    private static final String[] DEL_SERVIDOR = {"api/", "oauth2/", "auth/", "actuator/"};

    @Bean
    OncePerRequestFilter paginaSinCache() {
        return new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(HttpServletRequest pedido, HttpServletResponse respuesta, FilterChain cadena)
                    throws ServletException, IOException {
                String ruta = pedido.getRequestURI().substring(pedido.getContextPath().length());
                if (esPaginaDeLaAplicacion(ruta)) {
                    respuesta.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
                }
                cadena.doFilter(pedido, respuesta);
            }
        };
    }

    /** "/", "/index.html" o una ruta de Angular (sin extensión), nunca la API ni el login */
    static boolean esPaginaDeLaAplicacion(String ruta) {
        String sinBarra = ruta.startsWith("/") ? ruta.substring(1) : ruta;
        for (String prefijo : DEL_SERVIDOR) {
            if (sinBarra.startsWith(prefijo)) {
                return false;
            }
        }

        return sinBarra.isEmpty() || sinBarra.equals("index.html") || !sinBarra.contains(".");
    }

    /** El manifest de la aplicación instalable con su tipo (ni Tomcat ni Spring conocen la extensión) */
    @Override
    public void configureContentNegotiation(ContentNegotiationConfigurer negociacion) {
        negociacion.mediaType("webmanifest", MediaType.valueOf("application/manifest+json"));
    }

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
