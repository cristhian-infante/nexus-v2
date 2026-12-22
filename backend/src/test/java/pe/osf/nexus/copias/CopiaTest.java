package pe.osf.nexus.copias;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import pe.osf.nexus.copias.Copia.Tipo;

/** Qué copias se guardan, cuáles sobran y cuándo toca la del día. */
class CopiaTest {

    private static final LocalDateTime HOY = LocalDateTime.of(2026, 12, 22, 2, 0);

    private static Copia copia(LocalDateTime fecha, Tipo tipo) {
        return new Copia(Copia.nombre(fecha, tipo), fecha, tipo, 1);
    }

    @Test
    void elNombreDelArchivoDiceTodoYLoQueNoEsUnaCopiaSeIgnora() {
        assertThat(Copia.de("copia_2026-12-22_020000_ANTES_VACIAR.zip", 5)).contains(new Copia("copia_2026-12-22_020000_ANTES_VACIAR.zip", HOY, Tipo.ANTES_VACIAR, 5));
        for (String otro : List.of("copia_2026-12-22_020000_OTRA.zip", "copia_2026-13-40_020000_MANUAL.zip", "../copia_2026-12-22_020000_MANUAL.zip",
                "copia_2026-12-22_020000_MANUAL.zip.parcial", "ajustes.json")) {
            assertThat(Copia.de(otro, 1)).as(otro).isEmpty();
        }
    }

    @Test
    void quedanLasDiariasSemanalesYMensualesPedidasYNuncaSobraLaUltima() {
        var copias = new ArrayList<Copia>();
        for (int dias = 0; dias < 200; dias++) {
            copias.add(copia(HOY.minusDays(dias), Tipo.AUTOMATICA));
        }
        Copia reciente = copia(HOY.minusDays(30), Tipo.MANUAL);
        Copia antigua = copia(HOY.minusDays(120), Tipo.ANTES_CARGA);
        copias.add(reciente);
        copias.add(antigua);

        var sobran = Copia.sobrantes(copias, new Ajustes("02:00", 7, 4, 3), HOY.plusHours(1));
        var quedan = copias.stream().filter(c -> !sobran.contains(c)).map(c -> c.fecha().toLocalDate().toString()).toList();

        // 7 días (22 al 16), la última de las semanas anteriores (13 y 6 de dic.) y de los meses anteriores (30 nov. y 31 oct.)
        assertThat(quedan).containsExactly("2026-12-22", "2026-12-21", "2026-12-20", "2026-12-19", "2026-12-18", "2026-12-17", "2026-12-16",
                "2026-12-13", "2026-12-06", "2026-11-30", "2026-10-31", reciente.fecha().toLocalDate().toString());
        assertThat(sobran).contains(antigua);
        assertThat(Copia.sobrantes(List.of(antigua), Ajustes.INICIALES, HOY)).isEmpty();
    }

    @Test
    void laDelDiaTocaDesdeSuHoraUnaSolaVezYTrasUnFalloEsperaUnaHora() {
        var sinFallo = new CopiasDeSeguridad.Guardado(Ajustes.INICIALES, false, null, null, null);
        var ayer = List.of(copia(HOY.minusDays(1), Tipo.AUTOMATICA), copia(HOY.plusMinutes(1), Tipo.MANUAL));

        assertThat(CopiasDeSeguridad.toca(sinFallo, ayer, HOY.minusMinutes(1))).isFalse();
        assertThat(CopiasDeSeguridad.toca(sinFallo, ayer, HOY)).isTrue();
        assertThat(CopiasDeSeguridad.toca(sinFallo, ayer, HOY.plusHours(9))).isTrue();
        assertThat(CopiasDeSeguridad.toca(sinFallo, List.of(copia(HOY, Tipo.AUTOMATICA)), HOY.plusHours(9))).isFalse();

        var conFallo = new CopiasDeSeguridad.Guardado(Ajustes.INICIALES, false, new CopiasDeSeguridad.Fallo(HOY, "x"), null, null);
        assertThat(CopiasDeSeguridad.toca(conFallo, ayer, HOY.plusMinutes(30))).isFalse();
        assertThat(CopiasDeSeguridad.toca(conFallo, ayer, HOY.plusMinutes(61))).isTrue();
    }
}
