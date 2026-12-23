package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Auditoria;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.Collection;

public interface AuditoriaRepository extends JpaRepository<Auditoria, Long> {

    Page<Auditoria> findAllByOrderByCreatedAtDesc(Pageable pageable);

    @Query("""
        SELECT a FROM Auditoria a
        WHERE (:entidad = '' OR LOWER(a.entidad) = :entidad)
          AND (:accion = '' OR LOWER(a.accion) = :accion)
          AND (:filtrarAcciones = false OR LOWER(a.accion) IN :acciones)
          AND (:desde IS NULL OR a.createdAt >= :desde)
          AND (:hastaExclusivo IS NULL OR a.createdAt < :hastaExclusivo)
          AND (:q = '' OR LOWER(a.actor) LIKE :q ESCAPE '\\'
               OR LOWER(a.accion) LIKE :q ESCAPE '\\'
               OR LOWER(a.entidad) LIKE :q ESCAPE '\\'
               OR LOWER(COALESCE(a.detalles, '')) LIKE :q ESCAPE '\\'
               OR LOWER(COALESCE(a.ip, '')) LIKE :q ESCAPE '\\')
        ORDER BY a.createdAt DESC
    """)
    Page<Auditoria> buscar(
            @Param("entidad")         String entidad,
            @Param("accion")          String accion,
            @Param("filtrarAcciones") boolean filtrarAcciones,
            @Param("acciones")        Collection<String> acciones,
            @Param("q")               String q,
            @Param("desde")           LocalDateTime desde,
            @Param("hastaExclusivo")  LocalDateTime hastaExclusivo,
            Pageable pageable);
}
