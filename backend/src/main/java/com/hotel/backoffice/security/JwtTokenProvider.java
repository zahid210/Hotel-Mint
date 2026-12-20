package com.hotel.backoffice.security;

import io.jsonwebtoken.*;
import io.jsonwebtoken.security.Keys;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

@Slf4j
@Component
public class JwtTokenProvider {

    public static final String TIPO_ACCESS  = "access";
    public static final String TIPO_REFRESH = "refresh";

    private final SecretKey secretKey;
    private final long      accessExpirationMs;
    private final long      refreshExpirationMs;
    private final Clock     clock;

    @Autowired
    public JwtTokenProvider(
            @Value("${app.jwt.secret}")                  String secret,
            @Value("${app.jwt.expiration-ms}")            long accessExpirationMs,
            @Value("${app.jwt.refresh-expiration-ms:604800000}") long refreshExpirationMs,
            Clock clock) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException(
                    "app.jwt.secret no configurado: define la variable JWT_SECRET "
                            + "(resp. en application-local.yml para el perfil local)."
            );
        }
        if (accessExpirationMs <= 0 || refreshExpirationMs <= 0) {
            throw new IllegalStateException("Las expiraciones JWT deben ser positivas.");
        }
        if (refreshExpirationMs <= accessExpirationMs) {
            throw new IllegalStateException(
                    "app.jwt.refresh-expiration-ms debe ser mayor que app.jwt.expiration-ms."
            );
        }
        // Keys.hmacShaKeyFor exige >= 32 bytes; lanza WeakKeyException si es corto.
        this.secretKey            = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.accessExpirationMs   = accessExpirationMs;
        this.refreshExpirationMs  = refreshExpirationMs;
        this.clock                = clock != null ? clock : Clock.systemUTC();
    }

    public record AccessTokenData(String username, String rol, String nombre, UUID sessionId) {}
    public record RefreshTokenData(String username, UUID sessionId, UUID jti) {}

    // ── Access token (corta duración, cookie HttpOnly) ────────
    public String generarAccessToken(String username, String rol, String nombre, UUID sessionId) {
        Instant ahora  = Instant.now(clock);
        Instant expira = ahora.plusMillis(accessExpirationMs);

        return Jwts.builder()
                .subject(username)
                .id(UUID.randomUUID().toString())
                .claim("tipo", TIPO_ACCESS)
                .claim("rol", rol)
                .claim("nombre", nombre)
                .claim("sid", sessionId.toString())
                .issuedAt(Date.from(ahora))
                .expiration(Date.from(expira))
                .signWith(secretKey)
                .compact();
    }

    // ── Refresh token (larga duración, rotatorio) ─────────────
    public String generarRefreshToken(String username, UUID sessionId, UUID jti) {
        Instant ahora  = Instant.now(clock);
        Instant expira = ahora.plusMillis(refreshExpirationMs);

        return Jwts.builder()
                .subject(username)
                .id(jti.toString())
                .claim("tipo", TIPO_REFRESH)
                .claim("sid", sessionId.toString())
                .issuedAt(Date.from(ahora))
                .expiration(Date.from(expira))
                .signWith(secretKey)
                .compact();
    }

    public AccessTokenData validarAccessToken(String token) {
        Claims claims = parsearClaims(token);
        if (claims == null || !TIPO_ACCESS.equals(claims.get("tipo", String.class))) {
            return null;
        }
        try {
            return new AccessTokenData(
                    claims.getSubject(),
                    claims.get("rol", String.class),
                    claims.get("nombre", String.class),
                    UUID.fromString(claims.get("sid", String.class))
            );
        } catch (IllegalArgumentException | NullPointerException e) {
            return null;
        }
    }

    public RefreshTokenData validarRefreshToken(String token) {
        Claims claims = parsearClaims(token);
        if (claims == null || !TIPO_REFRESH.equals(claims.get("tipo", String.class))) {
            return null;
        }
        try {
            return new RefreshTokenData(
                    claims.getSubject(),
                    UUID.fromString(claims.get("sid", String.class)),
                    UUID.fromString(claims.getId())
            );
        } catch (IllegalArgumentException | NullPointerException e) {
            return null;
        }
    }

    public long getAccessExpirationMs() {
        return accessExpirationMs;
    }

    public long getRefreshExpirationMs() {
        return refreshExpirationMs;
    }

    private Claims parsearClaims(String token) {
        if (token == null || token.isBlank()) return null;
        try {
            return Jwts.parser()
                    .clock(() -> Date.from(Instant.now(clock)))
                    .verifyWith(secretKey)
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();
        } catch (ExpiredJwtException e) {
            log.debug("Token expirado");
        } catch (MalformedJwtException e) {
            log.warn("Token mal formado");
        } catch (JwtException | IllegalArgumentException e) {
            log.warn("Token inválido: {}", e.getClass().getSimpleName());
        }
        return null;
    }
}
