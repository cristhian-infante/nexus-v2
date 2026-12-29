package pe.osf.nexus.comun;

import java.util.Collection;
import java.util.Objects;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Borra archivos del disco solo cuando la transacción se confirma: si algo falla, la base y el disco siguen cuadrando. */
public final class BorrarAlConfirmar {

    private BorrarAlConfirmar() {
    }

    public static void archivos(Archivos disco, Collection<String> rutas) {
        var existentes = rutas.stream().filter(Objects::nonNull).filter(ruta -> !ruta.isBlank()).toList();
        if (existentes.isEmpty()) {
            return;
        }
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            existentes.forEach(disco::borrar);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                existentes.forEach(disco::borrar);
            }
        });
    }
}
