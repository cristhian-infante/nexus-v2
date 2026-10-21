-- Esquema de Nexus v1 (Laravel) al empezar la v2: línea base de Flyway.
-- En la base existente no se ejecuta (baseline-version=1); crea la base desde cero en desarrollo y pruebas.
-- Generado con pg_dump --schema-only desde la base de Nexus v1 el 2026-10-21.

--
-- PostgreSQL database dump
--


-- Dumped from database version 18.4
-- Dumped by pg_dump version 18.4


--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--



--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--





--
-- Name: actas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.actas (
    id bigint NOT NULL,
    asignacion_id bigint NOT NULL,
    tipo_documento character varying(255) NOT NULL,
    codigo_documento character varying(30) NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    estado_aprobacion character varying(255) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    snapshot_datos json,
    checklist_configuracion json,
    observaciones_admin text,
    observaciones_usuario text,
    motivo_rechazo text,
    rechazado_por bigint,
    fecha_rechazo timestamp(0) without time zone,
    motivo_devolucion character varying(100),
    estado_fisico_equipo character varying(255),
    accesorios_devueltos json,
    aprobado_por bigint,
    fecha_aprobacion timestamp(0) without time zone,
    hash_documento character varying(64),
    url_pdf character varying(255),
    acta_anterior_id bigint,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    causa_averia character varying(20),
    costo_reparacion numeric(10,2),
    moneda_reparacion character varying(3),
    precio_venta numeric(12,2),
    moneda_venta character varying(3),
    cronograma_venta json,
    CONSTRAINT actas_estado_aprobacion_check CHECK (((estado_aprobacion)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'APROBADO'::character varying, 'RECHAZADO'::character varying])::text[]))),
    CONSTRAINT actas_estado_fisico_equipo_check CHECK (((estado_fisico_equipo)::text = ANY ((ARRAY['BUENO'::character varying, 'REGULAR'::character varying, 'DAÑADO'::character varying])::text[]))),
    CONSTRAINT actas_tipo_documento_check CHECK (((tipo_documento)::text = ANY ((ARRAY['ENTREGA'::character varying, 'DEVOLUCION'::character varying, 'VENTA'::character varying])::text[])))
);


--
-- Name: COLUMN actas.snapshot_datos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.snapshot_datos IS 'Datos del equipo, specs, empresa, sede, etc.';


--
-- Name: COLUMN actas.checklist_configuracion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.checklist_configuracion IS 'Solo para ENTREGA: usuario_admin, vpn, office, siga, antivirus';


--
-- Name: COLUMN actas.observaciones_admin; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.observaciones_admin IS 'Lo que escribe el admin al asignar';


--
-- Name: COLUMN actas.observaciones_usuario; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.observaciones_usuario IS 'Lo que escribe el usuario al aprobar';


--
-- Name: COLUMN actas.accesorios_devueltos; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.accesorios_devueltos IS 'Array: ["cargador", "funda", "mouse"]';


--
-- Name: COLUMN actas.hash_documento; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.hash_documento IS 'SHA-256 generado al aprobar';


--
-- Name: COLUMN actas.causa_averia; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.causa_averia IS 'Solo si el motivo es AVERIA: FALLA_EQUIPO o ERROR_USUARIO';


--
-- Name: COLUMN actas.costo_reparacion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.costo_reparacion IS 'Solo si la avería fue por error del usuario';


--
-- Name: COLUMN actas.cronograma_venta; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.actas.cronograma_venta IS 'Cuotas de descuento: [{item, periodo (YYYY-MM), monto}]';


--
-- Name: actas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.actas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: actas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.actas_id_seq OWNED BY public.actas.id;


