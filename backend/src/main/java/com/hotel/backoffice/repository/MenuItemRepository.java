package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.MenuItem;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface MenuItemRepository extends JpaRepository<MenuItem, Integer> {

    List<MenuItem> findAllByOrderByNombreAsc();
    List<MenuItem> findByDisponibleTrueOrderByNombreAsc();
    boolean existsByNombreIgnoreCase(String nombre);
    boolean existsByNombreIgnoreCaseAndIdNot(String nombre, Integer id);

    /**
     * Lock pesimista ordenado por id para descontar/reponer stock en entregas y
     * cancelaciones concurrentes sin riesgo de deadlocks.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT m FROM MenuItem m WHERE m.id IN :ids ORDER BY m.id ASC")
    List<MenuItem> findWithLockByIdIn(@Param("ids") Collection<Integer> ids);
}
