package pe.osf.nexus.inventario.equipos;

import java.time.ZoneOffset;
import java.nio.charset.StandardCharsets;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriUtils;
import pe.osf.nexus.comun.ErrorDeValidacion;
import pe.osf.nexus.comun.NoEncontrado;
import pe.osf.nexus.comun.Pagina;
import pe.osf.nexus.comun.Papelera;
import pe.osf.nexus.inventario.mantenimientos.MantenimientoConsultas;
import pe.osf.nexus.comun.UsuarioActual;
import pe.osf.nexus.inventario.catalogos.Fabricante;
import pe.osf.nexus.inventario.catalogos.FabricanteRepository;
import pe.osf.nexus.inventario.catalogos.Modelo;
import pe.osf.nexus.inventario.catalogos.ModeloRepository;
import pe.osf.nexus.inventario.catalogos.TipoActivo;
import pe.osf.nexus.inventario.catalogos.TipoActivoRepository;
import pe.osf.nexus.inventario.equipos.EquipoDtos.AsignacionActual;
import pe.osf.nexus.inventario.equipos.EquipoDtos.CambioDeEstado;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Datos;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Detalle;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Especificaciones;
import pe.osf.nexus.inventario.equipos.EquipoDtos.FilaPapelera;
import pe.osf.nexus.inventario.equipos.EquipoDtos.ImagenDelEquipo;
import pe.osf.nexus.inventario.equipos.EquipoDtos.Referencia;
import pe.osf.nexus.inventario.equipos.EquipoDtos.SiguienteEtiqueta;
import pe.osf.nexus.inventario.equipos.EquipoDtos.SoftwareInstalado;
import pe.osf.nexus.organizacion.Empresa;
import pe.osf.nexus.organizacion.EmpresaRepository;
import pe.osf.nexus.organizacion.Sede;
import pe.osf.nexus.organizacion.SedeRepository;
import pe.osf.nexus.software.Software;
import pe.osf.nexus.software.AsignacionLicencias;
import pe.osf.nexus.software.SoftwareRepository;

/**
 * Alta, edición, estados y papelera de equipos, con las reglas de v1 (StoreEquipoRequest,
 * UpdateEquipoRequest, EquipoService) y estas correcciones:
 * - la etiqueta la genera el servidor, con bloqueo por prefijo (v1 la calculaba el navegador);
 * - el estado solo cambia con "cambiar estado", que valida la transición y deja historial;
 * - la serie no se repite tampoco al editar; modelo, tipo y fabricante deben ser coherentes;
 * - no se manda a la papelera un equipo con una asignación vigente.
 */
@Service
@RequiredArgsConstructor
public class EquipoService {

    private static final String TABLA = "equipos";

    private final EquipoRepository equipos;
    private final HerramientasRemotas herramientasRemotas;
    private final EquipoConsultas consultas;
    private final TipoActivoRepository tipos;
    private final FabricanteRepository fabricantes;
    private final ModeloRepository modelos;
    private final EmpresaRepository empresas;
    private final SedeRepository sedes;
    private final SoftwareRepository software;
    private final AsignacionLicencias licencias;
    private final Papelera papelera;
    private final JdbcTemplate bd;
    private final MantenimientoConsultas mantenimientos;
    private final Reservas reservas;

