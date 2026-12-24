# Nexus v2 · Frontend (React) servido por nginx, que además pasa /api, /oauth2 y /auth al backend: la aplicación y la
# API quedan en el mismo dominio y comparten la cookie de sesión (sin CORS). Es la misma imagen (nexus_frontend), con
# las mismas variables y el mismo puerto que la de Angular (../frontend): en el servidor se usa el compose de siempre.
#
#   docker build -t nexus_frontend ./frontend-nuevo
#   docker run -p 80:80 --network nexus nexus_frontend

# ── 1. Compilar ───────────────────────────────────────────────────────────────
FROM node:24-alpine AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# ── 2. Imagen final: nginx con los archivos compilados ────────────────────────
FROM nginx:stable-alpine
# BACKEND_URL: el backend visto desde este contenedor; NGINX_RESOLVER: el DNS para encontrarlo (127.0.0.11 = el de Docker)
ENV TZ=America/Lima \
    BACKEND_URL=http://nexus-backend:8080 \
    NGINX_RESOLVER=127.0.0.11
# La plantilla se convierte en la configuración al arrancar, con las variables del contenedor
COPY nginx/nexus.conf.template /etc/nginx/templates/default.conf.template
COPY --from=compilacion /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1/salud > /dev/null || exit 1
