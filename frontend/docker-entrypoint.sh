#!/bin/sh
set -eu

MOUNTED_CERTS_DIR="/etc/nginx/certs"
RUNTIME_CERTS_DIR="/tmp/nginx-certs"
mkdir -p "$RUNTIME_CERTS_DIR"

if [ -f "$MOUNTED_CERTS_DIR/fullchain.pem" ] && [ -f "$MOUNTED_CERTS_DIR/privkey.pem" ]; then
    echo "• Usando certificados TLS montados desde $MOUNTED_CERTS_DIR."
    ln -sf "$MOUNTED_CERTS_DIR/fullchain.pem" "$RUNTIME_CERTS_DIR/fullchain.pem"
    ln -sf "$MOUNTED_CERTS_DIR/privkey.pem" "$RUNTIME_CERTS_DIR/privkey.pem"
else
    echo "• Certificados TLS no encontrados en $MOUNTED_CERTS_DIR."
    if [ -w "$MOUNTED_CERTS_DIR" ]; then
        TARGET_DIR="$MOUNTED_CERTS_DIR"
    else
        TARGET_DIR="$RUNTIME_CERTS_DIR"
        echo "• $MOUNTED_CERTS_DIR es de solo lectura; generando certificado autofirmado temporal en $RUNTIME_CERTS_DIR..."
    fi

    openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
        -keyout "$TARGET_DIR/privkey.pem" \
        -out "$TARGET_DIR/fullchain.pem" \
        -subj "/C=PE/ST=Lima/L=Lima/O=HotelBahia/CN=localhost"
    chmod 600 "$TARGET_DIR/privkey.pem"
    chmod 644 "$TARGET_DIR/fullchain.pem"

    if [ "$TARGET_DIR" != "$RUNTIME_CERTS_DIR" ]; then
        ln -sf "$TARGET_DIR/fullchain.pem" "$RUNTIME_CERTS_DIR/fullchain.pem"
        ln -sf "$TARGET_DIR/privkey.pem" "$RUNTIME_CERTS_DIR/privkey.pem"
    fi
    echo "✔ Certificados SSL/TLS generados exitosamente en $TARGET_DIR."
fi

# Preserva el puerto HTTPS personalizado en la redirección 301 cuando no es 443.
SSL_PORT="${FRONTEND_SSL_PORT:-443}"
if [ "$SSL_PORT" = "443" ]; then
    HTTPS_REDIRECT_HOST='$host'
else
    HTTPS_REDIRECT_HOST="\$host:${SSL_PORT}"
fi

sed "s|__HTTPS_REDIRECT_HOST__|${HTTPS_REDIRECT_HOST}|g" \
    /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf

exec "$@"
