# ════════════════════════════════════════════════════════════════
# Hotel Bahía — Frontend SPA (React + Nginx no-root con TLS)
# ════════════════════════════════════════════════════════════════

# ── Etapa 1: Build (Node 22) ───────────────────────────────────
FROM node:22.14.0-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . ./
ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# ── Etapa 2: Runtime Nginx (sin privilegios de root) ───────────
FROM nginx:1.27.4-alpine
RUN apk add --no-cache openssl \
    && mkdir -p /tmp/nginx-certs /var/cache/nginx /var/run/nginx /etc/nginx/templates \
    && chown -R nginx:nginx /tmp/nginx-certs /var/cache/nginx /var/run/nginx /etc/nginx/conf.d /etc/nginx/templates \
    && sed -i 's|/var/run/nginx.pid|/tmp/nginx.pid|g; s|^user  nginx;|# user nginx;|g' /etc/nginx/nginx.conf

WORKDIR /usr/share/nginx/html

# Limpiar archivos estáticos por defecto de nginx
RUN rm -rf ./*

COPY --chown=nginx:nginx --from=build /app/dist ./
COPY --chown=nginx:nginx nginx.conf /etc/nginx/templates/default.conf.template
COPY --chown=nginx:nginx docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

USER nginx

EXPOSE 8080 8443

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
