package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Auditoria;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AuditoriaRepository extends JpaRepository<Auditoria, Long> {

    Page<Auditoria> findAllByOrderByCreatedAtDesc(Pageable pageable);

    @Query("""
        SELECT a FROM Auditoria a
        WHERE (:entidad = '' OR LOWER(a.entidad) = :entidad)
          AND (:accion = '' OR LOWER(a.accion) = :accion)
          AND (:q = '' OR LOWER(a.actor) LIKE :q ESCAPE '\\'
               OR LOWER(a.accion) LIKE :q ESCAPE '\\'
               OR LOWER(a.entidad) LIKE :q ESCAPE '\\'
               OR LOWER(COALESCE(a.detalles, '')) LIKE :q ESCAPE '\\'
               OR LOWER(COALESCE(a.ip, '')) LIKE :q ESCAPE '\\')
        ORDER BY a.createdAt DESC
    """)
    Page<Auditoria> buscar(
            @Param("entidad") String entidad,
            @Param("accion")  String accion,
            @Param("q")       String q,
            Pageable pageable);
}
