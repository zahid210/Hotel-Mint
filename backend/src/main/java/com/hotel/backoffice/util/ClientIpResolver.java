package com.hotel.backoffice.util;

import jakarta.servlet.http.HttpServletRequest;

import java.util.regex.Pattern;

/**
 * Resuelve la IP del cliente evitando spoofing de X-Forwarded-For y
 * garantizando compatibilidad con columnas VARCHAR(45) (IPv4/IPv6).
 */
public final class ClientIpResolver {

    private static final int MAX_IP_LENGTH = 45;
    private static final Pattern VALID_IP = Pattern.compile("^[0-9a-fA-F:.]{2,45}$");

    private ClientIpResolver() {}

    public static String getClientIp(HttpServletRequest request) {
        return getClientIp(request, true);
    }

    public static String getClientIp(HttpServletRequest request, boolean trustProxyHeaders) {
        if (request == null) return "unknown";

        if (trustProxyHeaders) {
            // Prioriza X-Real-IP (fijada por proxy inverso confiable)
            String xRealIp = sanitize(request.getHeader("X-Real-IP"));
            if (xRealIp != null) {
                return xRealIp;
            }

            // En X-Forwarded-For, toma el último salto confiable (añadido por el proxy),
            // nunca el primer valor que puede ser falsificado por el cliente.
            String xForwardedFor = request.getHeader("X-Forwarded-For");
            if (xForwardedFor != null && !xForwardedFor.isBlank()) {
                String[] partes = xForwardedFor.split(",");
                for (int i = partes.length - 1; i >= 0; i--) {
                    String candidate = sanitize(partes[i]);
                    if (candidate != null) {
                        return candidate;
                    }
                }
            }
        }

        String remoteAddr = sanitize(request.getRemoteAddr());
        return remoteAddr != null ? remoteAddr : "unknown";
    }

    private static String sanitize(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > MAX_IP_LENGTH) return null;
        // Quita corchetes de IPv6 si vinieran ([::1])
        if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            trimmed = trimmed.substring(1, trimmed.length() - 1);
        }
        return VALID_IP.matcher(trimmed).matches() ? trimmed : null;
    }
}