    // ── Lectura ────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Detalle detalle(String etiqueta) {
        return detalle(buscar(etiqueta));
    }

    /**
     * La etiqueta que tendría el próximo equipo de esa empresa y tipo (vista previa del alta). Si no se
     * puede armar, dice qué abreviatura falta: antes la vista previa quedaba vacía sin explicar por qué.
     */
    @Transactional(readOnly = true)
    public SiguienteEtiqueta siguienteEtiqueta(Long empresaId, Long tipoActivoId) {
        if (empresaId == null || tipoActivoId == null) {
            return new SiguienteEtiqueta(null, null, null, null);
        }

        var empresa = empresas.findById(empresaId).orElse(null);
        var tipo = tipos.findById(tipoActivoId).orElse(null);
        if (empresa == null || tipo == null) {
            return new SiguienteEtiqueta(null, null, null, null);
        }

        String ultimaRegistrada = equipos.ultimaEtiquetaDe(empresaId, tipoActivoId);
        String prefijo = prefijo(empresa, tipo);
        if (prefijo == null) {
            return new SiguienteEtiqueta(null, null, faltaAbreviatura(empresa, tipo), ultimaRegistrada);
        }

        int mayor = equipos.mayorNumeroDeEtiqueta(prefijo);

        return new SiguienteEtiqueta(formatoEtiqueta(prefijo, mayor + 1), mayor == 0 ? null : formatoEtiqueta(prefijo, mayor), null, ultimaRegistrada);
    }

    private static String faltaAbreviatura(Empresa empresa, TipoActivo tipo) {
        boolean sinEmpresa = texto(empresa.getAbreviatura()) == null;
        boolean sinTipo = texto(tipo.getAbreviatura()) == null;
        if (sinEmpresa && sinTipo) {
            return "La empresa " + empresa.getRazonSocial() + " y el tipo " + tipo.getNombre() + " no tienen abreviatura: con ellas se arma la etiqueta.";
        }

        return sinEmpresa
                ? "La empresa " + empresa.getRazonSocial() + " no tiene abreviatura (por ejemplo OSF): con ella empieza la etiqueta."
                : "El tipo " + tipo.getNombre() + " no tiene abreviatura (por ejemplo LAP): va después de la de la empresa.";
    }

    // ── Alta y edición ─────────────────────────────────────────────────────────

    @Transactional
    public Detalle crear(Datos datos) {
        var errores = new LinkedHashMap<String, String>();
        var referencias = validar(datos, null, true, errores);
        lanzarSiHay(errores);

        String prefijo = prefijo(referencias.empresa(), referencias.tipo());
        if (prefijo == null) {
            throw new ErrorDeValidacion("empresaId", faltaAbreviatura(referencias.empresa(), referencias.tipo()));
        }

        // Dos altas a la vez del mismo prefijo esperan su turno: no se repite la etiqueta
        equipos.bloquearPrefijo(prefijo);

        return detalle(insertar(datos, referencias, formatoEtiqueta(prefijo, equipos.mayorNumeroDeEtiqueta(prefijo) + 1)));
    }

    /** Equipos que se pueden crear de una vez con "Crear varios" */
    public static final int MAXIMO_POR_LOTE = 200;

    /** Lo que se escribe cuando el equipo no tiene serie a la vista (sin tildes, espacios ni signos, en mayúsculas) */
    private static final java.util.Set<String> SIN_SERIE = java.util.Set.of("NA", "SN", "SINSERIE", "NOVISIBLE", "NOTIENE", "NINGUNO", "NINGUNA",
            "SINNUMERO", "NOLEGIBLE", "0", "");

    /** ¿Es "N/A", "S/N", "Sin serie", "No visible"…? Esos equipos no tienen serie: no cuentan como repetidos */
    public static boolean sinSerie(String serie) {
        if (serie == null) {
            return false;
        }
        String limpio = java.text.Normalizer.normalize(serie, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}+", "")
                .toUpperCase(java.util.Locale.ROOT).replaceAll("[^A-Z0-9]", "");
        return SIN_SERIE.contains(limpio);
    }

    /** Lo de cada equipo del lote: sus errores van por fila (equipos.3.numeroSerie); los demás, una sola vez */
    private static final java.util.Set<String> CAMPOS_DE_CADA_EQUIPO = java.util.Set.of("numeroSerie", "macWifi", "macEthernet", "imei2");

    /**
     * "Crear varios": cada equipo del lote pasa por las mismas reglas que el alta individual y toma la etiqueta
     * siguiente, en el orden de las filas. Además, las series, IMEI y MAC no se repiten dentro del lote. Se crean
     * todos o ninguno: con un error en cualquier fila no se crea nada y se responden todos los errores.
     */
    @Transactional
    public List<String> crearLote(EquipoDtos.Lote lote) {
        List<EquipoDtos.EquipoDelLote> filas = lote.equipos() == null ? List.of() : lote.equipos();
        if (filas.isEmpty()) {
            throw new ErrorDeValidacion("equipos", "Agrega al menos un equipo.");
        }
        if (filas.size() > MAXIMO_POR_LOTE) {
            throw new ErrorDeValidacion("equipos", "Se pueden crear hasta " + MAXIMO_POR_LOTE + " equipos a la vez; divide la compra en varios lotes.");
        }

        var errores = new LinkedHashMap<String, String>();
        var datosDeCada = new ArrayList<Datos>();
        var referenciasDeCada = new ArrayList<Referencias>();
        // Serie, IMEI o MAC ya vista en el lote → la fila donde apareció primero
        var seriesDelLote = new java.util.HashMap<String, Integer>();
        var macsDelLote = new java.util.HashMap<String, Integer>();

        for (int i = 0; i < filas.size(); i++) {
            var fila = filas.get(i) == null ? new EquipoDtos.EquipoDelLote(null, null, null, null) : filas.get(i);
            var datos = lote.datosDe(fila);
            var deLaFila = new LinkedHashMap<String, String>();
            var referencias = validar(datos, null, true, deLaFila);
            datosDeCada.add(datos);
            referenciasDeCada.add(referencias);

            final int indice = i;
            deLaFila.forEach((campo, mensaje) ->
                    errores.putIfAbsent(CAMPOS_DE_CADA_EQUIPO.contains(campo) ? "equipos." + indice + "." + campo : campo, mensaje));

            boolean movil = referencias.tipo() != null && "MOVIL".equals(referencias.tipo().getCategoria());
            String serieDeLaFila = texto(fila.numeroSerie());
            repetidoEnElLote(sinSerie(serieDeLaFila) ? null : serieDeLaFila, "numeroSerie", i, seriesDelLote, deLaFila, errores, movil ? "Ese IMEI" : "Esa serie");
            repetidoEnElLote(movil ? texto(fila.imei2()) : null, "imei2", i, seriesDelLote, deLaFila, errores, "Ese IMEI");
            repetidoEnElLote(texto(fila.macWifi()) == null ? null : Mac.normalizar(fila.macWifi()), "macWifi", i, macsDelLote, deLaFila, errores, "Esa MAC");
            repetidoEnElLote(texto(fila.macEthernet()) == null ? null : Mac.normalizar(fila.macEthernet()), "macEthernet", i, macsDelLote, deLaFila, errores,
                    "Esa MAC");
        }
        lanzarSiHay(errores);

        var comunes = referenciasDeCada.getFirst();
        String prefijo = prefijo(comunes.empresa(), comunes.tipo());
        if (prefijo == null) {
            throw new ErrorDeValidacion("empresaId", faltaAbreviatura(comunes.empresa(), comunes.tipo()));
        }

        // Un solo turno para todo el lote: las etiquetas quedan seguidas
        equipos.bloquearPrefijo(prefijo);
        int mayor = equipos.mayorNumeroDeEtiqueta(prefijo);
        var etiquetas = new ArrayList<String>();
        for (int i = 0; i < datosDeCada.size(); i++) {
            etiquetas.add(insertar(datosDeCada.get(i), referenciasDeCada.get(i), formatoEtiqueta(prefijo, mayor + 1 + i)).getEtiqueta());
        }

        return etiquetas;
    }

    /** Marca la fila si su valor ya apareció en una fila anterior del lote (sin pisar otro error de ese campo) */
    private static void repetidoEnElLote(String valor, String campo, int fila, Map<String, Integer> vistos, Map<String, String> erroresDeLaFila,
                                         Map<String, String> errores, String nombre) {
        if (valor == null || erroresDeLaFila.containsKey(campo)) {
            return;
        }
        Integer anterior = vistos.putIfAbsent(valor.toUpperCase(java.util.Locale.ROOT), fila);
        if (anterior != null) {
            errores.putIfAbsent("equipos." + fila + "." + campo, nombre + " ya está en la fila " + (anterior + 1) + " del lote.");
        }
    }

    /** De las series (o IMEI) pedidas, las que ya tiene algún equipo, para marcarlas antes de crear un lote */
    @Transactional(readOnly = true)
    public List<String> seriesRegistradas(List<String> series) {
        if (series == null) {
            return List.of();
        }
        if (series.size() > MAXIMO_POR_LOTE * 2) {
            throw new ErrorDeValidacion("series", "Se pueden comprobar hasta " + MAXIMO_POR_LOTE * 2 + " series a la vez.");
        }

        return series.stream().filter(s -> texto(s) != null).distinct().filter(s -> equipos.serieEnUso(s.trim(), null)).toList();
    }

    /** Guarda el equipo nuevo (DISPONIBLE) con su software; el software toma una licencia libre, si hay (como v1) */
    private Equipo insertar(Datos datos, Referencias referencias, String etiqueta) {
        var equipo = new Equipo();
        equipo.setEtiqueta(etiqueta);
        equipo.setEstado(EstadoEquipo.DISPONIBLE);
        aplicar(equipo, datos, referencias);
        equipos.save(equipo);
        sincronizarSoftware(equipo.getId(), datos);
        licencias.asignarAEquipo(equipo.getId());

        return equipo;
    }

    @Transactional
    public Detalle actualizar(String etiqueta, Datos datos) {
        return actualizar(etiqueta, datos, false);
    }

    /**
     * @param corregirEtiqueta si se cambió la empresa o el tipo, la etiqueta pasa a la que les corresponde (la siguiente
     *                         de su prefijo). Solo en un equipo sin asignaciones ni actas (un error recién cometido): si
     *                         ya tiene historial, su etiqueta está en actas firmadas y no se cambia.
     */
    @Transactional
    public Detalle actualizar(String etiqueta, Datos datos, boolean corregirEtiqueta) {
        var equipo = buscar(etiqueta);
        var errores = new LinkedHashMap<String, String>();
        var referencias = validar(datos, equipo.getId(), false, errores);
        lanzarSiHay(errores);

        String nueva = corregirEtiqueta ? etiquetaCorregida(equipo.getId(), etiqueta, referencias) : null;
        aplicar(equipo, datos, referencias);
        if (nueva != null) {
            equipo.setEtiqueta(nueva);
        }
        equipos.flush();
        consultas.quitarUbicacionDeOtraSede(equipo.getId());
        sincronizarSoftware(equipo.getId(), datos);
        // Como v1: el software instalado toma una licencia libre, si hay
        licencias.asignarAEquipo(equipo.getId());

        return detalle(equipo);
    }

    /** La etiqueta que le corresponde por su empresa y su tipo, o null si ya es de ese prefijo */
    private String etiquetaCorregida(long equipoId, String actual, Referencias referencias) {
        String prefijo = prefijo(referencias.empresa(), referencias.tipo());
        if (prefijo == null) {
            throw new ErrorDeValidacion("etiqueta", faltaAbreviatura(referencias.empresa(), referencias.tipo()));
        }
        if (actual.matches(java.util.regex.Pattern.quote(prefijo) + "\\d+")) {
            return null;
        }
        boolean conHistorial = Boolean.TRUE.equals(bd.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM asignaciones WHERE equipo_id = ?)
                """, Boolean.class, equipoId));
        if (conHistorial) {
            throw new ErrorDeValidacion("etiqueta", "La etiqueta " + actual + " no se corrige: el equipo ya tiene asignaciones o actas, y su etiqueta figura en ellas.");
        }
        // Dos altas o correcciones a la vez del mismo prefijo esperan su turno: no se repite la etiqueta
        equipos.bloquearPrefijo(prefijo);

        return formatoEtiqueta(prefijo, equipos.mayorNumeroDeEtiqueta(prefijo) + 1);
    }

    /**
     * Corrección de las MAC desde la revisión de MAC (ActualizarMacRequest de v1): ambas son
     * opcionales, pero la que venga debe ser válida, no estar en otro equipo y no repetir la otra.
     */
    @Transactional
    public Detalle actualizarMac(String etiqueta, String macWifi, String macEthernet) {
        var equipo = buscar(etiqueta);
        var errores = new LinkedHashMap<String, String>();
        validarMac(macWifi, "macWifi", equipo.getId(), false, errores);
        validarMac(macEthernet, "macEthernet", equipo.getId(), false, errores);
        if (texto(macEthernet) != null && Mac.normalizar(macEthernet).equals(Mac.normalizar(macWifi))) {
            errores.putIfAbsent("macEthernet", "La MAC Ethernet no puede ser igual a la MAC WiFi.");
        }
        lanzarSiHay(errores);

        equipo.setMacWifi(Mac.formatear(macWifi));
        equipo.setMacEthernet(Mac.formatear(macEthernet));

        return detalle(equipo);
    }

    /** Corrige solo el número de serie (o el IMEI de un celular), desde Calidad de datos › Series repetidas */
    @Transactional
    public Detalle actualizarSerie(String etiqueta, String numeroSerie) {
        var equipo = buscar(etiqueta);
        boolean movil = equipo.getTipoActivo() != null && "MOVIL".equals(equipo.getTipoActivo().getCategoria());
        String serie = texto(numeroSerie);
        if (serie == null) {
            throw new ErrorDeValidacion("numeroSerie", movil ? "Escribe el IMEI." : "Escribe el número de serie.");
        }
        if (equipos.serieEnUso(serie, equipo.getId())) {
            throw new ErrorDeValidacion("numeroSerie", movil ? "Ese IMEI ya está registrado en otro equipo." : "Ese número de serie ya lo tiene otro equipo.");
        }
        equipo.setNumeroSerie(serie);

        return detalle(equipo);
    }

    /** Cambia solo los accesos remotos (AnyDesk, RustDesk…), desde Calidad de datos › Sin acceso remoto */
    @Transactional
    public Detalle actualizarAccesosRemotos(String etiqueta, List<AccesoRemoto> accesos) {
        var equipo = buscar(etiqueta);
        var errores = new LinkedHashMap<String, String>();
        validarAccesosRemotos(accesos, errores);
        lanzarSiHay(errores);
        equipo.setAccesosRemotos(accesosLimpios(accesos));

        return detalle(equipo);
    }

    // ── Estados ────────────────────────────────────────────────────────────────

    /** Cambio de estado manual: solo a los destinos permitidos, con motivo cuando se pide, y con historial. */
    @Transactional
    public Detalle cambiarEstado(String etiqueta, CambioDeEstado cambio) {
        var equipo = buscar(etiqueta);
        // Con un caso de garantía abierto, el estado lo maneja el caso (al cerrarlo según lo que hizo el proveedor)
        if (consultas.enGarantia(equipo.getId())) {
            throw new ErrorDeValidacion("estado", "El equipo tiene un caso de garantía abierto: su estado cambia al cerrarlo, en la pestaña Soporte.");
        }

        EstadoEquipo destino;
        try {
            destino = EstadoEquipo.valueOf(String.valueOf(cambio.estado()));
        } catch (IllegalArgumentException e) {
            throw new ErrorDeValidacion("estado", "El estado seleccionado no es válido.");
        }

        if (destino == equipo.getEstado()) {
            throw new ErrorDeValidacion("estado", "El equipo ya está en ese estado.");
        }

        boolean sinPersona = !equipos.tieneAsignacionVigente(equipo.getId());
        if (!equipo.getEstado().destinosPosibles(sinPersona).contains(destino)) {
            throw new ErrorDeValidacion("estado", "Un equipo " + nombreDeEstado(equipo.getEstado()) + " no puede pasar a " + nombreDeEstado(destino) + ".");
        }

        String motivo = destino == EstadoEquipo.RESERVADO ? reservas.validar(cambio.reserva())
                : cambio.motivo() == null ? null : cambio.motivo().trim();
        if (EstadoEquipo.PIDEN_MOTIVO.contains(destino) && (motivo == null || motivo.isEmpty())) {
            throw new ErrorDeValidacion("motivo", "El motivo es obligatorio para este estado.");
        }
        if (motivo != null && motivo.length() > 500) {
            throw new ErrorDeValidacion("motivo", "El campo motivo no debe ser mayor que 500 caracteres.");
        }

        EstadoEquipo anterior = equipo.getEstado();
        equipo.setEstado(destino);
        equipos.flush();
        equipos.registrarCambioDeEstado(equipo.getId(), anterior.name(), destino.name(), motivo == null || motivo.isEmpty() ? null : motivo, UsuarioActual.id());
        if (destino == EstadoEquipo.RESERVADO) {
            reservas.abrir(equipo.getId(), cambio.reserva());
        } else {
            reservas.alCambiarDeEstado(equipo.getId(), destino.name());
        }

        return detalle(equipo);
    }

    // ── Papelera ───────────────────────────────────────────────────────────────

    @Transactional
    public void enviarAPapelera(String etiqueta) {
        var equipo = buscar(etiqueta);

        if (equipos.tieneAsignacionVigente(equipo.getId())) {
            throw new ErrorDeValidacion("equipo", "El equipo está asignado: devuélvelo antes de eliminarlo.");
        }

        equipo.enviarAPapelera(UsuarioActual.id());
    }

    @Transactional(readOnly = true)
    public Pagina<FilaPapelera> papelera(String busqueda, int pagina) {
        var pedido = PageRequest.of(Math.max(pagina, 1) - 1, EquipoConsultas.POR_PAGINA);

        return Pagina.de(equipos.papelera(busqueda == null ? "" : busqueda.trim(), pedido), FilaPapelera::de);
    }

    @Transactional(readOnly = true)
    public long enPapelera() {
        return papelera.contar(TABLA);
    }

    @Transactional
    public void restaurar(long id) {
        papelera.restaurar(TABLA, id, "El equipo");
    }

    /**
     * Borra para siempre. Por las llaves foráneas de v1 se borran sus evidencias, checklist,
     * mantenimientos, historial y software; sus asignaciones y tickets quedan sin equipo.
     */
    @Transactional
    public void eliminarDefinitivo(long id) {
        papelera.eliminarDefinitivo(TABLA, id, "El equipo");
    }

    // ── Reglas ─────────────────────────────────────────────────────────────────

    private record Referencias(TipoActivo tipo, Fabricante fabricante, Modelo modelo, Empresa empresa, Sede sede, Software sistemaOperativo,
                               List<Software> aplicaciones) {
    }

    /**
     * Reglas de v1, según la categoría del tipo. Al crear son obligatorios tipo, fabricante, modelo,
     * empresa, sede, serie y color; una computadora (o sin tipo aún) pide además MAC WiFi, dominio y
     * sistema operativo. Un celular, una impresora o un módem no tienen dominio ni se unen a la red como
     * una PC: esos datos son opcionales. Al editar pueden quedar vacíos (equipos antiguos cargados sin
     * esos datos), pero lo que se escriba se valida igual.
     */
    private Referencias validar(Datos datos, Long equipoId, boolean alCrear, Map<String, String> errores) {
        var tipo = referencia(datos.tipoActivoId(), tipos::findById, "tipoActivoId", "tipo de activo", alCrear, errores);
        var fabricante = referencia(datos.fabricanteId(), fabricantes::findById, "fabricanteId", "fabricante", alCrear, errores);
        var modelo = referencia(datos.modeloId(), modelos::findById, "modeloId", "modelo", alCrear, errores);
        var empresa = referencia(datos.empresaId(), empresas::findById, "empresaId", "empresa", alCrear, errores);
        var sede = referencia(datos.sedeId(), sedes::findById, "sedeId", "sede", alCrear, errores);

        // Coherencia que v1 solo pedía en la pantalla
        if (modelo != null && fabricante != null && !modelo.getFabricante().getId().equals(fabricante.getId())) {
            errores.putIfAbsent("modeloId", "El modelo elegido no es del fabricante " + fabricante.getNombre() + ".");
        }
        if (modelo != null && tipo != null && !modelo.getTipoActivo().getId().equals(tipo.getId())) {
            errores.putIfAbsent("modeloId", "El modelo elegido no es del tipo " + tipo.getNombre() + ".");
        }

        // Un celular o tablet se identifica por su IMEI (el primero va en el número de serie); los de doble SIM tienen dos
        boolean movil = tipo != null && "MOVIL".equals(tipo.getCategoria());
        String serie = texto(datos.numeroSerie());
        if (serie == null && alCrear) {
            errores.put("numeroSerie", movil ? "El campo IMEI es obligatorio." : "El campo número de serie es obligatorio.");
        } else if (serie != null && !sinSerie(serie) && equipos.serieEnUso(serie, equipoId)) {
            errores.put("numeroSerie", movil ? "Ese IMEI ya está registrado en otro equipo." : "El valor del campo número de serie ya está en uso.");
        }
        String imei2 = movil ? texto(datos.imei2()) : null;
        if (imei2 != null) {
            if (!imei2.matches("[0-9]{15}")) {
                errores.put("imei2", "El IMEI 2 tiene 15 dígitos.");
            } else if (imei2.equals(serie)) {
                errores.put("imei2", "El IMEI 2 no puede ser igual al IMEI 1.");
            } else if (equipos.serieEnUso(imei2, equipoId)) {
                errores.put("imei2", "Ese IMEI ya está registrado en otro equipo.");
            }
        }

        obligatorio(datos.color(), "color", "color", alCrear, errores);
        boolean computadora = tipo == null || "COMPUTO".equals(tipo.getCategoria());
        obligatorio(datos.dominio(), "dominio", "dominio", alCrear && computadora, errores);

        String ip = texto(datos.ip());
        if (ip != null && !esIp(ip)) {
            errores.put("ip", "El campo ip debe ser una dirección IP válida.");
        }

        if (texto(datos.vpn()) != null && !List.of("Wireguard", "Otro").contains(datos.vpn().trim())) {
            errores.put("vpn", "El campo vpn seleccionado no es válido.");
        }

        validarMac(datos.macWifi(), "macWifi", equipoId, alCrear && computadora, errores);
        validarMac(datos.macEthernet(), "macEthernet", equipoId, false, errores);
        if (texto(datos.macEthernet()) != null && Mac.normalizar(datos.macEthernet()).equals(Mac.normalizar(datos.macWifi()))) {
            errores.putIfAbsent("macEthernet", "La MAC Ethernet no puede ser igual a la MAC WiFi.");
        }

        Software sistemaOperativo = null;
        if (datos.sistemaOperativoId() == null) {
            if (alCrear && computadora) {
                errores.put("sistemaOperativoId", "Selecciona el sistema operativo del equipo.");
            }
        } else {
            sistemaOperativo = software.findById(datos.sistemaOperativoId())
                    .filter(s -> Software.SISTEMA_OPERATIVO.equals(s.getTipo())).orElse(null);
            if (sistemaOperativo == null) {
                errores.put("sistemaOperativoId", "Selecciona el sistema operativo del equipo.");
            }
        }

        List<Long> idsAplicaciones = datos.aplicaciones() == null ? List.of() : datos.aplicaciones();
        if (new HashSet<>(idsAplicaciones).size() != idsAplicaciones.size()) {
            errores.put("aplicaciones", "Hay aplicaciones repetidas.");
        }
        List<Software> aplicaciones = software.findAllById(idsAplicaciones).stream()
                .filter(s -> Software.APLICACION.equals(s.getTipo())).toList();
        if (aplicaciones.size() != new HashSet<>(idsAplicaciones).size()) {
            errores.putIfAbsent("aplicaciones", "Alguna de las aplicaciones elegidas no existe.");
        }

        validarAccesosRemotos(datos.accesosRemotos(), errores);

        return new Referencias(tipo, fabricante, modelo, empresa, sede, sistemaOperativo, aplicaciones);
    }

    private void validarMac(String mac, String campo, Long equipoId, boolean obligatoria, Map<String, String> errores) {
        if (texto(mac) == null) {
            if (obligatoria) {
                errores.put(campo, "El campo " + (campo.equals("macWifi") ? "MAC WiFi" : "MAC Ethernet") + " es obligatorio.");
            }
            return;
        }

        if (!Mac.esValida(mac)) {
            errores.put(campo, "La MAC debe tener 12 caracteres hexadecimales (AA:BB:CC:DD:EE:FF).");
            return;
        }

        List<String> otros = equipos.conMac(Mac.normalizar(mac), equipoId);
        if (!otros.isEmpty()) {
            errores.put(campo, "Esta MAC ya está registrada en " + String.join(", ", otros) + ".");
        }
    }

    /** Una de cada herramienta del catálogo (también las desactivadas, para no perder lo que el equipo ya tiene) */
    private void validarAccesosRemotos(List<AccesoRemoto> accesos, Map<String, String> errores) {
        if (accesos == null || accesos.isEmpty()) {
            return;
        }

        Map<String, String> catalogo = herramientasRemotas.todas();
        if (accesos.size() > catalogo.size()) {
            errores.put("accesosRemotos", "El campo accesos remotos no debe tener más de " + catalogo.size() + " elementos.");
            return;
        }

        var vistas = new HashSet<String>();
        for (int i = 0; i < accesos.size(); i++) {
            var acceso = accesos.get(i);
            String herramienta = acceso == null ? null : acceso.herramienta();

            if (herramienta == null || !catalogo.containsKey(herramienta)) {
                errores.put("accesosRemotos." + i + ".herramienta", "Elige una herramienta remota de la lista.");
            } else if (!vistas.add(herramienta)) {
                errores.put("accesosRemotos." + i + ".herramienta", "Elegiste la misma herramienta remota dos veces.");
            }

            String codigo = acceso == null ? null : texto(acceso.codigo());
            if (codigo == null) {
                errores.put("accesosRemotos." + i + ".codigo", "Escribe el código de cada herramienta remota que elegiste.");
            } else if (codigo.length() > 255) {
                errores.put("accesosRemotos." + i + ".codigo", "El código no debe ser mayor que 255 caracteres.");
            }
        }
    }

    private void aplicar(Equipo equipo, Datos datos, Referencias referencias) {
        equipo.setTipoActivo(referencias.tipo());
        equipo.setFabricante(referencias.fabricante());
        equipo.setModelo(referencias.modelo());
        equipo.setEmpresa(referencias.empresa());
        equipo.setSede(referencias.sede());
        // "N/A", "S/N", "NO VISIBLE"…: no tiene serie a la vista; se guarda vacía (no se repite con otros sin serie)
        equipo.setNumeroSerie(sinSerie(texto(datos.numeroSerie())) ? null : texto(datos.numeroSerie()));
        // Solo un celular o tablet tiene un segundo IMEI
        equipo.setImei2(referencias.tipo() != null && "MOVIL".equals(referencias.tipo().getCategoria()) ? texto(datos.imei2()) : null);
        equipo.setColor(texto(datos.color()));
        equipo.setIp(texto(datos.ip()));
        equipo.setMacWifi(Mac.formatear(datos.macWifi()));
        equipo.setMacEthernet(Mac.formatear(datos.macEthernet()));
        equipo.setNombrePc(texto(datos.nombrePc()));
        equipo.setNombreUsuarioPc(texto(datos.nombreUsuarioPc()));
        equipo.setDominio(texto(datos.dominio()));
        equipo.setOsLicenciado(Boolean.TRUE.equals(datos.osLicenciado()));
        equipo.setVpn(texto(datos.vpn()));
        equipo.setUltimoMantenimiento(datos.ultimoMantenimiento());
        equipo.setNotasCondicion(texto(datos.notasCondicion()));
        equipo.setAccesosRemotos(accesosLimpios(datos.accesosRemotos()));
    }

    /**
     * Deja en equipo_software exactamente el sistema operativo y las aplicaciones elegidas. Las filas
     * que siguen conservan su licencia y fecha de instalación (como el sync de v1).
     */
    private void sincronizarSoftware(long equipoId, Datos datos) {
        var elegidos = new HashSet<Long>();
        if (datos.sistemaOperativoId() != null) {
            elegidos.add(datos.sistemaOperativoId());
        }
        if (datos.aplicaciones() != null) {
            elegidos.addAll(datos.aplicaciones());
        }

        // Las filas en la papelera chocarían con el unique (equipo_id, software_id)
        bd.update("DELETE FROM equipo_software WHERE equipo_id = ? AND deleted_at IS NOT NULL", equipoId);

        List<Long> actuales = equipos.softwareInstalado(equipoId);
        for (Long id : actuales) {
            if (!elegidos.contains(id)) {
                bd.update("DELETE FROM equipo_software WHERE equipo_id = ? AND software_id = ?", equipoId, id);
            }
        }
        for (Long id : elegidos) {
            if (!actuales.contains(id)) {
                bd.update("INSERT INTO equipo_software (equipo_id, software_id, created_at, updated_at) VALUES (?, ?, now(), now())", equipoId, id);
            }
        }
    }

    // ── Armado de la ficha ─────────────────────────────────────────────────────

    private Detalle detalle(Equipo e) {
        var instalado = software.findAllById(equipos.softwareInstalado(e.getId()));
        var sistemaOperativo = instalado.stream().filter(s -> Software.SISTEMA_OPERATIVO.equals(s.getTipo())).findFirst()
                .map(EquipoService::softwareInstalado).orElse(null);
        var aplicaciones = instalado.stream().filter(s -> Software.APLICACION.equals(s.getTipo()))
                .sorted(Comparator.comparing(Software::getNombreCompleto)).map(EquipoService::softwareInstalado).toList();

        var asignaciones = consultas.historialDeAsignaciones(e.getId());
        var vigente = asignaciones.stream().filter(a -> a.get("hasta") == null).findFirst()
                .map(a -> new AsignacionActual(((Number) a.get("id")).longValue(), (String) a.get("persona"), (String) a.get("dni"),
                        ((java.sql.Timestamp) a.get("desde")).toLocalDateTime()))
                .orElse(null);

        Modelo m = e.getModelo();
        var especificaciones = m == null ? null
                : new Especificaciones(m.getCpu(), m.getRamGb(), m.getDiscoDuroGb(), m.getTipoDiscoDuro(), m.getSsdGb(), m.getGpu(), m.getMotherboard());

        return new Detalle(e.getId(), e.getEtiqueta(), e.getEstado(), e.getEstado().destinosPosibles(vigente == null),
                e.getTipoActivo() == null ? null : new Referencia(e.getTipoActivo().getId(), e.getTipoActivo().getNombre()),
                e.getFabricante() == null ? null : new Referencia(e.getFabricante().getId(), e.getFabricante().getNombre()),
                m == null ? null : new Referencia(m.getId(), m.getNombre()),
                e.getEmpresa() == null ? null : new Referencia(e.getEmpresa().getId(), e.getEmpresa().getRazonSocial()),
                e.getSede() == null ? null : new Referencia(e.getSede().getId(), e.getSede().getNombre()),
                e.getNumeroSerie(), e.getColor(), e.getIp(), e.getMacWifi(), e.getMacEthernet(), e.getNombrePc(), e.getNombreUsuarioPc(),
                e.getDominio(), e.isOsLicenciado(), e.getVpn(), e.getUltimoMantenimiento(), e.getNotasCondicion(),
                e.getAccesosRemotos() == null ? List.of() : e.getAccesosRemotos(), sistemaOperativo, aplicaciones, especificaciones, vigente,
                consultas.historialDeEstados(e.getId()), asignaciones,
                mantenimientos.deEquipo(e.getId()), imagen(e), e.getCreadoEn(), e.getActualizadoEn(),
                e.getEmpresa() != null && !e.getEmpresa().isPerteneceHolding(), consultas.enGarantia(e.getId()),
                e.getTipoActivo() == null ? null : e.getTipoActivo().getCategoria(), e.getImei2(), reservas.abierta(e.getId()));
    }

    /**
     * La foto del equipo (su evidencia frontal más reciente, o la de otra vista del equipo) o, si no tiene, la de su
     * modelo. Las fotos de soporte y mantenimiento (capturas de pantalla, piezas) y las de defectos no lo representan.
     */
    private ImagenDelEquipo imagen(Equipo e) {
        Long evidencia = bd.query("""
                SELECT id FROM evidencias
                 WHERE equipo_id = ? AND deleted_at IS NULL AND mime_type IN ('image/jpeg', 'image/png', 'image/webp')
                   AND (categoria = 'FRONTAL'
                        OR (tipo_evento NOT IN ('SOPORTE', 'MANTENIMIENTO') AND categoria NOT IN ('DEFECTO', 'NUMERO_SERIE')))
                 ORDER BY (categoria = 'FRONTAL') DESC, created_at DESC, id DESC LIMIT 1
                """, (r, n) -> r.getLong(1), e.getId()).stream().findFirst().orElse(null);
        if (evidencia != null) {
            return new ImagenDelEquipo("EQUIPO", "/api/inventario/equipos/%s/evidencias/%d/archivo"
                    .formatted(UriUtils.encodePathSegment(e.getEtiqueta(), StandardCharsets.UTF_8), evidencia));
        }
        Modelo m = e.getModelo();
        if (m != null && m.getRutaImagen() != null) {
            // La fecha del cambio en la dirección: si se cambia la foto, el navegador no usa la vieja
            long version = m.getActualizadoEn() == null ? 0 : m.getActualizadoEn().toEpochSecond(ZoneOffset.UTC);
            return new ImagenDelEquipo("MODELO", "/api/inventario/modelos/%d/imagen?v=%d".formatted(m.getId(), version));
        }

        return null;
    }

    private static SoftwareInstalado softwareInstalado(Software s) {
        return new SoftwareInstalado(s.getId(), s.getNombreCompleto(), s.isEsAntivirus());
    }

    /**
     * El equipo nuevo que entregó el proveedor por garantía: los mismos datos del anterior (tipo, modelo,
     * empresa, sede, color, dominio...) con su número de serie y la siguiente etiqueta. Queda disponible
     * para asignarlo; la red (IP, MAC, nombre de PC) y los accesos remotos se llenan al configurarlo.
     */
    @Transactional
    public Equipo crearReemplazo(long equipoId, String numeroSerie) {
        var anterior = equipos.findById(equipoId).orElseThrow(() -> new NoEncontrado("El equipo no existe."));
        String serie = texto(numeroSerie);
        if (serie == null) {
            throw new ErrorDeValidacion("numeroSerie", "Escribe el número de serie del equipo nuevo.");
        }
        if (equipos.serieEnUso(serie, null)) {
            throw new ErrorDeValidacion("numeroSerie", "Ya hay un equipo con ese número de serie.");
        }
        String prefijo = prefijo(anterior.getEmpresa(), anterior.getTipoActivo());
        if (prefijo == null) {
            throw new ErrorDeValidacion("numeroSerie", faltaAbreviatura(anterior.getEmpresa(), anterior.getTipoActivo()));
        }
        equipos.bloquearPrefijo(prefijo);

        var nuevo = new Equipo();
        nuevo.setEtiqueta(formatoEtiqueta(prefijo, equipos.mayorNumeroDeEtiqueta(prefijo) + 1));
        nuevo.setEstado(EstadoEquipo.DISPONIBLE);
        nuevo.setTipoActivo(anterior.getTipoActivo());
        nuevo.setFabricante(anterior.getFabricante());
        nuevo.setModelo(anterior.getModelo());
        nuevo.setEmpresa(anterior.getEmpresa());
        nuevo.setSede(anterior.getSede());
        nuevo.setNumeroSerie(serie);
        nuevo.setColor(anterior.getColor());
        nuevo.setDominio(anterior.getDominio());
        nuevo.setOsLicenciado(anterior.isOsLicenciado());
        nuevo.setVpn(anterior.getVpn());
        nuevo.setNotasCondicion("Reemplazo por garantía de " + anterior.getEtiqueta() + ".");
        equipos.save(nuevo);

        return nuevo;
    }

    // ── Utilidades ─────────────────────────────────────────────────────────────

    private Equipo buscar(String etiqueta) {
        return equipos.findByEtiqueta(etiqueta).orElseThrow(() -> new NoEncontrado("El equipo " + etiqueta + " no existe."));
    }

    /** OSF + LAP → "OSFLAP"; null si falta la empresa, el tipo o su abreviatura. */
    private static String prefijo(Empresa empresa, TipoActivo tipo) {
        if (empresa == null || tipo == null || texto(empresa.getAbreviatura()) == null || texto(tipo.getAbreviatura()) == null) {
            return null;
        }

        return (empresa.getAbreviatura().trim() + tipo.getAbreviatura().trim()).toUpperCase();
    }

    /** OSFLAP + 7 → OSFLAP0007; desde 10000 sigue con 5 dígitos (v1 se rompía pasando 9999). */
    static String formatoEtiqueta(String prefijo, int numero) {
        return prefijo + String.format("%04d", numero);
    }

    private static <T> T referencia(Long id, java.util.function.Function<Long, java.util.Optional<T>> buscar, String campo, String nombre,
                                    boolean obligatorio, Map<String, String> errores) {
        if (id == null) {
            if (obligatorio) {
                errores.put(campo, "El campo " + nombre + " es obligatorio.");
            }
            return null;
        }

        var encontrado = buscar.apply(id);
        if (encontrado.isEmpty()) {
            errores.put(campo, "El " + nombre + " seleccionado no existe.");
        }

        return encontrado.orElse(null);
    }

    private static void obligatorio(String valor, String campo, String nombre, boolean alCrear, Map<String, String> errores) {
        if (alCrear && texto(valor) == null) {
            errores.put(campo, "El campo " + nombre + " es obligatorio.");
        }
    }

    private static boolean esIp(String ip) {
        if (!ip.matches("[0-9a-fA-F:.]+")) {
            return false;
        }

        try {
            InetAddress.ofLiteral(ip);
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    /** Sin filas incompletas ni espacios; null si no queda ninguna (como v1). */
    private static List<AccesoRemoto> accesosLimpios(List<AccesoRemoto> accesos) {
        if (accesos == null) {
            return null;
        }

        List<AccesoRemoto> limpios = new ArrayList<>();
        for (var acceso : accesos) {
            if (acceso != null && texto(acceso.herramienta()) != null && texto(acceso.codigo()) != null) {
                limpios.add(new AccesoRemoto(acceso.herramienta().trim(), acceso.codigo().trim()));
            }
        }

        return limpios.isEmpty() ? null : limpios;
    }

    private static String nombreDeEstado(EstadoEquipo estado) {
        return estado.name().toLowerCase().replace('_', ' ');
    }

    private static void lanzarSiHay(Map<String, String> errores) {
        if (!errores.isEmpty()) {
            throw new ErrorDeValidacion(errores);
        }
    }

    private static String texto(String valor) {
        return valor == null || valor.isBlank() ? null : valor.trim();
    }
}
