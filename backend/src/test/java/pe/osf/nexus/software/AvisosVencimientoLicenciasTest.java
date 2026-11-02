package pe.osf.nexus.software;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import pe.osf.nexus.soporte.PruebaIntegracion;

/** Tarea diaria de licencias por vencer: umbrales, a quién llega, sin repetir y de nuevo al renovar. */
class AvisosVencimientoLicenciasTest extends PruebaIntegracion {

    private static final LocalDate HOY = LocalDate.of(2026, 11, 2);

    @Autowired
    AvisosVencimientoLicencias tarea;

    long inventario;
    long otro;
    long office;

    @BeforeEach
    void datos() {
        usuarioCon("inventario.licencias.ver");
        usuarioCon("inventario.equipos.ver");
        inventario = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba1@osf.pe'", Long.class);
        otro = bd.queryForObject("SELECT id FROM users WHERE email = 'prueba2@osf.pe'", Long.class);
        office = bd.queryForObject("INSERT INTO software (tipo, nombre, version, requiere_licencia) VALUES ('aplicacion', 'Office', '2021', true) RETURNING id", Long.class);
    }

    private long licencia(LocalDate vencimiento) {
        return bd.queryForObject("""
                INSERT INTO licencias (software_id, tipo_licencia, cantidad_puestos, proveedor, fecha_vencimiento, estado)
                VALUES (?, 'suscripcion', 1, 'Proveedor SAC', ?, true) RETURNING id
                """, Long.class, office, vencimiento);
    }

    /** Los avisos de licencias de un usuario: tipo, umbral, título, mensaje, url y licencias */
    private List<Map<String, Object>> avisos(long usuario) {
        return bd.queryForList("""
                SELECT data::jsonb->>'tipo' AS tipo, (data::jsonb->>'umbral')::int AS umbral, data::jsonb->>'titulo' AS titulo,
                       data::jsonb->>'mensaje' AS mensaje, data::jsonb->>'url' AS url, data::jsonb->>'licencia_ids' AS licencias
                  FROM notifications WHERE notifiable_id = ? AND type = 'App\\Notifications\\LicenciaNotificacion' ORDER BY created_at, id
                """, usuario);
    }

    private List<Integer> umbrales(long usuario) {
        return avisos(usuario).stream().map(a -> (Integer) a.get("umbral")).sorted().toList();
    }

    @Test
    void avisaCadaUmbralUnaVezSoloAQuienVeLicencias() {
        licencia(HOY.plusDays(30));
        licencia(HOY.plusDays(5));
        licencia(HOY.plusDays(1));
        licencia(HOY.minusDays(1));
        licencia(HOY.plusDays(40));

        assertThat(tarea.avisar(HOY)).isEqualTo(4);
        assertThat(umbrales(inventario)).containsExactly(0, 1, 7, 30);
        assertThat(avisos(otro)).isEmpty();

        // Una sola licencia por aviso: dice cuál, cuándo vence, y lleva al listado filtrado por ella
        assertThat(avisos(inventario)).filteredOn(a -> (Integer) a.get("umbral") == 1).singleElement().satisfies(a -> {
            assertThat(a.get("titulo")).isEqualTo("Licencia por vencer en 1 día");
            assertThat(a.get("mensaje")).isEqualTo("La licencia de Office 2021 (Proveedor SAC) vence el 03/11/2026 (mañana).");
            assertThat((String) a.get("url")).endsWith("/software/licencias?vigencia=por_vencer&busqueda=Office");
        });
        assertThat(avisos(inventario)).filteredOn(a -> (Integer) a.get("umbral") == 0).singleElement().satisfies(a -> {
            assertThat(a.get("tipo")).isEqualTo("licencia_vencida");
            assertThat(a.get("mensaje")).isEqualTo("La licencia de Office 2021 (Proveedor SAC) venció el 01/11/2026.");
            assertThat((String) a.get("url")).contains("vigencia=vencida");
        });

        // La tarea vuelve a correr el mismo día y al siguiente: nada nuevo
        assertThat(tarea.avisar(HOY)).isZero();
        assertThat(tarea.avisar(HOY.plusDays(1))).isZero();
        assertThat(avisos(inventario)).hasSize(4);
    }