--
-- Name: aplicaciones_internas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aplicaciones_internas (
    id bigint NOT NULL,
    nombre character varying(100) NOT NULL,
    descripcion character varying(200),
    plataforma character varying(10) DEFAULT 'web'::character varying NOT NULL,
    responsable_id bigint,
    orden smallint DEFAULT '0'::smallint NOT NULL,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: aplicaciones_internas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aplicaciones_internas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aplicaciones_internas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aplicaciones_internas_id_seq OWNED BY public.aplicaciones_internas.id;


--
-- Name: areas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.areas (
    id bigint NOT NULL,
    nombre character varying(150) NOT NULL,
    padre_id bigint,
    jefe_id bigint,
    gerente_id bigint,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: areas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.areas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: areas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.areas_id_seq OWNED BY public.areas.id;


--
-- Name: asignaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.asignaciones (
    id bigint NOT NULL,
    equipo_id bigint,
    persona_id bigint,
    fecha_asignacion timestamp(0) without time zone NOT NULL,
    entregado_por bigint,
    motivo_asignacion character varying(30),
    fecha_devolucion timestamp(0) without time zone,
    fecha_devolucion_estimada timestamp(0) without time zone,
    recibido_por bigint,
    motivo_devolucion character varying(30),
    observaciones text,
    precio_reposicion numeric(12,2),
    moneda_reposicion character varying(255) DEFAULT 'PEN'::character varying NOT NULL,
    tipo_asignacion character varying(255),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    solicitud_id bigint,
    CONSTRAINT asignaciones_moneda_reposicion_check CHECK (((moneda_reposicion)::text = ANY ((ARRAY['PEN'::character varying, 'USD'::character varying])::text[]))),
    CONSTRAINT asignaciones_tipo_asignacion_check CHECK (((tipo_asignacion)::text = ANY ((ARRAY['SOLICITUD_INFRA'::character varying, 'CAMBIO_EQUIPO'::character varying, 'PRESTAMO_TEMPORAL'::character varying, 'ASIGNACION_DIRECTA'::character varying, 'VENTA'::character varying])::text[])))
);


--
-- Name: COLUMN asignaciones.precio_reposicion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asignaciones.precio_reposicion IS 'Precio a cobrar si el usuario pierde o daña el equipo';


--
-- Name: COLUMN asignaciones.moneda_reposicion; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asignaciones.moneda_reposicion IS 'Moneda del precio de reposición';


--
-- Name: asignaciones_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.asignaciones_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: asignaciones_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.asignaciones_id_seq OWNED BY public.asignaciones.id;


--
-- Name: cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cache (
    key character varying(255) NOT NULL,
    value text NOT NULL,
    expiration bigint NOT NULL
);


--
-- Name: cache_locks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cache_locks (
    key character varying(255) NOT NULL,
    owner character varying(255) NOT NULL,
    expiration bigint NOT NULL
);


--
-- Name: cargos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cargos (
    id bigint NOT NULL,
    nombre character varying(255) NOT NULL,
    descripcion text,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: cargos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cargos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cargos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cargos_id_seq OWNED BY public.cargos.id;


--
-- Name: checklist_seguridad; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checklist_seguridad (
    id bigint NOT NULL,
    equipo_id bigint NOT NULL,
    bloqueo_usb boolean DEFAULT false NOT NULL,
    controles_basc boolean DEFAULT false NOT NULL,
    onedrive boolean DEFAULT false NOT NULL,
    siga boolean DEFAULT false NOT NULL,
    disco_x boolean DEFAULT false NOT NULL,
    bartender boolean DEFAULT false NOT NULL,
    fecha_verificacion timestamp(0) without time zone,
    verificado_por bigint,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: checklist_seguridad_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.checklist_seguridad_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: checklist_seguridad_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.checklist_seguridad_id_seq OWNED BY public.checklist_seguridad.id;


--
-- Name: compra_documentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.compra_documentos (
    id bigint NOT NULL,
    compra_id bigint NOT NULL,
    url text NOT NULL
);


--
-- Name: compra_documentos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.compra_documentos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: compra_documentos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.compra_documentos_id_seq OWNED BY public.compra_documentos.id;


--
-- Name: compra_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.compra_items (
    id bigint NOT NULL,
    compra_id bigint NOT NULL,
    equipo_id bigint NOT NULL,
    empresa_id bigint NOT NULL,
    precio_compra_soles numeric(12,2),
    precio_compra_dolares numeric(12,2),
    precio_alquiler_soles numeric(12,2),
    precio_alquiler_dolares numeric(12,2),
    garantia_meses integer,
    observaciones text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint
);


--
-- Name: compra_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.compra_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: compra_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.compra_items_id_seq OWNED BY public.compra_items.id;


--
-- Name: compras; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.compras (
    id bigint NOT NULL,
    numero_documento character varying(255) NOT NULL,
    tipo_compra character varying(255) DEFAULT 'COMPRA'::character varying NOT NULL,
    fecha_compra date NOT NULL,
    proveedor character varying(255) NOT NULL,
    proveedor_contacto character varying(255),
    proveedor_telefono character varying(255),
    moneda character varying(255) DEFAULT 'PEN'::character varying NOT NULL,
    subtotal numeric(12,2),
    igv numeric(12,2),
    total numeric(12,2),
    tipo_cambio_id bigint,
    condiciones_garantia text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    CONSTRAINT compras_moneda_check CHECK (((moneda)::text = ANY ((ARRAY['PEN'::character varying, 'USD'::character varying])::text[]))),
    CONSTRAINT compras_tipo_compra_check CHECK (((tipo_compra)::text = ANY ((ARRAY['COMPRA'::character varying, 'ALQUILER'::character varying])::text[])))
);


--
-- Name: compras_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.compras_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: compras_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.compras_id_seq OWNED BY public.compras.id;


--
-- Name: empresa_sede; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.empresa_sede (
    id bigint NOT NULL,
    empresa_id bigint NOT NULL,
    sede_id bigint,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    estado boolean DEFAULT true NOT NULL,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: empresa_sede_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.empresa_sede_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: empresa_sede_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.empresa_sede_id_seq OWNED BY public.empresa_sede.id;


--
-- Name: empresas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.empresas (
    id bigint NOT NULL,
    ruc character varying(20),
    razon_social character varying(255) NOT NULL,
    abreviatura character varying(20),
    es_matriz boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    estado boolean DEFAULT true NOT NULL,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    aplica_siga boolean DEFAULT true NOT NULL,
    aplica_sap boolean DEFAULT false NOT NULL
);


--
-- Name: empresas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.empresas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: empresas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.empresas_id_seq OWNED BY public.empresas.id;


--
-- Name: equipo_estado_historial; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipo_estado_historial (
    id bigint NOT NULL,
    equipo_id bigint NOT NULL,
    estado_anterior character varying(255),
    estado_nuevo character varying(255) NOT NULL,
    motivo text,
    usuario_id bigint,
    fecha_cambio timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: equipo_estado_historial_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.equipo_estado_historial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: equipo_estado_historial_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.equipo_estado_historial_id_seq OWNED BY public.equipo_estado_historial.id;


--
-- Name: equipo_software; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipo_software (
    id bigint NOT NULL,
    equipo_id bigint NOT NULL,
    software_id bigint NOT NULL,
    licencia_id bigint,
    fecha_instalacion date,
    deleted_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: equipo_software_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.equipo_software_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: equipo_software_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.equipo_software_id_seq OWNED BY public.equipo_software.id;


--
-- Name: equipos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipos (
    id bigint NOT NULL,
    etiqueta character varying(255) NOT NULL,
    estado character varying(255) DEFAULT 'DISPONIBLE'::character varying NOT NULL,
    tipo_activo_id bigint,
    fabricante_id bigint,
    modelo_id bigint,
    empresa_id bigint,
    sede_id bigint,
    numero_serie character varying(255),
    color character varying(255),
    ip character varying(255),
    mac_wifi character varying(255),
    mac_ethernet character varying(255),
    nombre_pc character varying(255),
    nombre_usuario_pc character varying(255),
    dominio character varying(255),
    os_licenciado boolean DEFAULT false NOT NULL,
    vpn character varying(255),
    ultimo_mantenimiento date,
    notas_condicion text,
    motivo_baja character varying(255),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    accesos_remotos json,
    CONSTRAINT equipos_estado_check CHECK (((estado)::text = ANY ((ARRAY['DISPONIBLE'::character varying, 'ASIGNADO'::character varying, 'RESERVADO'::character varying, 'INOPERATIVO'::character varying, 'EN_MANTENIMIENTO'::character varying, 'EN_REPARACION'::character varying, 'INACTIVO'::character varying])::text[]))),
    CONSTRAINT equipos_vpn_check CHECK (((vpn)::text = ANY ((ARRAY['Wireguard'::character varying, 'Otro'::character varying])::text[])))
);


--
-- Name: equipos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.equipos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: equipos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.equipos_id_seq OWNED BY public.equipos.id;


--
-- Name: evidencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evidencias (
    id bigint NOT NULL,
    equipo_id bigint NOT NULL,
    asignacion_id bigint,
    acta_id bigint,
    tipo_evento character varying(255) NOT NULL,
    categoria character varying(255) DEFAULT 'OTRO'::character varying NOT NULL,
    disco character varying(255) DEFAULT 'uploads'::character varying NOT NULL,
    ruta_archivo character varying(255) NOT NULL,
    nombre_original character varying(255),
    mime_type character varying(255),
    tamano_bytes bigint,
    hash_sha256 character varying(64),
    notas text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    solicitud_id bigint,
    CONSTRAINT evidencias_categoria_check CHECK (((categoria)::text = ANY ((ARRAY['FRONTAL'::character varying, 'TRASERA'::character varying, 'LATERAL'::character varying, 'TECLADO'::character varying, 'PANTALLA'::character varying, 'NUMERO_SERIE'::character varying, 'DEFECTO'::character varying, 'OTRO'::character varying])::text[]))),
    CONSTRAINT evidencias_tipo_evento_check CHECK (((tipo_evento)::text = ANY ((ARRAY['REGISTRO_INICIAL'::character varying, 'ENTREGA'::character varying, 'DEVOLUCION'::character varying, 'MANTENIMIENTO'::character varying, 'BAJA'::character varying, 'INSPECCION'::character varying])::text[])))
);


--
-- Name: evidencias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.evidencias_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: evidencias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.evidencias_id_seq OWNED BY public.evidencias.id;


--
-- Name: fabricante_tipo_activo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fabricante_tipo_activo (
    id bigint NOT NULL,
    fabricante_id bigint NOT NULL,
    tipo_activo_id bigint NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: fabricante_tipo_activo_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.fabricante_tipo_activo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fabricante_tipo_activo_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.fabricante_tipo_activo_id_seq OWNED BY public.fabricante_tipo_activo.id;


--
-- Name: fabricantes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fabricantes (
    id bigint NOT NULL,
    nombre character varying(100) NOT NULL,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: fabricantes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.fabricantes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fabricantes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.fabricantes_id_seq OWNED BY public.fabricantes.id;


--
-- Name: failed_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.failed_jobs (
    id bigint NOT NULL,
    uuid character varying(255) NOT NULL,
    connection character varying(255) NOT NULL,
    queue character varying(255) NOT NULL,
    payload text NOT NULL,
    exception text NOT NULL,
    failed_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: failed_jobs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.failed_jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: failed_jobs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.failed_jobs_id_seq OWNED BY public.failed_jobs.id;


--
-- Name: firmas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.firmas (
    id bigint NOT NULL,
    acta_id bigint NOT NULL,
    firmante_persona_id bigint NOT NULL,
    tipo_firma character varying(255) NOT NULL,
    ruta_imagen_firma character varying(255) NOT NULL,
    hash_snapshot character varying(255),
    ip_origen character varying(255),
    user_agent character varying(255),
    firmado_en timestamp(0) without time zone NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    CONSTRAINT firmas_tipo_firma_check CHECK (((tipo_firma)::text = ANY ((ARRAY['ENTREGA'::character varying, 'DEVOLUCION'::character varying, 'VENTA'::character varying])::text[])))
);


--
-- Name: firmas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.firmas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: firmas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.firmas_id_seq OWNED BY public.firmas.id;


--
-- Name: firmas_usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.firmas_usuarios (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    ruta_imagen character varying(255) NOT NULL,
    nombre_mostrar character varying(255) NOT NULL,
    cargo character varying(255),
    email_contacto character varying(255),
    notas text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: firmas_usuarios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.firmas_usuarios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: firmas_usuarios_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.firmas_usuarios_id_seq OWNED BY public.firmas_usuarios.id;


--
-- Name: jerarquias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.jerarquias (
    id bigint NOT NULL,
    persona_id bigint NOT NULL,
    jefe_directo_id bigint,
    gerente_id bigint,
    jefe_es_gerente boolean DEFAULT false NOT NULL,
    empresa_id bigint,
    sede_id bigint,
    tipo_flujo character varying(50),
    vigente_desde date,
    vigente_hasta date,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: COLUMN jerarquias.jefe_es_gerente; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.jerarquias.jefe_es_gerente IS 'true cuando jefe_directo y gerente son la misma persona';


--
-- Name: COLUMN jerarquias.tipo_flujo; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.jerarquias.tipo_flujo IS 'Ej: infraestructura, compras, vacaciones. Null = general';


--
-- Name: jerarquias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.jerarquias_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: jerarquias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.jerarquias_id_seq OWNED BY public.jerarquias.id;


--
-- Name: job_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.job_batches (
    id character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    total_jobs integer NOT NULL,
    pending_jobs integer NOT NULL,
    failed_jobs integer NOT NULL,
    failed_job_ids text NOT NULL,
    options text,
    cancelled_at integer,
    created_at integer NOT NULL,
    finished_at integer
);


--
-- Name: jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.jobs (
    id bigint NOT NULL,
    queue character varying(255) NOT NULL,
    payload text NOT NULL,
    attempts smallint NOT NULL,
    reserved_at integer,
    available_at integer NOT NULL,
    created_at integer NOT NULL
);


--
-- Name: jobs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: jobs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.jobs_id_seq OWNED BY public.jobs.id;


--
-- Name: licencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.licencias (
    id bigint NOT NULL,
    software_id bigint NOT NULL,
    tipo_licencia character varying(30) NOT NULL,
    clave text,
    cantidad_puestos integer DEFAULT 1 NOT NULL,
    proveedor character varying(150),
    numero_documento character varying(50),
    costo numeric(12,2),
    moneda character(3),
    fecha_adquisicion date,
    fecha_inicio date,
    fecha_vencimiento date,
    observaciones text,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    documento_url character varying(2048)
);


--
-- Name: licencias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.licencias_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: licencias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.licencias_id_seq OWNED BY public.licencias.id;


--
-- Name: mantenimientos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mantenimientos (
    id bigint NOT NULL,
    equipo_id bigint NOT NULL,
    fecha_mantenimiento date NOT NULL,
    tipo character varying(255) NOT NULL,
    descripcion text NOT NULL,
    acciones_realizadas text,
    repuestos_utilizados text,
    proximo_mantenimiento date,
    costo_mantenimiento numeric(12,2),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    CONSTRAINT mantenimientos_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['PREVENTIVO'::character varying, 'CORRECTIVO'::character varying, 'PREDICTIVO'::character varying])::text[])))
);


--
-- Name: mantenimientos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.mantenimientos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: mantenimientos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.mantenimientos_id_seq OWNED BY public.mantenimientos.id;


--
-- Name: migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.migrations (
    id integer NOT NULL,
    migration character varying(255) NOT NULL,
    batch integer NOT NULL
);


--
-- Name: migrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.migrations_id_seq OWNED BY public.migrations.id;


--
-- Name: model_has_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.model_has_permissions (
    permission_id bigint NOT NULL,
    model_type character varying(255) NOT NULL,
    model_id bigint NOT NULL
);


--
-- Name: model_has_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.model_has_roles (
    role_id bigint NOT NULL,
    model_type character varying(255) NOT NULL,
    model_id bigint NOT NULL
);


--
-- Name: modelos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.modelos (
    id bigint NOT NULL,
    tipo_activo_id bigint NOT NULL,
    fabricante_id bigint NOT NULL,
    nombre character varying(150) NOT NULL,
    cpu character varying(255),
    ram_gb integer,
    disco_duro_gb integer,
    tipo_disco_duro character varying(255),
    ssd_gb integer,
    gpu character varying(255),
    motherboard character varying(255),
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: modelos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.modelos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: modelos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.modelos_id_seq OWNED BY public.modelos.id;


--
-- Name: modulos_siga; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.modulos_siga (
    id bigint NOT NULL,
    nombre character varying(100) NOT NULL,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: modulos_siga_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.modulos_siga_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: modulos_siga_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.modulos_siga_id_seq OWNED BY public.modulos_siga.id;


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid NOT NULL,
    type character varying(255) NOT NULL,
    notifiable_type character varying(255) NOT NULL,
    notifiable_id bigint NOT NULL,
    data text NOT NULL,
    read_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: password_reset_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_tokens (
    email character varying(255) NOT NULL,
    token character varying(255) NOT NULL,
    created_at timestamp(0) without time zone
);


--
-- Name: perfil_tecnico_categoria; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perfil_tecnico_categoria (
    perfil_tecnico_id bigint NOT NULL,
    categoria_id bigint NOT NULL
);


--
-- Name: perfil_tecnico_zona; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perfil_tecnico_zona (
    perfil_tecnico_id bigint NOT NULL,
    zona_id bigint NOT NULL
);


--
-- Name: perfiles_tecnico; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perfiles_tecnico (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    disponible boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: perfiles_tecnico_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.perfiles_tecnico_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: perfiles_tecnico_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.perfiles_tecnico_id_seq OWNED BY public.perfiles_tecnico.id;


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id bigint NOT NULL,
    name character varying(255) NOT NULL,
    guard_name character varying(255) NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: permissions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.permissions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: permissions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.permissions_id_seq OWNED BY public.permissions.id;


--
-- Name: personas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.personas (
    id bigint NOT NULL,
    tipo_documento character varying(255),
    numero_documento character varying(255),
    nombres character varying(255) NOT NULL,
    apellidos character varying(255),
    correo character varying(255),
    empresa_id bigint,
    sede_id bigint,
    cargo_id bigint,
    departamento character varying(255),
    ciudad character varying(255),
    pais character varying(255),
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: personas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.personas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: personas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.personas_id_seq OWNED BY public.personas.id;


--
-- Name: role_has_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_has_permissions (
    permission_id bigint NOT NULL,
    role_id bigint NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id bigint NOT NULL,
    name character varying(255) NOT NULL,
    guard_name character varying(255) NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: roles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.roles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.roles_id_seq OWNED BY public.roles.id;


--
-- Name: sedes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sedes (
    id bigint NOT NULL,
    nombre character varying(255) NOT NULL,
    localidad character varying(255),
    pais character varying(255),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    estado boolean DEFAULT true NOT NULL,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    zona_id bigint
);


--
-- Name: sedes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sedes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sedes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sedes_id_seq OWNED BY public.sedes.id;


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id character varying(255) NOT NULL,
    user_id bigint,
    ip_address character varying(45),
    user_agent text,
    payload text NOT NULL,
    last_activity integer NOT NULL
);


--
-- Name: software; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.software (
    id bigint NOT NULL,
    tipo character varying(30) NOT NULL,
    nombre character varying(100) NOT NULL,
    nombre_mostrar character varying(150),
    version character varying(50) DEFAULT ''::character varying NOT NULL,
    fabricante character varying(100),
    arquitectura character varying(10),
    descripcion text,
    requiere_licencia boolean DEFAULT false NOT NULL,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    es_antivirus boolean DEFAULT false NOT NULL,
    criticidad character varying(30),
    tipo_aplicacion character varying(30),
    ciclo_vida character varying(30),
    stack_front character varying(150),
    stack_back character varying(150),
    stack_db character varying(150),
    infraestructura character varying(30),
    mecanismo_despliegue character varying(30),
    repositorio_url character varying(255)
);


--
-- Name: software_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.software_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: software_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.software_id_seq OWNED BY public.software.id;


--
-- Name: solicitud_correos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_correos (
    id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    tipo character varying(10) DEFAULT 'personal'::character varying NOT NULL,
    licencias json,
    detalle text
);


--
-- Name: solicitud_correos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitud_correos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitud_correos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitud_correos_id_seq OWNED BY public.solicitud_correos.id;


--
-- Name: solicitud_equipos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_equipos (
    id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    laptop boolean DEFAULT false NOT NULL,
    pc boolean DEFAULT false NOT NULL,
    impresora boolean DEFAULT false NOT NULL,
    tablet boolean DEFAULT false NOT NULL,
    otros boolean DEFAULT false NOT NULL,
    telefonia character varying(15) DEFAULT 'ninguna'::character varying NOT NULL,
    detalle text
);


--
-- Name: solicitud_equipos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitud_equipos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitud_equipos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitud_equipos_id_seq OWNED BY public.solicitud_equipos.id;


--
-- Name: solicitud_historial; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_historial (
    id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    usuario_id bigint,
    accion character varying(30) NOT NULL,
    detalle text,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: solicitud_historial_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitud_historial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitud_historial_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitud_historial_id_seq OWNED BY public.solicitud_historial.id;


--
-- Name: solicitud_ias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_ias (
    id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    claude boolean DEFAULT false NOT NULL,
    chatgpt boolean DEFAULT false NOT NULL,
    gemini boolean DEFAULT false NOT NULL,
    copilot boolean DEFAULT false NOT NULL,
    detalle text
);


--
-- Name: solicitud_ias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitud_ias_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitud_ias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitud_ias_id_seq OWNED BY public.solicitud_ias.id;


--
-- Name: solicitud_sap_empresa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_sap_empresa (
    solicitud_sap_id bigint NOT NULL,
    empresa_id bigint NOT NULL
);


--
-- Name: solicitud_saps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_saps (
    id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    modo character varying(10) DEFAULT 'lectura'::character varying NOT NULL,
    detalle text
);


--
-- Name: solicitud_saps_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitud_saps_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitud_saps_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitud_saps_id_seq OWNED BY public.solicitud_saps.id;


--
-- Name: solicitud_siga_accesos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_siga_accesos (
    id bigint NOT NULL,
    solicitud_siga_id bigint NOT NULL,
    modulo_siga_id bigint NOT NULL,
    permiso character varying(12) NOT NULL
);


--
-- Name: solicitud_siga_accesos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitud_siga_accesos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitud_siga_accesos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitud_siga_accesos_id_seq OWNED BY public.solicitud_siga_accesos.id;


--
-- Name: solicitud_siga_empresa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_siga_empresa (
    solicitud_siga_id bigint NOT NULL,
    empresa_id bigint NOT NULL
);


--
-- Name: solicitud_sigas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_sigas (
    id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    detalle text
);


--
-- Name: solicitud_sigas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitud_sigas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitud_sigas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitud_sigas_id_seq OWNED BY public.solicitud_sigas.id;


--
-- Name: solicitudes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitudes (
    id bigint NOT NULL,
    numero integer NOT NULL,
    solicitante_id bigint NOT NULL,
    para_quien character varying(20) DEFAULT 'para_mi'::character varying NOT NULL,
    persona_nombre character varying(150) NOT NULL,
    fecha_ingreso date,
    documento character varying(20),
    cargo character varying(150),
    empresa_id bigint,
    area_id bigint,
    sede_id bigint,
    supervisor character varying(150),
    contacto character varying(150),
    canal_notificacion character varying(10) DEFAULT 'teams'::character varying NOT NULL,
    estado character varying(20) DEFAULT 'pend_jefe'::character varying NOT NULL,
    jefe_id bigint,
    aprobada_jefe_at timestamp(0) without time zone,
    gerente_id bigint,
    aprobada_gerente_at timestamp(0) without time zone,
    autoaprobada boolean DEFAULT false NOT NULL,
    rechazada_por bigint,
    motivo_rechazo text,
    atendido_por bigint,
    en_atencion_at timestamp(0) without time zone,
    completada_at timestamp(0) without time zone,
    notas_atencion text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    helpdesk_id bigint
);


--
-- Name: solicitudes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitudes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitudes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitudes_id_seq OWNED BY public.solicitudes.id;


--
-- Name: ticket_adjuntos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_adjuntos (
    id bigint NOT NULL,
    ticket_id bigint NOT NULL,
    comentario_id bigint,
    subido_por bigint NOT NULL,
    ruta character varying(255) NOT NULL,
    nombre_original character varying(255) NOT NULL,
    mime character varying(150),
    tamano integer NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: ticket_adjuntos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ticket_adjuntos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ticket_adjuntos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ticket_adjuntos_id_seq OWNED BY public.ticket_adjuntos.id;


--
-- Name: ticket_categorias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_categorias (
    id bigint NOT NULL,
    nombre character varying(100) NOT NULL,
    descripcion character varying(255),
    grupo character varying(10) DEFAULT 'soporte'::character varying NOT NULL,
    pregunta character varying(20),
    prioridad_defecto character varying(10) DEFAULT 'media'::character varying NOT NULL,
    icono character varying(40) DEFAULT 'tag'::character varying NOT NULL,
    orden smallint DEFAULT '50'::smallint NOT NULL,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: ticket_categorias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ticket_categorias_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ticket_categorias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ticket_categorias_id_seq OWNED BY public.ticket_categorias.id;


--
-- Name: ticket_comentarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_comentarios (
    id bigint NOT NULL,
    ticket_id bigint NOT NULL,
    autor_id bigint NOT NULL,
    cuerpo text,
    es_interno boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: ticket_comentarios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ticket_comentarios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ticket_comentarios_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ticket_comentarios_id_seq OWNED BY public.ticket_comentarios.id;


--
-- Name: ticket_historial; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_historial (
    id bigint NOT NULL,
    ticket_id bigint NOT NULL,
    usuario_id bigint,
    campo character varying(50) NOT NULL,
    valor_anterior character varying(200),
    valor_nuevo character varying(200),
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: ticket_historial_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ticket_historial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ticket_historial_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ticket_historial_id_seq OWNED BY public.ticket_historial.id;


--
-- Name: ticket_slas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ticket_slas (
    id bigint NOT NULL,
    prioridad character varying(10) NOT NULL,
    horas_respuesta smallint NOT NULL,
    horas_resolucion smallint NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: ticket_slas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ticket_slas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ticket_slas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ticket_slas_id_seq OWNED BY public.ticket_slas.id;


--
-- Name: tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tickets (
    id bigint NOT NULL,
    grupo character varying(10) NOT NULL,
    numero integer NOT NULL,
    titulo character varying(200) NOT NULL,
    descripcion text NOT NULL,
    estado character varying(20) DEFAULT 'nuevo'::character varying NOT NULL,
    prioridad character varying(10) DEFAULT 'media'::character varying NOT NULL,
    categoria_id bigint NOT NULL,
    modulo_siga_id bigint,
    actualizacion_siga character varying(10),
    aplicacion_interna_id bigint,
    sede_id bigint,
    equipo_id bigint,
    creador_id bigint NOT NULL,
    asignado_id bigint,
    solucion text,
    resuelto_at timestamp(0) without time zone,
    cerrado_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    primera_respuesta_at timestamp(0) without time zone,
    vence_respuesta_at timestamp(0) without time zone,
    vence_resolucion_at timestamp(0) without time zone,
    pausado_desde timestamp(0) without time zone,
    segundos_en_pausa integer DEFAULT 0 NOT NULL,
    recordatorio_cierre_at timestamp(0) without time zone,
    cerrado_por_silencio boolean DEFAULT false NOT NULL,
    aviso_vencimiento_at timestamp(0) without time zone,
    helpdesk_id bigint
);


--
-- Name: tickets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tickets_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tickets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tickets_id_seq OWNED BY public.tickets.id;


--
-- Name: tipo_activos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipo_activos (
    id bigint NOT NULL,
    abreviatura character varying(255),
    nombre character varying(100) NOT NULL,
    descripcion text,
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: tipo_activos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tipo_activos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tipo_activos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tipo_activos_id_seq OWNED BY public.tipo_activos.id;


--
-- Name: tipo_cambio; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipo_cambio (
    id bigint NOT NULL,
    fecha date NOT NULL,
    compra numeric(8,4),
    venta numeric(8,4),
    estado boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint
);


--
-- Name: tipo_cambio_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tipo_cambio_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tipo_cambio_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tipo_cambio_id_seq OWNED BY public.tipo_cambio.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255),
    email_verified_at timestamp(0) without time zone,
    password character varying(255),
    estado boolean DEFAULT true NOT NULL,
    remember_token character varying(100),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    two_factor_secret text,
    two_factor_recovery_codes text,
    two_factor_confirmed_at timestamp(0) without time zone,
    persona_id bigint,
    must_change_password boolean DEFAULT true NOT NULL,
    password_changed_at timestamp(0) without time zone,
    creado_por bigint,
    actualizado_por bigint,
    eliminado_por bigint,
    entra_object_id character varying(36),
    entra_ultimo_login_at timestamp(0) without time zone,
    area_ad character varying(150),
    jefe_ad_nombre character varying(150),
    jefe_ad_correo character varying(150)
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: vacaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vacaciones (
    id bigint NOT NULL,
    codigo character varying(10) NOT NULL,
    user_id bigint NOT NULL,
    fecha_inicio date NOT NULL,
    fecha_fin date NOT NULL,
    dias smallint NOT NULL,
    estado character varying(20) DEFAULT 'creado'::character varying NOT NULL,
    observaciones text,
    formato_ruta character varying(255),
    formato_nombre character varying(255),
    formato_subido_at timestamp(0) without time zone,
    formato_firmado_ruta character varying(255),
    firmado_por bigint,
    firmado_at timestamp(0) without time zone,
    motivo text,
    creado_por bigint,
    actualizado_por bigint,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone
);


--
-- Name: vacaciones_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.vacaciones_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: vacaciones_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.vacaciones_id_seq OWNED BY public.vacaciones.id;


--
-- Name: zonas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zonas (
    id bigint NOT NULL,
    nombre character varying(50) NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: zonas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.zonas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: zonas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.zonas_id_seq OWNED BY public.zonas.id;


--
-- Name: actas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actas ALTER COLUMN id SET DEFAULT nextval('public.actas_id_seq'::regclass);


--
-- Name: aplicaciones_internas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aplicaciones_internas ALTER COLUMN id SET DEFAULT nextval('public.aplicaciones_internas_id_seq'::regclass);


--
-- Name: areas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas ALTER COLUMN id SET DEFAULT nextval('public.areas_id_seq'::regclass);


--
-- Name: asignaciones id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asignaciones ALTER COLUMN id SET DEFAULT nextval('public.asignaciones_id_seq'::regclass);


--
-- Name: cargos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cargos ALTER COLUMN id SET DEFAULT nextval('public.cargos_id_seq'::regclass);


--
-- Name: checklist_seguridad id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checklist_seguridad ALTER COLUMN id SET DEFAULT nextval('public.checklist_seguridad_id_seq'::regclass);


--
-- Name: compra_documentos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_documentos ALTER COLUMN id SET DEFAULT nextval('public.compra_documentos_id_seq'::regclass);


--
-- Name: compra_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_items ALTER COLUMN id SET DEFAULT nextval('public.compra_items_id_seq'::regclass);


--
-- Name: compras id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras ALTER COLUMN id SET DEFAULT nextval('public.compras_id_seq'::regclass);


--
-- Name: empresa_sede id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa_sede ALTER COLUMN id SET DEFAULT nextval('public.empresa_sede_id_seq'::regclass);


--
-- Name: empresas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresas ALTER COLUMN id SET DEFAULT nextval('public.empresas_id_seq'::regclass);


--
-- Name: equipo_estado_historial id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_estado_historial ALTER COLUMN id SET DEFAULT nextval('public.equipo_estado_historial_id_seq'::regclass);


--
-- Name: equipo_software id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_software ALTER COLUMN id SET DEFAULT nextval('public.equipo_software_id_seq'::regclass);


--
-- Name: equipos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos ALTER COLUMN id SET DEFAULT nextval('public.equipos_id_seq'::regclass);


--
-- Name: evidencias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidencias ALTER COLUMN id SET DEFAULT nextval('public.evidencias_id_seq'::regclass);


--
-- Name: fabricante_tipo_activo id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fabricante_tipo_activo ALTER COLUMN id SET DEFAULT nextval('public.fabricante_tipo_activo_id_seq'::regclass);


--
-- Name: fabricantes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fabricantes ALTER COLUMN id SET DEFAULT nextval('public.fabricantes_id_seq'::regclass);


--
-- Name: failed_jobs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.failed_jobs ALTER COLUMN id SET DEFAULT nextval('public.failed_jobs_id_seq'::regclass);


--
-- Name: firmas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmas ALTER COLUMN id SET DEFAULT nextval('public.firmas_id_seq'::regclass);


--
-- Name: firmas_usuarios id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmas_usuarios ALTER COLUMN id SET DEFAULT nextval('public.firmas_usuarios_id_seq'::regclass);


--
-- Name: jerarquias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jerarquias ALTER COLUMN id SET DEFAULT nextval('public.jerarquias_id_seq'::regclass);


--
-- Name: jobs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jobs ALTER COLUMN id SET DEFAULT nextval('public.jobs_id_seq'::regclass);


--
-- Name: licencias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.licencias ALTER COLUMN id SET DEFAULT nextval('public.licencias_id_seq'::regclass);


--
-- Name: mantenimientos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mantenimientos ALTER COLUMN id SET DEFAULT nextval('public.mantenimientos_id_seq'::regclass);


--
-- Name: migrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations ALTER COLUMN id SET DEFAULT nextval('public.migrations_id_seq'::regclass);


--
-- Name: modelos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modelos ALTER COLUMN id SET DEFAULT nextval('public.modelos_id_seq'::regclass);


--
-- Name: modulos_siga id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modulos_siga ALTER COLUMN id SET DEFAULT nextval('public.modulos_siga_id_seq'::regclass);


--
-- Name: perfiles_tecnico id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfiles_tecnico ALTER COLUMN id SET DEFAULT nextval('public.perfiles_tecnico_id_seq'::regclass);


--
-- Name: permissions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions ALTER COLUMN id SET DEFAULT nextval('public.permissions_id_seq'::regclass);


--
-- Name: personas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personas ALTER COLUMN id SET DEFAULT nextval('public.personas_id_seq'::regclass);


--
-- Name: roles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles ALTER COLUMN id SET DEFAULT nextval('public.roles_id_seq'::regclass);


--
-- Name: sedes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sedes ALTER COLUMN id SET DEFAULT nextval('public.sedes_id_seq'::regclass);


--
-- Name: software id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.software ALTER COLUMN id SET DEFAULT nextval('public.software_id_seq'::regclass);


--
-- Name: solicitud_correos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_correos ALTER COLUMN id SET DEFAULT nextval('public.solicitud_correos_id_seq'::regclass);


--
-- Name: solicitud_equipos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_equipos ALTER COLUMN id SET DEFAULT nextval('public.solicitud_equipos_id_seq'::regclass);


--
-- Name: solicitud_historial id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_historial ALTER COLUMN id SET DEFAULT nextval('public.solicitud_historial_id_seq'::regclass);


--
-- Name: solicitud_ias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_ias ALTER COLUMN id SET DEFAULT nextval('public.solicitud_ias_id_seq'::regclass);


--
-- Name: solicitud_saps id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_saps ALTER COLUMN id SET DEFAULT nextval('public.solicitud_saps_id_seq'::regclass);


--
-- Name: solicitud_siga_accesos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_siga_accesos ALTER COLUMN id SET DEFAULT nextval('public.solicitud_siga_accesos_id_seq'::regclass);


--
-- Name: solicitud_sigas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_sigas ALTER COLUMN id SET DEFAULT nextval('public.solicitud_sigas_id_seq'::regclass);


--
-- Name: solicitudes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes ALTER COLUMN id SET DEFAULT nextval('public.solicitudes_id_seq'::regclass);


--
-- Name: ticket_adjuntos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_adjuntos ALTER COLUMN id SET DEFAULT nextval('public.ticket_adjuntos_id_seq'::regclass);


--
-- Name: ticket_categorias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_categorias ALTER COLUMN id SET DEFAULT nextval('public.ticket_categorias_id_seq'::regclass);


--
-- Name: ticket_comentarios id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_comentarios ALTER COLUMN id SET DEFAULT nextval('public.ticket_comentarios_id_seq'::regclass);


--
-- Name: ticket_historial id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_historial ALTER COLUMN id SET DEFAULT nextval('public.ticket_historial_id_seq'::regclass);


--
-- Name: ticket_slas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_slas ALTER COLUMN id SET DEFAULT nextval('public.ticket_slas_id_seq'::regclass);


--
-- Name: tickets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets ALTER COLUMN id SET DEFAULT nextval('public.tickets_id_seq'::regclass);


--
-- Name: tipo_activos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipo_activos ALTER COLUMN id SET DEFAULT nextval('public.tipo_activos_id_seq'::regclass);


--
-- Name: tipo_cambio id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipo_cambio ALTER COLUMN id SET DEFAULT nextval('public.tipo_cambio_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: vacaciones id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vacaciones ALTER COLUMN id SET DEFAULT nextval('public.vacaciones_id_seq'::regclass);


--
-- Name: zonas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zonas ALTER COLUMN id SET DEFAULT nextval('public.zonas_id_seq'::regclass);


--
-- Name: actas actas_codigo_documento_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actas
    ADD CONSTRAINT actas_codigo_documento_unique UNIQUE (codigo_documento);


--
-- Name: actas actas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actas
    ADD CONSTRAINT actas_pkey PRIMARY KEY (id);


--
-- Name: aplicaciones_internas aplicaciones_internas_nombre_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aplicaciones_internas
    ADD CONSTRAINT aplicaciones_internas_nombre_unique UNIQUE (nombre);


--
-- Name: aplicaciones_internas aplicaciones_internas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aplicaciones_internas
    ADD CONSTRAINT aplicaciones_internas_pkey PRIMARY KEY (id);


--
-- Name: areas areas_nombre_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_nombre_unique UNIQUE (nombre);


--
-- Name: areas areas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_pkey PRIMARY KEY (id);


--
-- Name: asignaciones asignaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asignaciones
    ADD CONSTRAINT asignaciones_pkey PRIMARY KEY (id);


--
-- Name: cache_locks cache_locks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cache_locks
    ADD CONSTRAINT cache_locks_pkey PRIMARY KEY (key);


--
-- Name: cache cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cache
    ADD CONSTRAINT cache_pkey PRIMARY KEY (key);


--
-- Name: cargos cargos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cargos
    ADD CONSTRAINT cargos_pkey PRIMARY KEY (id);


--
-- Name: checklist_seguridad checklist_seguridad_equipo_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checklist_seguridad
    ADD CONSTRAINT checklist_seguridad_equipo_id_unique UNIQUE (equipo_id);


--
-- Name: checklist_seguridad checklist_seguridad_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checklist_seguridad
    ADD CONSTRAINT checklist_seguridad_pkey PRIMARY KEY (id);


--
-- Name: compra_documentos compra_documentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_documentos
    ADD CONSTRAINT compra_documentos_pkey PRIMARY KEY (id);


--
-- Name: compra_items compra_items_compra_id_equipo_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_items
    ADD CONSTRAINT compra_items_compra_id_equipo_id_unique UNIQUE (compra_id, equipo_id);


--
-- Name: compra_items compra_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_items
    ADD CONSTRAINT compra_items_pkey PRIMARY KEY (id);


--
-- Name: compras compras_numero_documento_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT compras_numero_documento_unique UNIQUE (numero_documento);


--
-- Name: compras compras_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT compras_pkey PRIMARY KEY (id);


--
-- Name: empresa_sede empresa_sede_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa_sede
    ADD CONSTRAINT empresa_sede_pkey PRIMARY KEY (id);


--
-- Name: empresas empresas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresas
    ADD CONSTRAINT empresas_pkey PRIMARY KEY (id);


--
-- Name: empresas empresas_ruc_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresas
    ADD CONSTRAINT empresas_ruc_unique UNIQUE (ruc);


--
-- Name: equipo_estado_historial equipo_estado_historial_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_estado_historial
    ADD CONSTRAINT equipo_estado_historial_pkey PRIMARY KEY (id);


--
-- Name: equipo_software equipo_software_equipo_id_software_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_software
    ADD CONSTRAINT equipo_software_equipo_id_software_id_unique UNIQUE (equipo_id, software_id);


--
-- Name: equipo_software equipo_software_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_software
    ADD CONSTRAINT equipo_software_pkey PRIMARY KEY (id);


--
-- Name: equipos equipos_etiqueta_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos
    ADD CONSTRAINT equipos_etiqueta_unique UNIQUE (etiqueta);


--
-- Name: equipos equipos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos
    ADD CONSTRAINT equipos_pkey PRIMARY KEY (id);


--
-- Name: evidencias evidencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidencias
    ADD CONSTRAINT evidencias_pkey PRIMARY KEY (id);


--
-- Name: fabricante_tipo_activo fabricante_tipo_activo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fabricante_tipo_activo
    ADD CONSTRAINT fabricante_tipo_activo_pkey PRIMARY KEY (id);


--
-- Name: fabricantes fabricantes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fabricantes
    ADD CONSTRAINT fabricantes_pkey PRIMARY KEY (id);


--
-- Name: failed_jobs failed_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.failed_jobs
    ADD CONSTRAINT failed_jobs_pkey PRIMARY KEY (id);


--
-- Name: failed_jobs failed_jobs_uuid_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.failed_jobs
    ADD CONSTRAINT failed_jobs_uuid_unique UNIQUE (uuid);


--
-- Name: firmas firmas_acta_id_tipo_firma_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmas
    ADD CONSTRAINT firmas_acta_id_tipo_firma_unique UNIQUE (acta_id, tipo_firma);


--
-- Name: firmas firmas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmas
    ADD CONSTRAINT firmas_pkey PRIMARY KEY (id);


--
-- Name: firmas_usuarios firmas_usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmas_usuarios
    ADD CONSTRAINT firmas_usuarios_pkey PRIMARY KEY (id);


--
-- Name: jerarquias jerarquias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jerarquias
    ADD CONSTRAINT jerarquias_pkey PRIMARY KEY (id);


--
-- Name: job_batches job_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_batches
    ADD CONSTRAINT job_batches_pkey PRIMARY KEY (id);


--
-- Name: jobs jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jobs
    ADD CONSTRAINT jobs_pkey PRIMARY KEY (id);


--
-- Name: licencias licencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.licencias
    ADD CONSTRAINT licencias_pkey PRIMARY KEY (id);


--
-- Name: mantenimientos mantenimientos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mantenimientos
    ADD CONSTRAINT mantenimientos_pkey PRIMARY KEY (id);


--
-- Name: migrations migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations
    ADD CONSTRAINT migrations_pkey PRIMARY KEY (id);


--
-- Name: model_has_permissions model_has_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.model_has_permissions
    ADD CONSTRAINT model_has_permissions_pkey PRIMARY KEY (permission_id, model_id, model_type);


--
-- Name: model_has_roles model_has_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.model_has_roles
    ADD CONSTRAINT model_has_roles_pkey PRIMARY KEY (role_id, model_id, model_type);


--
-- Name: modelos modelos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modelos
    ADD CONSTRAINT modelos_pkey PRIMARY KEY (id);


--
-- Name: modulos_siga modulos_siga_nombre_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modulos_siga
    ADD CONSTRAINT modulos_siga_nombre_unique UNIQUE (nombre);


--
-- Name: modulos_siga modulos_siga_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modulos_siga
    ADD CONSTRAINT modulos_siga_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (email);


--
-- Name: perfil_tecnico_categoria perfil_tecnico_categoria_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfil_tecnico_categoria
    ADD CONSTRAINT perfil_tecnico_categoria_pkey PRIMARY KEY (perfil_tecnico_id, categoria_id);


--
-- Name: perfil_tecnico_zona perfil_tecnico_zona_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfil_tecnico_zona
    ADD CONSTRAINT perfil_tecnico_zona_pkey PRIMARY KEY (perfil_tecnico_id, zona_id);


--
-- Name: perfiles_tecnico perfiles_tecnico_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfiles_tecnico
    ADD CONSTRAINT perfiles_tecnico_pkey PRIMARY KEY (id);


--
-- Name: perfiles_tecnico perfiles_tecnico_user_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfiles_tecnico
    ADD CONSTRAINT perfiles_tecnico_user_id_unique UNIQUE (user_id);


--
-- Name: permissions permissions_name_guard_name_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_name_guard_name_unique UNIQUE (name, guard_name);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: personas personas_correo_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personas
    ADD CONSTRAINT personas_correo_unique UNIQUE (correo);


--
-- Name: personas personas_numero_documento_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personas
    ADD CONSTRAINT personas_numero_documento_unique UNIQUE (numero_documento);


--
-- Name: personas personas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personas
    ADD CONSTRAINT personas_pkey PRIMARY KEY (id);


--
-- Name: role_has_permissions role_has_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_has_permissions
    ADD CONSTRAINT role_has_permissions_pkey PRIMARY KEY (permission_id, role_id);


--
-- Name: roles roles_name_guard_name_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_name_guard_name_unique UNIQUE (name, guard_name);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: sedes sedes_nombre_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sedes
    ADD CONSTRAINT sedes_nombre_unique UNIQUE (nombre);


--
-- Name: sedes sedes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sedes
    ADD CONSTRAINT sedes_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: software software_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.software
    ADD CONSTRAINT software_pkey PRIMARY KEY (id);


--
-- Name: software software_tipo_nombre_version_arquitectura_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.software
    ADD CONSTRAINT software_tipo_nombre_version_arquitectura_unique UNIQUE NULLS NOT DISTINCT (tipo, nombre, version, arquitectura);


--
-- Name: solicitud_correos solicitud_correos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_correos
    ADD CONSTRAINT solicitud_correos_pkey PRIMARY KEY (id);


--
-- Name: solicitud_correos solicitud_correos_solicitud_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_correos
    ADD CONSTRAINT solicitud_correos_solicitud_id_unique UNIQUE (solicitud_id);


--
-- Name: solicitud_equipos solicitud_equipos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_equipos
    ADD CONSTRAINT solicitud_equipos_pkey PRIMARY KEY (id);


--
-- Name: solicitud_equipos solicitud_equipos_solicitud_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_equipos
    ADD CONSTRAINT solicitud_equipos_solicitud_id_unique UNIQUE (solicitud_id);


--
-- Name: solicitud_historial solicitud_historial_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_historial
    ADD CONSTRAINT solicitud_historial_pkey PRIMARY KEY (id);


--
-- Name: solicitud_ias solicitud_ias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_ias
    ADD CONSTRAINT solicitud_ias_pkey PRIMARY KEY (id);


--
-- Name: solicitud_ias solicitud_ias_solicitud_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_ias
    ADD CONSTRAINT solicitud_ias_solicitud_id_unique UNIQUE (solicitud_id);


--
-- Name: solicitud_sap_empresa solicitud_sap_empresa_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_sap_empresa
    ADD CONSTRAINT solicitud_sap_empresa_pkey PRIMARY KEY (solicitud_sap_id, empresa_id);


--
-- Name: solicitud_saps solicitud_saps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_saps
    ADD CONSTRAINT solicitud_saps_pkey PRIMARY KEY (id);


--
-- Name: solicitud_saps solicitud_saps_solicitud_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_saps
    ADD CONSTRAINT solicitud_saps_solicitud_id_unique UNIQUE (solicitud_id);


--
-- Name: solicitud_siga_accesos solicitud_siga_accesos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_siga_accesos
    ADD CONSTRAINT solicitud_siga_accesos_pkey PRIMARY KEY (id);


--
-- Name: solicitud_siga_accesos solicitud_siga_accesos_solicitud_siga_id_modulo_siga_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_siga_accesos
    ADD CONSTRAINT solicitud_siga_accesos_solicitud_siga_id_modulo_siga_id_unique UNIQUE (solicitud_siga_id, modulo_siga_id);


--
-- Name: solicitud_siga_empresa solicitud_siga_empresa_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_siga_empresa
    ADD CONSTRAINT solicitud_siga_empresa_pkey PRIMARY KEY (solicitud_siga_id, empresa_id);


--
-- Name: solicitud_sigas solicitud_sigas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_sigas
    ADD CONSTRAINT solicitud_sigas_pkey PRIMARY KEY (id);


--
-- Name: solicitud_sigas solicitud_sigas_solicitud_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_sigas
    ADD CONSTRAINT solicitud_sigas_solicitud_id_unique UNIQUE (solicitud_id);


--
-- Name: solicitudes solicitudes_helpdesk_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_helpdesk_id_unique UNIQUE (helpdesk_id);


--
-- Name: solicitudes solicitudes_numero_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_numero_unique UNIQUE (numero);


--
-- Name: solicitudes solicitudes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_pkey PRIMARY KEY (id);


--
-- Name: ticket_adjuntos ticket_adjuntos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_adjuntos
    ADD CONSTRAINT ticket_adjuntos_pkey PRIMARY KEY (id);


--
-- Name: ticket_categorias ticket_categorias_nombre_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_categorias
    ADD CONSTRAINT ticket_categorias_nombre_unique UNIQUE (nombre);


--
-- Name: ticket_categorias ticket_categorias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_categorias
    ADD CONSTRAINT ticket_categorias_pkey PRIMARY KEY (id);


--
-- Name: ticket_comentarios ticket_comentarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_comentarios
    ADD CONSTRAINT ticket_comentarios_pkey PRIMARY KEY (id);


--
-- Name: ticket_historial ticket_historial_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_historial
    ADD CONSTRAINT ticket_historial_pkey PRIMARY KEY (id);


--
-- Name: ticket_slas ticket_slas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_slas
    ADD CONSTRAINT ticket_slas_pkey PRIMARY KEY (id);


--
-- Name: ticket_slas ticket_slas_prioridad_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_slas
    ADD CONSTRAINT ticket_slas_prioridad_unique UNIQUE (prioridad);


--
-- Name: tickets tickets_grupo_numero_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_grupo_numero_unique UNIQUE (grupo, numero);


--
-- Name: tickets tickets_helpdesk_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_helpdesk_id_unique UNIQUE (helpdesk_id);


--
-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id);


--
-- Name: tipo_activos tipo_activos_abreviatura_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipo_activos
    ADD CONSTRAINT tipo_activos_abreviatura_unique UNIQUE (abreviatura);


--
-- Name: tipo_activos tipo_activos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipo_activos
    ADD CONSTRAINT tipo_activos_pkey PRIMARY KEY (id);


--
-- Name: tipo_cambio tipo_cambio_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipo_cambio
    ADD CONSTRAINT tipo_cambio_pkey PRIMARY KEY (id);


--
-- Name: users users_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_unique UNIQUE (email);


--
-- Name: users users_entra_object_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_entra_object_id_unique UNIQUE (entra_object_id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: vacaciones vacaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vacaciones
    ADD CONSTRAINT vacaciones_pkey PRIMARY KEY (id);


--
-- Name: zonas zonas_nombre_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zonas
    ADD CONSTRAINT zonas_nombre_unique UNIQUE (nombre);


--
-- Name: zonas zonas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zonas
    ADD CONSTRAINT zonas_pkey PRIMARY KEY (id);


--
-- Name: actas_acta_anterior_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX actas_acta_anterior_id_index ON public.actas USING btree (acta_anterior_id);


--
-- Name: actas_asignacion_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX actas_asignacion_id_index ON public.actas USING btree (asignacion_id);


--
-- Name: actas_asignacion_id_tipo_documento_version_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX actas_asignacion_id_tipo_documento_version_index ON public.actas USING btree (asignacion_id, tipo_documento, version);


--
-- Name: actas_codigo_documento_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX actas_codigo_documento_index ON public.actas USING btree (codigo_documento);


--
-- Name: actas_estado_aprobacion_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX actas_estado_aprobacion_index ON public.actas USING btree (estado_aprobacion);


--
-- Name: actas_tipo_documento_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX actas_tipo_documento_index ON public.actas USING btree (tipo_documento);


--
-- Name: asignaciones_entregado_por_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX asignaciones_entregado_por_index ON public.asignaciones USING btree (entregado_por);


--
-- Name: asignaciones_equipo_activo_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX asignaciones_equipo_activo_unique ON public.asignaciones USING btree (equipo_id) WHERE ((fecha_devolucion IS NULL) AND (deleted_at IS NULL));


--
-- Name: asignaciones_equipo_id_fecha_devolucion_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX asignaciones_equipo_id_fecha_devolucion_index ON public.asignaciones USING btree (equipo_id, fecha_devolucion);


--
-- Name: asignaciones_fecha_asignacion_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX asignaciones_fecha_asignacion_index ON public.asignaciones USING btree (fecha_asignacion);


--
-- Name: asignaciones_persona_id_fecha_devolucion_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX asignaciones_persona_id_fecha_devolucion_index ON public.asignaciones USING btree (persona_id, fecha_devolucion);


--
-- Name: asignaciones_recibido_por_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX asignaciones_recibido_por_index ON public.asignaciones USING btree (recibido_por);


--
-- Name: cache_expiration_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cache_expiration_index ON public.cache USING btree (expiration);


--
-- Name: cache_locks_expiration_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cache_locks_expiration_index ON public.cache_locks USING btree (expiration);


--
-- Name: compra_items_empresa_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX compra_items_empresa_id_index ON public.compra_items USING btree (empresa_id);


--
-- Name: compras_fecha_compra_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX compras_fecha_compra_index ON public.compras USING btree (fecha_compra);


--
-- Name: compras_numero_documento_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX compras_numero_documento_index ON public.compras USING btree (numero_documento);


--
-- Name: compras_proveedor_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX compras_proveedor_index ON public.compras USING btree (proveedor);


--
-- Name: equipo_estado_historial_equipo_id_fecha_cambio_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX equipo_estado_historial_equipo_id_fecha_cambio_index ON public.equipo_estado_historial USING btree (equipo_id, fecha_cambio);


--
-- Name: equipos_empresa_id_estado_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX equipos_empresa_id_estado_index ON public.equipos USING btree (empresa_id, estado);


--
-- Name: equipos_estado_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX equipos_estado_index ON public.equipos USING btree (estado);


--
-- Name: equipos_estado_tipo_activo_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX equipos_estado_tipo_activo_id_index ON public.equipos USING btree (estado, tipo_activo_id);


--
-- Name: equipos_modelo_id_fabricante_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX equipos_modelo_id_fabricante_id_index ON public.equipos USING btree (modelo_id, fabricante_id);


--
-- Name: equipos_numero_serie_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX equipos_numero_serie_index ON public.equipos USING btree (numero_serie);


--
-- Name: equipos_tipo_activo_id_fabricante_id_modelo_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX equipos_tipo_activo_id_fabricante_id_modelo_id_index ON public.equipos USING btree (tipo_activo_id, fabricante_id, modelo_id);


--
-- Name: evidencias_acta_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX evidencias_acta_id_index ON public.evidencias USING btree (acta_id);


--
-- Name: evidencias_asignacion_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX evidencias_asignacion_id_index ON public.evidencias USING btree (asignacion_id);


--
-- Name: evidencias_asignacion_id_tipo_evento_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX evidencias_asignacion_id_tipo_evento_index ON public.evidencias USING btree (asignacion_id, tipo_evento);


--
-- Name: evidencias_categoria_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX evidencias_categoria_index ON public.evidencias USING btree (categoria);


--
-- Name: evidencias_equipo_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX evidencias_equipo_id_index ON public.evidencias USING btree (equipo_id);


--
-- Name: evidencias_equipo_id_tipo_evento_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX evidencias_equipo_id_tipo_evento_index ON public.evidencias USING btree (equipo_id, tipo_evento);


--
-- Name: evidencias_hash_sha256_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX evidencias_hash_sha256_index ON public.evidencias USING btree (hash_sha256);


--
-- Name: evidencias_tipo_evento_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX evidencias_tipo_evento_index ON public.evidencias USING btree (tipo_evento);


--
-- Name: failed_jobs_connection_queue_failed_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX failed_jobs_connection_queue_failed_at_index ON public.failed_jobs USING btree (connection, queue, failed_at);


--
-- Name: firmas_usuarios_deleted_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX firmas_usuarios_deleted_at_index ON public.firmas_usuarios USING btree (deleted_at);


--
-- Name: firmas_usuarios_user_id_activo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX firmas_usuarios_user_id_activo_index ON public.firmas_usuarios USING btree (user_id, activo);


--
-- Name: jerarquias_gerente_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX jerarquias_gerente_id_index ON public.jerarquias USING btree (gerente_id);


--
-- Name: jerarquias_jefe_directo_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX jerarquias_jefe_directo_id_index ON public.jerarquias USING btree (jefe_directo_id);


--
-- Name: jerarquias_persona_id_activo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX jerarquias_persona_id_activo_index ON public.jerarquias USING btree (persona_id, activo);


--
-- Name: jerarquias_persona_id_tipo_flujo_activo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX jerarquias_persona_id_tipo_flujo_activo_index ON public.jerarquias USING btree (persona_id, tipo_flujo, activo);


--
-- Name: jobs_queue_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX jobs_queue_index ON public.jobs USING btree (queue);


--
-- Name: licencias_fecha_vencimiento_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX licencias_fecha_vencimiento_index ON public.licencias USING btree (fecha_vencimiento);


--
-- Name: mantenimientos_equipo_id_fecha_mantenimiento_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mantenimientos_equipo_id_fecha_mantenimiento_index ON public.mantenimientos USING btree (equipo_id, fecha_mantenimiento);


--
-- Name: mantenimientos_tipo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mantenimientos_tipo_index ON public.mantenimientos USING btree (tipo);


--
-- Name: model_has_permissions_model_id_model_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX model_has_permissions_model_id_model_type_index ON public.model_has_permissions USING btree (model_id, model_type);


--
-- Name: model_has_roles_model_id_model_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX model_has_roles_model_id_model_type_index ON public.model_has_roles USING btree (model_id, model_type);


--
-- Name: modelos_tipo_activo_id_fabricante_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX modelos_tipo_activo_id_fabricante_id_index ON public.modelos USING btree (tipo_activo_id, fabricante_id);


--
-- Name: notifications_notifiable_type_notifiable_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_notifiable_type_notifiable_id_index ON public.notifications USING btree (notifiable_type, notifiable_id);


--
-- Name: sessions_last_activity_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_last_activity_index ON public.sessions USING btree (last_activity);


--
-- Name: sessions_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_user_id_index ON public.sessions USING btree (user_id);


--
-- Name: software_tipo_estado_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX software_tipo_estado_index ON public.software USING btree (tipo, estado);


--
-- Name: solicitudes_estado_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX solicitudes_estado_index ON public.solicitudes USING btree (estado);


--
-- Name: solicitudes_gerente_id_estado_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX solicitudes_gerente_id_estado_index ON public.solicitudes USING btree (gerente_id, estado);


--
-- Name: solicitudes_jefe_id_estado_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX solicitudes_jefe_id_estado_index ON public.solicitudes USING btree (jefe_id, estado);


--
-- Name: tickets_asignado_id_estado_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_asignado_id_estado_index ON public.tickets USING btree (asignado_id, estado);


--
-- Name: tickets_creador_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_creador_id_index ON public.tickets USING btree (creador_id);


--
-- Name: tickets_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_created_at_index ON public.tickets USING btree (created_at);


--
-- Name: tickets_estado_prioridad_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_estado_prioridad_index ON public.tickets USING btree (estado, prioridad);


--
-- Name: tickets_vence_resolucion_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_vence_resolucion_at_index ON public.tickets USING btree (vence_resolucion_at);


--
-- Name: tipo_cambio_compra_venta_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tipo_cambio_compra_venta_index ON public.tipo_cambio USING btree (compra, venta);


--
-- Name: tipo_cambio_fecha_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tipo_cambio_fecha_index ON public.tipo_cambio USING btree (fecha);


--
-- Name: vacaciones_codigo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vacaciones_codigo_index ON public.vacaciones USING btree (codigo);


--
-- Name: vacaciones_estado_fecha_inicio_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vacaciones_estado_fecha_inicio_index ON public.vacaciones USING btree (estado, fecha_inicio);


--
-- Name: vacaciones_estado_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vacaciones_estado_index ON public.vacaciones USING btree (estado);


--
-- Name: vacaciones_user_id_fecha_inicio_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vacaciones_user_id_fecha_inicio_index ON public.vacaciones USING btree (user_id, fecha_inicio);


--
-- Name: actas actas_acta_anterior_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actas
    ADD CONSTRAINT actas_acta_anterior_id_foreign FOREIGN KEY (acta_anterior_id) REFERENCES public.actas(id) ON DELETE SET NULL;


--
-- Name: actas actas_aprobado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actas
    ADD CONSTRAINT actas_aprobado_por_foreign FOREIGN KEY (aprobado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: actas actas_asignacion_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actas
    ADD CONSTRAINT actas_asignacion_id_foreign FOREIGN KEY (asignacion_id) REFERENCES public.asignaciones(id) ON DELETE CASCADE;


--
-- Name: actas actas_rechazado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actas
    ADD CONSTRAINT actas_rechazado_por_foreign FOREIGN KEY (rechazado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: aplicaciones_internas aplicaciones_internas_responsable_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aplicaciones_internas
    ADD CONSTRAINT aplicaciones_internas_responsable_id_foreign FOREIGN KEY (responsable_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: areas areas_gerente_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_gerente_id_foreign FOREIGN KEY (gerente_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: areas areas_jefe_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_jefe_id_foreign FOREIGN KEY (jefe_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: areas areas_padre_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_padre_id_foreign FOREIGN KEY (padre_id) REFERENCES public.areas(id) ON DELETE SET NULL;


--
-- Name: asignaciones asignaciones_entregado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asignaciones
    ADD CONSTRAINT asignaciones_entregado_por_foreign FOREIGN KEY (entregado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: asignaciones asignaciones_equipo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asignaciones
    ADD CONSTRAINT asignaciones_equipo_id_foreign FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE SET NULL;


--
-- Name: asignaciones asignaciones_persona_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asignaciones
    ADD CONSTRAINT asignaciones_persona_id_foreign FOREIGN KEY (persona_id) REFERENCES public.personas(id) ON DELETE SET NULL;


--
-- Name: asignaciones asignaciones_recibido_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asignaciones
    ADD CONSTRAINT asignaciones_recibido_por_foreign FOREIGN KEY (recibido_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: asignaciones asignaciones_solicitud_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asignaciones
    ADD CONSTRAINT asignaciones_solicitud_id_foreign FOREIGN KEY (solicitud_id) REFERENCES public.solicitudes(id) ON DELETE SET NULL;


--
-- Name: checklist_seguridad checklist_seguridad_equipo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checklist_seguridad
    ADD CONSTRAINT checklist_seguridad_equipo_id_foreign FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE;


--
-- Name: compra_documentos compra_documentos_compra_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_documentos
    ADD CONSTRAINT compra_documentos_compra_id_foreign FOREIGN KEY (compra_id) REFERENCES public.compras(id) ON DELETE CASCADE;


--
-- Name: compra_items compra_items_compra_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_items
    ADD CONSTRAINT compra_items_compra_id_foreign FOREIGN KEY (compra_id) REFERENCES public.compras(id) ON DELETE CASCADE;


--
-- Name: compra_items compra_items_empresa_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_items
    ADD CONSTRAINT compra_items_empresa_id_foreign FOREIGN KEY (empresa_id) REFERENCES public.empresas(id);


--
-- Name: compra_items compra_items_equipo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compra_items
    ADD CONSTRAINT compra_items_equipo_id_foreign FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE;


--
-- Name: compras compras_tipo_cambio_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.compras
    ADD CONSTRAINT compras_tipo_cambio_id_foreign FOREIGN KEY (tipo_cambio_id) REFERENCES public.tipo_cambio(id);


--
-- Name: empresa_sede empresa_sede_empresa_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa_sede
    ADD CONSTRAINT empresa_sede_empresa_id_foreign FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE CASCADE;


--
-- Name: empresa_sede empresa_sede_sede_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa_sede
    ADD CONSTRAINT empresa_sede_sede_id_foreign FOREIGN KEY (sede_id) REFERENCES public.sedes(id) ON DELETE SET NULL;


--
-- Name: equipo_estado_historial equipo_estado_historial_equipo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_estado_historial
    ADD CONSTRAINT equipo_estado_historial_equipo_id_foreign FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE;


--
-- Name: equipo_estado_historial equipo_estado_historial_usuario_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_estado_historial
    ADD CONSTRAINT equipo_estado_historial_usuario_id_foreign FOREIGN KEY (usuario_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: equipo_software equipo_software_equipo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_software
    ADD CONSTRAINT equipo_software_equipo_id_foreign FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE;


--
-- Name: equipo_software equipo_software_licencia_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_software
    ADD CONSTRAINT equipo_software_licencia_id_foreign FOREIGN KEY (licencia_id) REFERENCES public.licencias(id) ON DELETE SET NULL;


--
-- Name: equipo_software equipo_software_software_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipo_software
    ADD CONSTRAINT equipo_software_software_id_foreign FOREIGN KEY (software_id) REFERENCES public.software(id) ON DELETE RESTRICT;


--
-- Name: equipos equipos_empresa_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos
    ADD CONSTRAINT equipos_empresa_id_foreign FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE SET NULL;


--
-- Name: equipos equipos_fabricante_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos
    ADD CONSTRAINT equipos_fabricante_id_foreign FOREIGN KEY (fabricante_id) REFERENCES public.fabricantes(id) ON DELETE SET NULL;


--
-- Name: equipos equipos_modelo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos
    ADD CONSTRAINT equipos_modelo_id_foreign FOREIGN KEY (modelo_id) REFERENCES public.modelos(id) ON DELETE SET NULL;


--
-- Name: equipos equipos_sede_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos
    ADD CONSTRAINT equipos_sede_id_foreign FOREIGN KEY (sede_id) REFERENCES public.sedes(id) ON DELETE SET NULL;


--
-- Name: equipos equipos_tipo_activo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipos
    ADD CONSTRAINT equipos_tipo_activo_id_foreign FOREIGN KEY (tipo_activo_id) REFERENCES public.tipo_activos(id) ON DELETE SET NULL;


--
-- Name: evidencias evidencias_acta_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidencias
    ADD CONSTRAINT evidencias_acta_id_foreign FOREIGN KEY (acta_id) REFERENCES public.actas(id) ON DELETE SET NULL;


--
-- Name: evidencias evidencias_asignacion_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidencias
    ADD CONSTRAINT evidencias_asignacion_id_foreign FOREIGN KEY (asignacion_id) REFERENCES public.asignaciones(id) ON DELETE SET NULL;


--
-- Name: evidencias evidencias_equipo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidencias
    ADD CONSTRAINT evidencias_equipo_id_foreign FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE;


--
-- Name: evidencias evidencias_solicitud_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidencias
    ADD CONSTRAINT evidencias_solicitud_id_foreign FOREIGN KEY (solicitud_id) REFERENCES public.solicitudes(id) ON DELETE SET NULL;


--
-- Name: fabricante_tipo_activo fabricante_tipo_activo_fabricante_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fabricante_tipo_activo
    ADD CONSTRAINT fabricante_tipo_activo_fabricante_id_foreign FOREIGN KEY (fabricante_id) REFERENCES public.fabricantes(id) ON DELETE CASCADE;


--
-- Name: fabricante_tipo_activo fabricante_tipo_activo_tipo_activo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fabricante_tipo_activo
    ADD CONSTRAINT fabricante_tipo_activo_tipo_activo_id_foreign FOREIGN KEY (tipo_activo_id) REFERENCES public.tipo_activos(id) ON DELETE CASCADE;


--
-- Name: firmas firmas_acta_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmas
    ADD CONSTRAINT firmas_acta_id_foreign FOREIGN KEY (acta_id) REFERENCES public.actas(id) ON DELETE RESTRICT;


--
-- Name: firmas firmas_firmante_persona_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmas
    ADD CONSTRAINT firmas_firmante_persona_id_foreign FOREIGN KEY (firmante_persona_id) REFERENCES public.personas(id) ON DELETE RESTRICT;


--
-- Name: firmas_usuarios firmas_usuarios_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.firmas_usuarios
    ADD CONSTRAINT firmas_usuarios_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: jerarquias jerarquias_empresa_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jerarquias
    ADD CONSTRAINT jerarquias_empresa_id_foreign FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE SET NULL;


--
-- Name: jerarquias jerarquias_gerente_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jerarquias
    ADD CONSTRAINT jerarquias_gerente_id_foreign FOREIGN KEY (gerente_id) REFERENCES public.personas(id) ON DELETE SET NULL;


--
-- Name: jerarquias jerarquias_jefe_directo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jerarquias
    ADD CONSTRAINT jerarquias_jefe_directo_id_foreign FOREIGN KEY (jefe_directo_id) REFERENCES public.personas(id) ON DELETE SET NULL;


--
-- Name: jerarquias jerarquias_persona_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jerarquias
    ADD CONSTRAINT jerarquias_persona_id_foreign FOREIGN KEY (persona_id) REFERENCES public.personas(id) ON DELETE CASCADE;


--
-- Name: jerarquias jerarquias_sede_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jerarquias
    ADD CONSTRAINT jerarquias_sede_id_foreign FOREIGN KEY (sede_id) REFERENCES public.sedes(id) ON DELETE SET NULL;


--
-- Name: licencias licencias_actualizado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.licencias
    ADD CONSTRAINT licencias_actualizado_por_foreign FOREIGN KEY (actualizado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: licencias licencias_creado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.licencias
    ADD CONSTRAINT licencias_creado_por_foreign FOREIGN KEY (creado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: licencias licencias_eliminado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.licencias
    ADD CONSTRAINT licencias_eliminado_por_foreign FOREIGN KEY (eliminado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: licencias licencias_software_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.licencias
    ADD CONSTRAINT licencias_software_id_foreign FOREIGN KEY (software_id) REFERENCES public.software(id) ON DELETE RESTRICT;


--
-- Name: mantenimientos mantenimientos_equipo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mantenimientos
    ADD CONSTRAINT mantenimientos_equipo_id_foreign FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE CASCADE;


--
-- Name: model_has_permissions model_has_permissions_permission_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.model_has_permissions
    ADD CONSTRAINT model_has_permissions_permission_id_foreign FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: model_has_roles model_has_roles_role_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.model_has_roles
    ADD CONSTRAINT model_has_roles_role_id_foreign FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: modelos modelos_fabricante_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modelos
    ADD CONSTRAINT modelos_fabricante_id_foreign FOREIGN KEY (fabricante_id) REFERENCES public.fabricantes(id) ON DELETE CASCADE;


--
-- Name: modelos modelos_tipo_activo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modelos
    ADD CONSTRAINT modelos_tipo_activo_id_foreign FOREIGN KEY (tipo_activo_id) REFERENCES public.tipo_activos(id) ON DELETE CASCADE;


--
-- Name: perfil_tecnico_categoria perfil_tecnico_categoria_categoria_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfil_tecnico_categoria
    ADD CONSTRAINT perfil_tecnico_categoria_categoria_id_foreign FOREIGN KEY (categoria_id) REFERENCES public.ticket_categorias(id) ON DELETE CASCADE;


--
-- Name: perfil_tecnico_categoria perfil_tecnico_categoria_perfil_tecnico_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfil_tecnico_categoria
    ADD CONSTRAINT perfil_tecnico_categoria_perfil_tecnico_id_foreign FOREIGN KEY (perfil_tecnico_id) REFERENCES public.perfiles_tecnico(id) ON DELETE CASCADE;


--
-- Name: perfil_tecnico_zona perfil_tecnico_zona_perfil_tecnico_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfil_tecnico_zona
    ADD CONSTRAINT perfil_tecnico_zona_perfil_tecnico_id_foreign FOREIGN KEY (perfil_tecnico_id) REFERENCES public.perfiles_tecnico(id) ON DELETE CASCADE;


--
-- Name: perfil_tecnico_zona perfil_tecnico_zona_zona_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfil_tecnico_zona
    ADD CONSTRAINT perfil_tecnico_zona_zona_id_foreign FOREIGN KEY (zona_id) REFERENCES public.zonas(id) ON DELETE CASCADE;


--
-- Name: perfiles_tecnico perfiles_tecnico_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfiles_tecnico
    ADD CONSTRAINT perfiles_tecnico_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: personas personas_cargo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personas
    ADD CONSTRAINT personas_cargo_id_foreign FOREIGN KEY (cargo_id) REFERENCES public.cargos(id) ON DELETE SET NULL;


--
-- Name: personas personas_empresa_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personas
    ADD CONSTRAINT personas_empresa_id_foreign FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE SET NULL;


--
-- Name: personas personas_sede_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personas
    ADD CONSTRAINT personas_sede_id_foreign FOREIGN KEY (sede_id) REFERENCES public.sedes(id) ON DELETE SET NULL;


--
-- Name: role_has_permissions role_has_permissions_permission_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_has_permissions
    ADD CONSTRAINT role_has_permissions_permission_id_foreign FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: role_has_permissions role_has_permissions_role_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_has_permissions
    ADD CONSTRAINT role_has_permissions_role_id_foreign FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: sedes sedes_zona_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sedes
    ADD CONSTRAINT sedes_zona_id_foreign FOREIGN KEY (zona_id) REFERENCES public.zonas(id) ON DELETE SET NULL;


--
-- Name: software software_actualizado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.software
    ADD CONSTRAINT software_actualizado_por_foreign FOREIGN KEY (actualizado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: software software_creado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.software
    ADD CONSTRAINT software_creado_por_foreign FOREIGN KEY (creado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: software software_eliminado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.software
    ADD CONSTRAINT software_eliminado_por_foreign FOREIGN KEY (eliminado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: solicitud_correos solicitud_correos_solicitud_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_correos
    ADD CONSTRAINT solicitud_correos_solicitud_id_foreign FOREIGN KEY (solicitud_id) REFERENCES public.solicitudes(id) ON DELETE CASCADE;


--
-- Name: solicitud_equipos solicitud_equipos_solicitud_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_equipos
    ADD CONSTRAINT solicitud_equipos_solicitud_id_foreign FOREIGN KEY (solicitud_id) REFERENCES public.solicitudes(id) ON DELETE CASCADE;


--
-- Name: solicitud_historial solicitud_historial_solicitud_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_historial
    ADD CONSTRAINT solicitud_historial_solicitud_id_foreign FOREIGN KEY (solicitud_id) REFERENCES public.solicitudes(id) ON DELETE CASCADE;


--
-- Name: solicitud_historial solicitud_historial_usuario_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_historial
    ADD CONSTRAINT solicitud_historial_usuario_id_foreign FOREIGN KEY (usuario_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: solicitud_ias solicitud_ias_solicitud_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_ias
    ADD CONSTRAINT solicitud_ias_solicitud_id_foreign FOREIGN KEY (solicitud_id) REFERENCES public.solicitudes(id) ON DELETE CASCADE;


--
-- Name: solicitud_sap_empresa solicitud_sap_empresa_empresa_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_sap_empresa
    ADD CONSTRAINT solicitud_sap_empresa_empresa_id_foreign FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE CASCADE;


--
-- Name: solicitud_sap_empresa solicitud_sap_empresa_solicitud_sap_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_sap_empresa
    ADD CONSTRAINT solicitud_sap_empresa_solicitud_sap_id_foreign FOREIGN KEY (solicitud_sap_id) REFERENCES public.solicitud_saps(id) ON DELETE CASCADE;


--
-- Name: solicitud_saps solicitud_saps_solicitud_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_saps
    ADD CONSTRAINT solicitud_saps_solicitud_id_foreign FOREIGN KEY (solicitud_id) REFERENCES public.solicitudes(id) ON DELETE CASCADE;


--
-- Name: solicitud_siga_accesos solicitud_siga_accesos_modulo_siga_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_siga_accesos
    ADD CONSTRAINT solicitud_siga_accesos_modulo_siga_id_foreign FOREIGN KEY (modulo_siga_id) REFERENCES public.modulos_siga(id) ON DELETE RESTRICT;


--
-- Name: solicitud_siga_accesos solicitud_siga_accesos_solicitud_siga_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_siga_accesos
    ADD CONSTRAINT solicitud_siga_accesos_solicitud_siga_id_foreign FOREIGN KEY (solicitud_siga_id) REFERENCES public.solicitud_sigas(id) ON DELETE CASCADE;


--
-- Name: solicitud_siga_empresa solicitud_siga_empresa_empresa_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_siga_empresa
    ADD CONSTRAINT solicitud_siga_empresa_empresa_id_foreign FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE CASCADE;


--
-- Name: solicitud_siga_empresa solicitud_siga_empresa_solicitud_siga_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_siga_empresa
    ADD CONSTRAINT solicitud_siga_empresa_solicitud_siga_id_foreign FOREIGN KEY (solicitud_siga_id) REFERENCES public.solicitud_sigas(id) ON DELETE CASCADE;


--
-- Name: solicitud_sigas solicitud_sigas_solicitud_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_sigas
    ADD CONSTRAINT solicitud_sigas_solicitud_id_foreign FOREIGN KEY (solicitud_id) REFERENCES public.solicitudes(id) ON DELETE CASCADE;


--
-- Name: solicitudes solicitudes_area_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_area_id_foreign FOREIGN KEY (area_id) REFERENCES public.areas(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_atendido_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_atendido_por_foreign FOREIGN KEY (atendido_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_empresa_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_empresa_id_foreign FOREIGN KEY (empresa_id) REFERENCES public.empresas(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_gerente_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_gerente_id_foreign FOREIGN KEY (gerente_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_jefe_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_jefe_id_foreign FOREIGN KEY (jefe_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_rechazada_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_rechazada_por_foreign FOREIGN KEY (rechazada_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_sede_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_sede_id_foreign FOREIGN KEY (sede_id) REFERENCES public.sedes(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_solicitante_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_solicitante_id_foreign FOREIGN KEY (solicitante_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: ticket_adjuntos ticket_adjuntos_comentario_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_adjuntos
    ADD CONSTRAINT ticket_adjuntos_comentario_id_foreign FOREIGN KEY (comentario_id) REFERENCES public.ticket_comentarios(id) ON DELETE CASCADE;


--
-- Name: ticket_adjuntos ticket_adjuntos_subido_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_adjuntos
    ADD CONSTRAINT ticket_adjuntos_subido_por_foreign FOREIGN KEY (subido_por) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: ticket_adjuntos ticket_adjuntos_ticket_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_adjuntos
    ADD CONSTRAINT ticket_adjuntos_ticket_id_foreign FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;


--
-- Name: ticket_comentarios ticket_comentarios_autor_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_comentarios
    ADD CONSTRAINT ticket_comentarios_autor_id_foreign FOREIGN KEY (autor_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: ticket_comentarios ticket_comentarios_ticket_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_comentarios
    ADD CONSTRAINT ticket_comentarios_ticket_id_foreign FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;


--
-- Name: ticket_historial ticket_historial_ticket_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_historial
    ADD CONSTRAINT ticket_historial_ticket_id_foreign FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;


--
-- Name: ticket_historial ticket_historial_usuario_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ticket_historial
    ADD CONSTRAINT ticket_historial_usuario_id_foreign FOREIGN KEY (usuario_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: tickets tickets_aplicacion_interna_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_aplicacion_interna_id_foreign FOREIGN KEY (aplicacion_interna_id) REFERENCES public.aplicaciones_internas(id) ON DELETE RESTRICT;


--
-- Name: tickets tickets_asignado_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_asignado_id_foreign FOREIGN KEY (asignado_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: tickets tickets_categoria_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_categoria_id_foreign FOREIGN KEY (categoria_id) REFERENCES public.ticket_categorias(id) ON DELETE RESTRICT;


--
-- Name: tickets tickets_creador_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_creador_id_foreign FOREIGN KEY (creador_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: tickets tickets_equipo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_equipo_id_foreign FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE SET NULL;


--
-- Name: tickets tickets_modulo_siga_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_modulo_siga_id_foreign FOREIGN KEY (modulo_siga_id) REFERENCES public.modulos_siga(id) ON DELETE RESTRICT;


--
-- Name: tickets tickets_sede_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_sede_id_foreign FOREIGN KEY (sede_id) REFERENCES public.sedes(id) ON DELETE SET NULL;


--
-- Name: users users_persona_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_persona_id_foreign FOREIGN KEY (persona_id) REFERENCES public.personas(id) ON DELETE SET NULL;


--
-- Name: vacaciones vacaciones_actualizado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vacaciones
    ADD CONSTRAINT vacaciones_actualizado_por_foreign FOREIGN KEY (actualizado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: vacaciones vacaciones_creado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vacaciones
    ADD CONSTRAINT vacaciones_creado_por_foreign FOREIGN KEY (creado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: vacaciones vacaciones_firmado_por_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vacaciones
    ADD CONSTRAINT vacaciones_firmado_por_foreign FOREIGN KEY (firmado_por) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: vacaciones vacaciones_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vacaciones
    ADD CONSTRAINT vacaciones_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--


