package com.hotel.backoffice.security;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.entity.SesionUsuario;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.repository.SesionUsuarioRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Caché de corto TTL (30 s) para sesiones activas en {@link JwtAuthFilter}.
 * Evita una consulta JOIN a MariaDB en cada petición autenticada, con evicción
 * inmediata ante logout, revocación, cambio de rol/usuario o reset de contraseña.
 */
@Service
@RequiredArgsConstructor
public class SesionCacheService {

    public record SessionSnapshot(
            UUID          sessionId,
            UUID          usuarioId,
            String        username,
            String        nombre,
            Rol           rol,
            boolean       activo,
            LocalDateTime expiresAt,
            LocalDateTime revokedAt
    ) {
        public boolean estaActiva(LocalDateTime ahora) {
            return revokedAt == null && expiresAt != null && expiresAt.isAfter(ahora);
        }
    }

    private final SesionUsuarioRepository sesionRepo;

    @Transactional(readOnly = true)
    @Cacheable(value = CacheConfig.CACHE_SESIONES_ACTIVAS, key = "#sessionId", unless = "#result == null")
    public SessionSnapshot obtener(UUID sessionId) {
        return sesionRepo.findWithUsuarioById(sessionId)
                .map(SesionCacheService::toSnapshot)
                .orElse(null);
    }

    @CacheEvict(value = CacheConfig.CACHE_SESIONES_ACTIVAS, key = "#sessionId")
    public void invalidar(UUID sessionId) {
        // Evicción declarativa por ID de sesión.
    }

    @CacheEvict(value = CacheConfig.CACHE_SESIONES_ACTIVAS, allEntries = true)
    public void invalidarTodas() {
        // Evicción total cuando se revocan todas las sesiones de un usuario.
    }

    private static SessionSnapshot toSnapshot(SesionUsuario s) {
        Usuario u = s.getUsuario();
        return new SessionSnapshot(
                s.getId(),
                u.getId(),
                u.getUsername(),
                u.getNombre(),
                u.getRol(),
                Boolean.TRUE.equals(u.getActivo()),
                s.getExpiresAt(),
                s.getRevokedAt()
        );
    }
}
