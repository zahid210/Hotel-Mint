package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.IdempotenciaClave;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;

public interface IdempotenciaClaveRepository extends JpaRepository<IdempotenciaClave, String> {

    @Modifying
    @Query("delete from IdempotenciaClave c where c.createdAt < :limite")
    int limpiarAntiguas(@Param("limite") LocalDateTime limite);
}
