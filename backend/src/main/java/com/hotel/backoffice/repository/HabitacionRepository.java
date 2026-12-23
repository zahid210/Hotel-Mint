package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Habitacion;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface HabitacionRepository extends JpaRepository<Habitacion, Integer> {

    @EntityGraph(attributePaths = {"tipoHabitacion"})
    List<Habitacion> findByEstadoOrderByNumeroAsc(EstadoHabitacion estado);

    @EntityGraph(attributePaths = {"tipoHabitacion"})
    List<Habitacion> findAllByOrderByNumeroAsc();

    @EntityGraph(attributePaths = {"tipoHabitacion"})
    Optional<Habitacion> findByNumeroIgnoreCase(String numero);

    List<Habitacion> findByNumeroInIgnoreCase(Collection<String> numeros);

    long countByTipoHabitacionId(Integer tipoHabitacionId);

    boolean existsByTipoHabitacionId(Integer tipoHabitacionId);

    // Lock pesimista: serializa la creación de reservas o ediciones sobre la misma habitación.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select h from Habitacion h join fetch h.tipoHabitacion where h.id = :id")
    Optional<Habitacion> findWithLockById(@Param("id") Integer id);

    // Total de habitaciones por nombre de tipo (para reportes de ocupación por tipo)
    @Query("select h.tipoHabitacion.nombre, count(h) from Habitacion h group by h.tipoHabitacion.nombre")
    List<Object[]> countPorTipo();

    // Total de habitaciones por tipoHabitacionId (para resumen en catálogo de tipos)
    @Query("select h.tipoHabitacion.id, count(h) from Habitacion h group by h.tipoHabitacion.id")
    List<Object[]> countPorTipoId();
}
