package pe.osf.nexus.formatos;

/** Quien arma un documento sabe mostrarlo con datos de ejemplo: así la vista previa sale de la misma plantilla. */
public interface MuestraDeFormato {

    /** Si arma este formato ({@link CatalogoFormatos}) */
    boolean arma(String clave);

    /** La página HTML del documento con datos de ejemplo */
    String muestra(VersionFormato version);

    /** Lo que se agrega a la hoja para verla en pantalla: los márgenes del papel y los datos que pone el sistema */
    static String conEstilos(String html) {
        return html.replaceFirst("</style>", """
                html { background: #fff; }
                body { width: 210mm; min-height: 297mm; margin: 0; padding: 12mm 15mm; box-sizing: border-box; }
                .dato { background: #fff3cf; }
                [data-texto] { cursor: pointer; }
                .cambio { background: #dff3e6; }
                .activo { outline: 2px solid #3f7fdc; outline-offset: 2px; }
                .pagina-2 { margin-top: 14mm; padding-top: 14mm; border-top: 2px dashed #b7c1cf; }
                </style>""");
    }
}
