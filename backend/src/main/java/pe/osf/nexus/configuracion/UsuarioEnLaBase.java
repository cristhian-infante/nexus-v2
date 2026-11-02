package pe.osf.nexus.configuracion;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.Collections;
import java.util.Map;
import java.util.WeakHashMap;
import javax.sql.DataSource;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.jdbc.datasource.DelegatingDataSource;
import org.springframework.stereotype.Component;
import pe.osf.nexus.comun.UsuarioActual;

/**
 * Le dice a PostgreSQL quién hace el pedido, para los triggers de auditoría (V15): cada vez que se
 * toma una conexión del pool se ejecuta set_config('nexus.usuario_id', id, false). Sin usuario (tareas
 * programadas, arranque, Flyway) va vacío y la auditoría lo registra como Sistema.
 *
 * Con transacciones de Spring la conexión se toma al iniciar la transacción, en el hilo del pedido y
 * después del filtro de seguridad, así que el usuario ya se conoce. Para no sumar una ida y vuelta a
 * cada consulta, se recuerda el valor que ya tiene cada conexión física y solo se vuelve a enviar si
 * cambió (solo con autocommit: dentro de una transacción que se deshace, el valor se perdería).
 */
@Component
public class UsuarioEnLaBase implements BeanPostProcessor {

    @Override
    public Object postProcessAfterInitialization(Object bean, String nombre) {
        return bean instanceof DataSource origen && !(bean instanceof ConUsuario) ? new ConUsuario(origen) : bean;
    }

    /** El DataSource de Hikari envuelto: cada conexión sale con el usuario del pedido */
    static class ConUsuario extends DelegatingDataSource {

        /** Conexión física → usuario que ya tiene informado (débil: Hikari puede cerrar conexiones) */
        private final Map<Connection, String> informados = Collections.synchronizedMap(new WeakHashMap<>());

        ConUsuario(DataSource origen) {
            super(origen);
        }

        @Override
        public Connection getConnection() throws SQLException {
            return informar(super.getConnection());
        }

        @Override
        public Connection getConnection(String usuario, String clave) throws SQLException {
            return informar(super.getConnection(usuario, clave));
        }

        private Connection informar(Connection conexion) throws SQLException {
            Long id = UsuarioActual.id();
            String valor = id == null ? "" : id.toString();
            Connection fisica = fisica(conexion);
            try {
                boolean autocommit = conexion.getAutoCommit();
                if (autocommit && valor.equals(informados.get(fisica))) {
                    return conexion;
                }
                try (var sentencia = conexion.prepareStatement("SELECT set_config('nexus.usuario_id', ?, false)")) {
                    sentencia.setString(1, valor);
                    sentencia.execute();
                }
                if (autocommit) {
                    informados.put(fisica, valor);
                } else {
                    informados.remove(fisica);
                }

                return conexion;
            } catch (SQLException | RuntimeException error) {
                informados.remove(fisica);
                conexion.close();
                throw error;
            }
        }

        /** La conexión de PostgreSQL detrás del proxy de Hikari (la misma en cada préstamo) */
        private static Connection fisica(Connection conexion) {
            try {
                return conexion.unwrap(Connection.class);
            } catch (SQLException error) {
                return conexion;
            }
        }
    }
}
