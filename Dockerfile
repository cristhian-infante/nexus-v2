# Nexus v2: Angular + Spring Boot en una sola imagen (la API y la aplicación comparten dominio).
#
#   docker build -t nexus-v2 .
#   docker run --env-file backend/.env -p 8080:8080 -v /ruta/archivos:/archivos -e ARCHIVOS_PATH=/archivos nexus-v2
#
# Las variables son las de backend/.env.example. ARCHIVOS_PATH debe apuntar a la misma carpeta de
# archivos que usa v1 (publico/ y privado/), montada como volumen.

# ── 1. Angular ────────────────────────────────────────────────────────────────
FROM node:24-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --ignore-scripts
COPY frontend/ ./
RUN npx ng build --configuration production --output-path=dist/nexus

# ── 2. Spring Boot, con el Angular compilado dentro del jar ──────────────────
FROM eclipse-temurin:25-jdk-alpine AS backend
WORKDIR /app
COPY backend/.mvn .mvn
COPY backend/mvnw backend/pom.xml ./
RUN chmod +x mvnw && ./mvnw -q -B dependency:go-offline
COPY backend/src src
COPY --from=frontend /app/dist/nexus/browser src/main/resources/static
RUN ./mvnw -q -B package -DskipTests

# ── 3. Imagen final: solo el JRE y el jar ─────────────────────────────────────
FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
RUN addgroup -S nexus && adduser -S nexus -G nexus
COPY --from=backend /app/target/nexus-*.jar nexus.jar
USER nexus
ENV TZ=America/Lima
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD wget -qO- http://localhost:8080/actuator/health || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "nexus.jar"]
