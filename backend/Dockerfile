# Nexus v2 · Backend (Spring Boot): solo la API, sin la aplicación Angular (esa va en la imagen del frontend).
#
#   docker build -t nexus_backend ./backend
#   docker run --env-file backend/.env -v /ruta/archivos:/archivos -p 8080:8080 nexus_backend
#
# Las variables son las de backend/.env.example. En producción va detrás de la imagen del frontend (nginx),
# que le pasa /api, /oauth2 y /auth: no hace falta publicar su puerto.

# ── 1. Compilar el jar ────────────────────────────────────────────────────────
FROM eclipse-temurin:25-jdk-alpine AS compilacion
WORKDIR /app
# Primero solo el pom: las dependencias quedan en caché mientras no cambie
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -q -B dependency:go-offline
COPY src src
# VERSION: la versión que ve el usuario (pie del menú, Novedades). El pipeline pasa el tag de git
# (--build-arg VERSION=v2.1.0; la "v" se quita); sin ella queda la del pom.xml.
ARG VERSION=""
RUN VERSION="${VERSION#v}" && ./mvnw -q -B package -DskipTests ${VERSION:+-Dnexus.version=$VERSION}

# ── 2. Imagen final: solo el JRE y el jar ─────────────────────────────────────
FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
# pg_dump y pg_restore para las copias de seguridad: de la misma versión que la base (postgres:18) o más nuevos
RUN apk add --no-cache postgresql18-client
RUN addgroup -S nexus && adduser -S nexus -G nexus \
    && mkdir -p /archivos && chown nexus:nexus /archivos
COPY --from=compilacion /app/target/nexus-*.jar nexus.jar

# Valores de producción; los demás (base de datos, Microsoft, RR.HH.…) vienen del .env
ENV TZ=America/Lima \
    PORT=8080 \
    ARCHIVOS_PATH=/archivos \
    COPIAS_PG_BIN=/usr/libexec/postgresql18 \
    COOKIE_SEGURA=true \
    CABECERAS_PROXY=native

# Fotos, firmas, adjuntos y formatos: debe ser un volumen (si no, se pierden al actualizar la imagen)
VOLUME /archivos

USER nexus
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
    CMD wget -qO- http://localhost:8080/actuator/health > /dev/null || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-Djava.security.egd=file:/dev/./urandom", "-jar", "nexus.jar"]
