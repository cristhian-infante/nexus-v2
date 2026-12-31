package pe.osf.nexus.notificaciones;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import pe.osf.nexus.comun.Archivos;
import pe.osf.nexus.comun.ImagenDeCorreo;
import pe.osf.nexus.notificaciones.DisenoCorreo.Ficha;
import pe.osf.nexus.notificaciones.DisenoCorreo.Situacion;
import pe.osf.nexus.notificaciones.EquiposEnCorreo.Equipo;
import pe.osf.nexus.notificaciones.Notificaciones.Correo;

class PlantillaCorreoTest {

    @TempDir
    Path carpeta;

    private PlantillaCorreo plantilla() {
        return new PlantillaCorreo(new Archivos(carpeta.toString()));
    }

    private static Correo correo(DisenoCorreo diseno) {
        return new Correo("[Acta 1] Tienes un acta por firmar", "TI generó el acta.", null, null, "Ver el acta", "http://sistema/inventario/actas/1", null).con(diseno);
    }

    private static Equipo equipo(TipoDeEquipo tipo, String serie, String color, List<String> accesorios, List<String> lineas) {
        return new Equipo(tipo, "Modelo de prueba", serie, color, "OSFLAP0001", null, accesorios, lineas);
    }

    @Test
    void loQueHayQueLeerYElBotonSonTextoYLoEscritoPorAlguienNoSeInterpreta() {
        var armado = plantilla().armar("Julio", correo(DisenoCorreo.de(Situacion.CORREGIR, "laptop", "Julio no firmó <el acta>", "{nombre}, corrige lo que indica.")
                .conCita("Escribió", "No es <script>alert(1)</script>\nmi equipo").conBoton("Corregir el acta")));

        assertThat(armado.html()).contains("Julio no firmó &lt;el acta&gt;", "Julio, corrige lo que indica.", ">Corregir el acta</a>",
                "href=\"http://sistema/inventario/actas/1\"", "&lt;script&gt;alert(1)&lt;/script&gt;<br>mi equipo").doesNotContain("<script>");
        assertThat(armado.imagenes()).extracting(ImagenDeCorreo::cid).containsExactly("logo", "dibujo");
    }

    @Test
    void sinElNombreDeQuienLoRecibeLaFraseEmpiezaIgualConMayuscula() {
        assertThat(PlantillaCorreo.conNombre("{nombre}, revisa que todo coincida.", "")).isEqualTo("Revisa que todo coincida.");
        assertThat(PlantillaCorreo.conNombre("{nombre}, revisa que todo coincida.", "Ana")).isEqualTo("Ana, revisa que todo coincida.");
    }

    @Test
    void unAvisoSinDisenoSaleConSuTituloYSuMensaje() {
        var armado = plantilla().armar("Ana", correo(null));

        assertThat(armado.html()).contains("Tienes un acta por firmar", "TI generó el acta.", "Ver el acta").doesNotContain("[Acta 1] Tienes");
    }

    @Test
    void cadaFiguraTieneSuDibujoEnCadaSituacionQueUsa() {
        var figuras = new ArrayList<>(Stream.of(TipoDeEquipo.values()).map(t -> t.figura).toList());
        figuras.addAll(List.of("laptop_mouse", "celular_linea", "documento"));
        for (String figura : figuras) {
            assertThat(getClass().getResource("/correo/" + figura + ".png")).as(figura).isNotNull();
            for (var situacion : Situacion.values()) {
                assertThat(getClass().getResource("/correo/" + figura + "-" + situacion.archivo + ".gif")).as(figura + " " + situacion).isNotNull();
            }
        }
        for (String figura : List.of("linea", "solicitud", "vacaciones", "licencia", "copia", "precio", "mantenimiento", "red", "software", "siga", "aplicaciones",
                "ticket")) {
            for (var situacion : List.of(Situacion.TE_TOCA, Situacion.CORREGIR, Situacion.LISTO, Situacion.EN_CURSO)) {
                assertThat(getClass().getResource("/correo/" + figura + "-" + situacion.archivo + ".gif")).as(figura + " " + situacion).isNotNull();
            }
        }
        // Una figura que no existe no deja el correo sin dibujo
        assertThat(plantilla().armar("Ana", correo(DisenoCorreo.de(Situacion.LISTO, "nave_espacial", "Hola", "Hola"))).imagenes().get(1).contenido()).isNotEmpty();
    }

    @ParameterizedTest
    @CsvSource({"Laptop, LAPTOP", "Smartphone, CELULAR", "Impresora, IMPRESORA", "PC, PC", "Monitor, MONITOR", "Servidor, SERVIDOR", "Proyector, PROYECTOR",
            "Módem, MODEM", "UPS, UPS", "Tableta, TABLETA", "Accesorio, OTRO", "Dron, OTRO", ", OTRO"})
    void reconoceLosTiposDeActivoYLosDemasSonUnEquipo(String tipoActivo, TipoDeEquipo esperado) {
        assertThat(TipoDeEquipo.de(tipoActivo)).isEqualTo(esperado);
    }

