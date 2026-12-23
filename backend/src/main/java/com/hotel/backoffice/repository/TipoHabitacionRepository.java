package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.TipoHabitacion;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface TipoHabitacionRepository extends JpaRepository<TipoHabitacion, Integer> {

    List<TipoHabitacion> findAllByOrderByPrecioBaseAscNombreAsc();

    Optional<TipoHabitacion> findByNombreIgnoreCase(String nombre);

    boolean existsByNombreIgnoreCase(String nombre);

    boolean existsByNombreIgnoreCaseAndIdNot(String nombre, Integer id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from TipoHabitacion t where t.id = :id")
    Optional<TipoHabitacion> findWithLockById(@Param("id") Integer id);
}
