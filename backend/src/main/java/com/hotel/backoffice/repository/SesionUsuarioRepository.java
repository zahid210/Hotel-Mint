package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.SesionUsuario;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SesionUsuarioRepository extends JpaRepository<SesionUsuario, UUID> {

    @EntityGraph(attributePaths = "usuario")
    @Query("select s from SesionUsuario s where s.id = :id")
    Optional<SesionUsuario> findWithUsuarioById(@Param("id") UUID id);

    /**
     * Bloqueo pesimista para la rotación del refresh token: dos peticiones
     * simultáneas con el mismo token no pueden rotar en paralelo (la segunda
     * encontraría el jti ya renovado y sería rechazada, evitando carreras).
     */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @EntityGraph(attributePaths = "usuario")
    @Query("select s from SesionUsuario s where s.id = :id")
    Optional<SesionUsuario> findWithLockById(@Param("id") UUID id);

    @Query("""
        SELECT s.usuario.id,
               MAX(COALESCE(s.lastUsedAt, s.createdAt)),
               SUM(CASE WHEN s.revokedAt IS NULL AND s.expiresAt > :ahora THEN 1 ELSE 0 END)
        FROM SesionUsuario s
        GROUP BY s.usuario.id
    """)
    List<Object[]> resumenPorUsuario(@Param("ahora") LocalDateTime ahora);

    @Query("""
        SELECT MAX(COALESCE(s.lastUsedAt, s.createdAt)),
               SUM(CASE WHEN s.revokedAt IS NULL AND s.expiresAt > :ahora THEN 1 ELSE 0 END)
        FROM SesionUsuario s
        WHERE s.usuario.id = :usuarioId
    """)
    List<Object[]> resumenDeUsuario(@Param("usuarioId") UUID usuarioId, @Param("ahora") LocalDateTime ahora);

    @Modifying
    @Query("update SesionUsuario s set s.revokedAt = :ahora where s.usuario.id = :usuarioId and s.revokedAt is null")
    int revocarTodasPorUsuario(@Param("usuarioId") UUID usuarioId, @Param("ahora") LocalDateTime ahora);

    @Modifying
    @Query("delete from SesionUsuario s where s.expiresAt < :ahora or (s.revokedAt is not null and s.revokedAt < :limite)")
    int limpiarExpiradas(@Param("ahora") LocalDateTime ahora, @Param("limite") LocalDateTime limite);
}