    @Test
    void unaLicenciaPasaPorTodosLosUmbralesYAlRenovarseVuelveAAvisar() {
        long id = licencia(HOY.plusDays(30));

        tarea.avisar(HOY);
        tarea.avisar(HOY.plusDays(22));
        assertThat(umbrales(inventario)).containsExactly(30);
        tarea.avisar(HOY.plusDays(23));
        tarea.avisar(HOY.plusDays(29));
        tarea.avisar(HOY.plusDays(30));
        tarea.avisar(HOY.plusDays(31));
        tarea.avisar(HOY.plusDays(40));
        assertThat(umbrales(inventario)).containsExactly(0, 1, 7, 30);

        // Se renueva por un año: vuelve a avisar cuando le falten 30 días a la nueva fecha
        LocalDate dia = HOY.plusDays(40);
        bd.update("UPDATE licencias SET fecha_vencimiento = ? WHERE id = ?", dia.plusYears(1), id);
        assertThat(tarea.avisar(dia)).isZero();
        assertThat(tarea.avisar(dia.plusYears(1).minusDays(30))).isEqualTo(1);
        assertThat(umbrales(inventario)).containsExactly(0, 1, 7, 30, 30);
    }

    @Test
    void siLaTareaNoCorrioSoloAvisaElUmbralMasCercano() {
        licencia(HOY.plusDays(3));

        tarea.avisar(HOY);

        assertThat(umbrales(inventario)).containsExactly(7);
        assertThat(avisos(inventario).getFirst().get("mensaje")).isEqualTo("La licencia de Office 2021 (Proveedor SAC) vence el 05/11/2026 (en 3 días).");
    }

    @Test
    void lasQueCruzanElMismoUmbralElMismoDiaVanEnUnSoloAviso() {
        long una = licencia(HOY.plusDays(7));
        long otra = licencia(HOY.plusDays(6));

        assertThat(tarea.avisar(HOY)).isEqualTo(2);

        assertThat(avisos(inventario)).singleElement().satisfies(a -> {
            assertThat(a.get("titulo")).isEqualTo("Licencias por vencer en 7 días");
            assertThat(a.get("mensaje")).isEqualTo(
                    "2 licencias vencen en 7 días o menos: Office 2021 (Proveedor SAC) (08/11/2026), Office 2021 (Proveedor SAC) (09/11/2026).");
            assertThat(a.get("licencias")).isEqualTo("[" + otra + ", " + una + "]");
            assertThat((String) a.get("url")).endsWith("/software/licencias?vigencia=por_vencer");
        });
    }

    @Test
    void noAvisaLasInactivasEnPapeleraNiLasVencidasHaceMucho() {
        long inactiva = licencia(HOY.plusDays(5));
        bd.update("UPDATE licencias SET estado = false WHERE id = ?", inactiva);
        long enPapelera = licencia(HOY.plusDays(5));
        bd.update("UPDATE licencias SET deleted_at = now() WHERE id = ?", enPapelera);
        licencia(HOY.minusDays(31));
        bd.update("INSERT INTO licencias (software_id, tipo_licencia, cantidad_puestos, estado) VALUES (?, 'perpetua', 1, true)", office);

        assertThat(tarea.avisar(HOY)).isZero();
        assertThat(avisos(inventario)).isEmpty();
    }

    @Test
    void losUmbrales() {
        assertThat(AvisosVencimientoLicencias.umbral(31)).isNull();
        assertThat(AvisosVencimientoLicencias.umbral(30)).isEqualTo(30);
        assertThat(AvisosVencimientoLicencias.umbral(8)).isEqualTo(30);
        assertThat(AvisosVencimientoLicencias.umbral(7)).isEqualTo(7);
        assertThat(AvisosVencimientoLicencias.umbral(2)).isEqualTo(7);
        assertThat(AvisosVencimientoLicencias.umbral(1)).isEqualTo(1);
        assertThat(AvisosVencimientoLicencias.umbral(0)).isEqualTo(1);
        assertThat(AvisosVencimientoLicencias.umbral(-1)).isZero();
    }
}
