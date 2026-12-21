package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Reserva;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ReservaRepository extends JpaRepository<Reserva, UUID> {

    @Override
    @EntityGraph(attributePaths = {"habitacion", "huesped"})
    Optional<Reserva> findById(UUID id);

    @EntityGraph(attributePaths = {"habitacion", "huesped"})
    List<Reserva> findAllByOrderByFechaEntradaDesc();

    @Override
    @EntityGraph(attributePaths = {"habitacion", "huesped"})
    Page<Reserva> findAll(Pageable pageable);

    @EntityGraph(attributePaths = {"habitacion", "huesped"})
    Optional<Reserva> findByIdAndEstado(UUID id, EstadoReserva estado);

    boolean existsByHabitacionId(Integer habitacionId);
    boolean existsByHabitacionIdAndEstado(Integer habitacionId, EstadoReserva estado);
    boolean existsByHabitacionIdAndEstadoAndFechaSalidaBefore(
            Integer habitacionId, EstadoReserva estado, LocalDate fecha);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM Reserva r JOIN FETCH r.habitacion JOIN FETCH r.huesped WHERE r.id = :id")
    Optional<Reserva> findWithLockById(@Param("id") UUID id);

    // --- Antes de crear una reserva: evitar solapamiento de fechas ---
    @Query("""
        SELECT r FROM Reserva r
        JOIN FETCH r.habitacion
        JOIN FETCH r.huesped
        WHERE r.habitacion.id = :habId
          AND r.estado NOT IN ('CHECKOUT','CANCELADA')
          AND r.fechaEntrada < :salida
          AND r.fechaSalida  > :entrada
    """)
    List<Reserva> findConflictos(
            @Param("habId")    Integer habId,
            @Param("entrada")  LocalDate entrada,
            @Param("salida")   LocalDate salida
    );

    // --- Filtrar por estado (Ej: ver solo las 'CONFIRMADA') ---
    @EntityGraph(attributePaths = {"habitacion", "huesped"})
    List<Reserva> findByEstadoOrderByFechaEntradaDesc(EstadoReserva estado);

    @EntityGraph(attributePaths = {"habitacion", "huesped"})
    Page<Reserva> findByEstado(EstadoReserva estado, Pageable pageable);

    // Reservas relevantes para el tablero: las que están en hotel y las
    // confirmadas que aún no han terminado. Evita cargar todo el histórico.
    @Query("""
        SELECT r FROM Reserva r
        JOIN FETCH r.habitacion
        JOIN FETCH r.huesped
        WHERE r.estado = 'CHECKIN'
           OR (r.estado = 'CONFIRMADA' AND r.fechaSalida >= :hoy)
        ORDER BY r.fechaEntrada ASC
    """)
    List<Reserva> findActivasParaDashboard(@Param("hoy") LocalDate hoy);

    // Búsqueda paginada con filtros opcionales (estado múltiple + texto).
    // Solo se hace JOIN FETCH de relaciones to-one para no romper la paginación.
    @Query(
        value = """
            SELECT r FROM Reserva r
            JOIN FETCH r.habitacion h
            JOIN FETCH r.huesped hu
            WHERE (:sinEstados = true OR r.estado IN :estados)
              AND (:q = '' OR LOWER(hu.nombre) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.apellido) LIKE :q ESCAPE '\\'
                   OR LOWER(CONCAT(hu.nombre, ' ', hu.apellido)) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.nroDocumento) LIKE :q ESCAPE '\\'
                   OR LOWER(h.numero) LIKE :q ESCAPE '\\')
        """,
        countQuery = """
            SELECT COUNT(r) FROM Reserva r
            JOIN r.habitacion h
            JOIN r.huesped hu
            WHERE (:sinEstados = true OR r.estado IN :estados)
              AND (:q = '' OR LOWER(hu.nombre) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.apellido) LIKE :q ESCAPE '\\'
                   OR LOWER(CONCAT(hu.nombre, ' ', hu.apellido)) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.nroDocumento) LIKE :q ESCAPE '\\'
                   OR LOWER(h.numero) LIKE :q ESCAPE '\\')
        """
    )
    Page<Reserva> buscar(
            @Param("sinEstados") boolean sinEstados,
            @Param("estados") Collection<EstadoReserva> estados,
            @Param("q") String q,
            Pageable pageable);

    @Query("SELECT r.estado, COUNT(r) FROM Reserva r GROUP BY r.estado")
    List<Object[]> contarPorEstado();

    long countByEstado(EstadoReserva estado);

    long countByEstadoIn(Collection<EstadoReserva> estados);

    // --- Reportes: incluye late checkouts cuyo checkoutReal cae en el período (sin cargar huesped innecesariamente) ---
    @Query("""
        SELECT r FROM Reserva r
        JOIN FETCH r.habitacion
        WHERE r.estado <> 'CANCELADA'
          AND r.fechaEntrada <= :fin
          AND (r.fechaSalida >= :inicio OR (r.checkoutReal IS NOT NULL AND r.checkoutReal >= :inicioDt))
        ORDER BY r.fechaEntrada DESC
    """)
    List<Reserva> findEnPeriodo(
            @Param("inicio")   LocalDate inicio,
            @Param("fin")      LocalDate fin,
            @Param("inicioDt") LocalDateTime inicioDt
    );

    // N.º de reservas "activas" (en hotel o confirmadas) que se solapan con el período
    @Query("""
        SELECT COUNT(r) FROM Reserva r
        WHERE r.estado IN ('CHECKIN', 'CONFIRMADA')
          AND r.fechaEntrada <= :fin
          AND r.fechaSalida  > :inicio
    """)
    long countActivasEnPeriodo(
            @Param("inicio") LocalDate inicio,
            @Param("fin")    LocalDate fin
    );

    // N.º de reservas canceladas dentro del período
    @Query("""
        SELECT COUNT(r) FROM Reserva r
        WHERE r.estado = 'CANCELADA'
          AND r.fechaEntrada <= :fin
          AND r.fechaSalida  > :inicio
    """)
    long countCanceladasEnPeriodo(
            @Param("inicio") LocalDate inicio,
            @Param("fin")    LocalDate fin
    );
}
