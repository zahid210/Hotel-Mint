package com.hotel.backoffice.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Arrays;
import java.util.Optional;

/**
 * Gestiona las cookies de sesión. El token nunca se expone a JavaScript:
 * ambas cookies son HttpOnly. El access token se envía a /api y el refresh
 * token solo a los endpoints de autenticación.
 */
@Component
public class AuthCookieService {

    public static final String ACCESS_COOKIE  = "access_token";
    public static final String REFRESH_COOKIE = "refresh_token";

    private static final String ACCESS_PATH  = "/api";
    private static final String REFRESH_PATH = "/api/v1/auth";

    private final boolean secure;
    private final String  sameSite;
    private final long    accessMaxAgeSeconds;
    private final long    refreshMaxAgeSeconds;

    public AuthCookieService(
            @Value("${app.jwt.cookie-secure:true}") boolean secure,
            @Value("${app.jwt.cookie-same-site:Strict}") String sameSite,
            @Value("${app.jwt.expiration-ms}") long accessExpirationMs,
            @Value("${app.jwt.refresh-expiration-ms:604800000}") long refreshExpirationMs) {
        this.secure = secure || "None".equalsIgnoreCase(sameSite);
        this.sameSite = normalizarSameSite(sameSite);
        this.accessMaxAgeSeconds  = Math.max(1, accessExpirationMs / 1000);
        this.refreshMaxAgeSeconds = Math.max(1, refreshExpirationMs / 1000);
    }

    public void escribirCookies(HttpServletResponse response, String accessToken, String refreshToken) {
        response.addHeader(HttpHeaders.SET_COOKIE, construir(
                ACCESS_COOKIE, accessToken, ACCESS_PATH, accessMaxAgeSeconds).toString());
        response.addHeader(HttpHeaders.SET_COOKIE, construir(
                REFRESH_COOKIE, refreshToken, REFRESH_PATH, refreshMaxAgeSeconds).toString());
    }

    public void limpiarCookies(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, construir(
                ACCESS_COOKIE, "", ACCESS_PATH, 0).toString());
        response.addHeader(HttpHeaders.SET_COOKIE, construir(
                REFRESH_COOKIE, "", REFRESH_PATH, 0).toString());
    }

    public Optional<String> leerAccessToken(HttpServletRequest request) {
        return leerCookie(request, ACCESS_COOKIE);
    }

    public Optional<String> leerRefreshToken(HttpServletRequest request) {
        return leerCookie(request, REFRESH_COOKIE);
    }

    private Optional<String> leerCookie(HttpServletRequest request, String nombre) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return Optional.empty();
        return Arrays.stream(cookies)
                .filter(c -> nombre.equals(c.getName()))
                .map(Cookie::getValue)
                .filter(v -> v != null && !v.isBlank())
                .findFirst();
    }

    private ResponseCookie construir(String nombre, String valor, String path, long maxAgeSeconds) {
        return ResponseCookie.from(nombre, valor == null ? "" : valor)
                .httpOnly(true)
                .secure(secure)
                .sameSite(sameSite)
                .path(path)
                .maxAge(Duration.ofSeconds(maxAgeSeconds))
                .build();
    }

    private static String normalizarSameSite(String value) {
        if (value == null) return "Strict";
        return switch (value.trim().toLowerCase()) {
            case "lax"  -> "Lax";
            case "none" -> "None";
            default     -> "Strict";
        };
    }
}
