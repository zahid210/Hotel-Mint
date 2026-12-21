package com.hotel.backoffice.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Sesión de autenticación con refresh token rotatorio.
 *
 * <p>El access token es de corta duración y no se persiste. El refresh token
 * se guarda en una cookie HttpOnly y su identificador ({@code jti}) se valida
 * contra esta entidad en cada rotación. Al cerrar sesión se marca
 * {@code revokedAt}, por lo que los access tokens asociados dejan de ser
 * aceptados inmediatamente por {@code JwtAuthFilter}.</p>
 */
@Entity
@Table(name = "sesiones_usuario", indexes = {
        @Index(name = "idx_sesiones_usuario", columnList = "usuario_id"),
        @Index(name = "uk_sesiones_refresh_jti", columnList = "refresh_jti", unique = true),
        @Index(name = "idx_sesiones_expira", columnList = "expires_at")
})
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class SesionUsuario {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private Long version;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usuario_id", nullable = false)
    private Usuario usuario;

    @Column(name = "refresh_jti", nullable = false)
    private UUID refreshJti;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;

    @Column(name = "revoked_at")
    private LocalDateTime revokedAt;

    @Column(name = "last_used_at")
    private LocalDateTime lastUsedAt;

    @Column(length = 45)
    private String ip;

    @Column(name = "user_agent", length = 255)
    private String userAgent;

    public boolean estaActiva(LocalDateTime ahora) {
        return revokedAt == null && expiresAt != null && expiresAt.isAfter(ahora);
    }
}