    @Test
    void laPersonaCompruebaSuEquipoPorElNumeroDeSerieYNoPorElCodigo() {
        Ficha laptop = equipo(TipoDeEquipo.LAPTOP, "PF0ABC12", "Negro", List.of("Cargador", "Mouse"), List.of()).paraComprobar();
        assertThat(laptop.dato()).isEqualTo("N.º de serie");
        assertThat(laptop.valor()).isEqualTo("PF0ABC12");
        assertThat(laptop.ademas()).containsExactly("Cargador", "Mouse");
        assertThat(plantilla().armar("Ana", correo(DisenoCorreo.de(Situacion.FIRMAR, "laptop", "T", "F").conFicha(laptop))).html())
                .contains("PF0ABC12", "http://sistema/inventario/actas/1?guia=1").doesNotContain("OSFLAP0001");

        Ficha celular = equipo(TipoDeEquipo.CELULAR, "350000000000001", null, List.of(), List.of("940000001")).paraComprobar();
        assertThat(celular.dato()).isEqualTo("IMEI");
        assertThat(celular.pista()).contains("*#06#");
        assertThat(celular.ademas()).containsExactly("Línea 940 000 001");

        // Con otro número registrado, marcar *#06# mostraría uno distinto
        Ficha otro = equipo(TipoDeEquipo.CELULAR, "R58N12ABCDE", null, List.of(), List.of()).paraComprobar();
        assertThat(otro.dato()).isEqualTo("N.º de serie");
        assertThat(otro.pista()).doesNotContain("*#06#");
    }

    @Test
    void sinNumeroDeSerieDiceQueRevisar() {
        assertThat(equipo(TipoDeEquipo.PC, null, "Negro", List.of(), List.of()).paraComprobar())
                .extracting(Ficha::dato, Ficha::valor, Ficha::pista, Ficha::guia)
                .containsExactly("Color", "Negro", "TI no registró su número de serie. Comprueba el modelo y el color.", "Ver qué revisar");
        assertThat(equipo(TipoDeEquipo.PC, null, null, List.of(), List.of()).paraComprobar().pista()).endsWith("Comprueba el modelo.");
    }

    @Test
    void elDibujoIncluyeElMouseYLaLineaSiVanConElEquipo() {
        assertThat(equipo(TipoDeEquipo.LAPTOP, null, null, List.of("Mouse inalámbrico"), List.of()).figura()).isEqualTo("laptop_mouse");
        assertThat(equipo(TipoDeEquipo.CELULAR, null, null, List.of(), List.of("940000001")).figura()).isEqualTo("celular_linea");
        assertThat(equipo(TipoDeEquipo.LAPTOP, null, null, List.of("Cargador"), List.of()).figura()).isEqualTo("laptop");
        assertThat(EquiposEnCorreo.separar("MOCHILA Y CARGADOR, Mouse")).containsExactly("Mochila", "Cargador", "Mouse");
    }

    @Test
    void laFotoDelModeloVaReducidaYSiNoSirveQuedaElDibujo() throws Exception {
        ImageIO.write(new BufferedImage(1600, 900, BufferedImage.TYPE_INT_RGB), "jpg", carpeta.resolve("modelo.jpg").toFile());
        java.nio.file.Files.writeString(carpeta.resolve("dañada.jpg"), "no es una imagen");

        var conFoto = plantilla().armar("Ana", correo(DisenoCorreo.de(Situacion.FIRMAR, "laptop", "T", "F")
                .conFicha(new Ficha("laptop", "modelo.jpg", "M", null, null, null, null, null, List.of())))).imagenes().get(2);
        var imagen = ImageIO.read(new ByteArrayInputStream(conFoto.contenido()));
        assertThat(conFoto.tipo()).isEqualTo("image/jpeg");
        assertThat(List.of(imagen.getWidth(), imagen.getHeight())).containsExactly(152, 128);

        var danada = plantilla().armar("Ana", correo(DisenoCorreo.de(Situacion.FIRMAR, "laptop", "T", "F")
                .conFicha(new Ficha("laptop", "dañada.jpg", "M", null, null, null, null, null, List.of())))).imagenes().get(2);
        assertThat(danada.tipo()).isEqualTo("image/png");
    }

    @Test
    void lasFechasYLosNombresSeDicenEnPalabras() {
        LocalDate hoy = LocalDate.of(2026, 1, 1);
        assertThat(EnPalabras.cuando(hoy, hoy)).isEqualTo("hoy");
        assertThat(EnPalabras.cuando(hoy.minusDays(1), hoy)).isEqualTo("ayer");
        assertThat(EnPalabras.cuando(hoy.plusDays(9), hoy)).isEqualTo("el 10/01");
        assertThat(EnPalabras.cuando(hoy.minusDays(9), hoy)).isEqualTo("el 23/12/2025");
        assertThat(EnPalabras.nombreCorto("ANA LUCÍA", "RUIZ PAZ")).isEqualTo("Ana Ruiz");
        assertThat(EnPalabras.nombreDeUsuario("Ana Ruiz (OSF-PAI)")).isEqualTo("Ana Ruiz");
    }
}
