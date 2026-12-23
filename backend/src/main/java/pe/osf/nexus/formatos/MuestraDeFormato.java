package pe.osf.nexus.formatos;

/** Quien arma un documento sabe mostrarlo con datos de ejemplo: así la vista previa sale de la misma plantilla. */
public interface MuestraDeFormato {

    /** Si arma los documentos de este proceso ({@link Procesos}) */
    boolean arma(String proceso);

    /**
     * La página HTML del documento con datos de ejemplo
     *
     * @param celular con los de un celular en vez de los de una laptop
     */
    String muestra(VersionFormato version, boolean celular);

    /** Lo que se agrega a la hoja para verla en pantalla: los márgenes del papel */
    static String conEstilos(String html) {
        return html.replaceFirst("</style>", """
                html { background: #fff; }
                body { width: 210mm; min-height: 297mm; margin: 0; padding: 12mm 15mm; box-sizing: border-box; }
                .repetido { position: static; padding-top: 0; }
                .pagina-2, .salto { margin-top: 14mm; padding-top: 14mm; border-top: 2px dashed #b7c1cf; }
                </style>""");
    }
}
