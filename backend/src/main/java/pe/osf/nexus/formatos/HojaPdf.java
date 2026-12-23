package pe.osf.nexus.formatos;

import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.multipdf.PDFMergerUtility;

/** De la página HTML al PDF. */
public final class HojaPdf {

    private HojaPdf() {
    }

    public static byte[] de(String html) {
        try (var salida = new ByteArrayOutputStream()) {
            var builder = new PdfRendererBuilder();
            builder.withHtmlContent(html, null);
            builder.toStream(salida);
            builder.run();

            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el PDF", e);
        }
    }

    /** Un solo PDF con las hojas de varios formatos (la entrega y su constancia), cada una con sus estilos */
    public static byte[] de(List<String> hojas) {
        if (hojas.size() == 1) {
            return de(hojas.getFirst());
        }
        try (var salida = new ByteArrayOutputStream()) {
            var union = new PDFMergerUtility();
            hojas.forEach(hoja -> union.addSource(new RandomAccessReadBuffer(de(hoja))));
            union.setDestinationStream(salida);
            union.mergeDocuments(IOUtils.createMemoryOnlyStreamCache());

            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo unir el PDF", e);
        }
    }
}
