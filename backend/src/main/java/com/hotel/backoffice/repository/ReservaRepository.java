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
    @EntityGraph(attributePaths = {"habitacion", "habitacion.tipoHabitacion", "huesped"})
    Optional<Reserva> findById(UUID id);

    @EntityGraph(attributePaths = {"habitacion", "habitacion.tipoHabitacion", "huesped"})
    List<Reserva> findAllByOrderByFechaEntradaDesc();

    @Override
    @EntityGraph(attributePaths = {"habitacion", "habitacion.tipoHabitacion", "huesped"})
    Page<Reserva> findAll(Pageable pageable);

    @EntityGraph(attributePaths = {"habitacion", "habitacion.tipoHabitacion", "huesped"})
    Optional<Reserva> findByIdAndEstado(UUID id, EstadoReserva estado);

    boolean existsByHabitacionId(Integer habitacionId);
    boolean existsByHabitacionIdAndEstado(Integer habitacionId, EstadoReserva estado);
    boolean existsByHabitacionIdAndEstadoAndFechaSalidaBefore(
            Integer habitacionId, EstadoReserva estado, LocalDate fecha);

    @Query("""
        SELECT COALESCE(MAX(r.numHuespedes), 0)
        FROM Reserva r
        WHERE r.habitacion.id = :habId
          AND r.estado = com.hotel.backoffice.entity.Reserva.EstadoReserva.CHECKIN
    """)
    int maxHuespedesEnCheckInPorHabitacion(@Param("habId") Integer habId);

    @Query("""
        SELECT COALESCE(MAX(r.numHuespedes), 0)
        FROM Reserva r
        WHERE r.habitacion.tipoHabitacion.id = :tipoId
          AND r.estado = com.hotel.backoffice.entity.Reserva.EstadoReserva.CHECKIN
    """)
    int maxHuespedesEnCheckInPorTipo(@Param("tipoId") Integer tipoId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM Reserva r JOIN FETCH r.habitacion h JOIN FETCH h.tipoHabitacion JOIN FETCH r.huesped WHERE r.id = :id")
    Optional<Reserva> findWithLockById(@Param("id") UUID id);

    // --- Antes de crear una reserva: evitar solapamiento de fechas ---
    @Query("""
        SELECT r FROM Reserva r
        JOIN FETCH r.habitacion h
        JOIN FETCH h.tipoHabitacion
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

    @Query("""
        SELECT r FROM Reserva r
        JOIN FETCH r.habitacion h
        JOIN FETCH h.tipoHabitacion
        JOIN FETCH r.huesped
        WHERE r.habitacion.id = :habId
          AND r.id <> :excluirId
          AND r.estado NOT IN ('CHECKOUT','CANCELADA')
          AND r.fechaEntrada < :salida
          AND r.fechaSalida  > :entrada
    """)
    List<Reserva> findConflictosExcluyendo(
            @Param("habId")      Integer habId,
            @Param("excluirId")  UUID excluirId,
            @Param("entrada")    LocalDate entrada,
            @Param("salida")     LocalDate salida
    );

    // --- Filtrar por estado (Ej: ver solo las 'CONFIRMADA') ---
    @EntityGraph(attributePaths = {"habitacion", "habitacion.tipoHabitacion", "huesped"})
    List<Reserva> findByEstadoOrderByFechaEntradaDesc(EstadoReserva estado);

    @EntityGraph(attributePaths = {"habitacion", "habitacion.tipoHabitacion", "huesped"})
    Page<Reserva> findByEstado(EstadoReserva estado, Pageable pageable);

    // Reservas relevantes para el tablero: las que están en hotel y las
    // confirmadas que aún no han terminado. Evita cargar todo el histórico.
    @Query("""
        SELECT r FROM Reserva r
        JOIN FETCH r.habitacion h
        JOIN FETCH h.tipoHabitacion
        JOIN FETCH r.huesped
        WHERE r.estado = 'CHECKIN'
           OR (r.estado = 'CONFIRMADA' AND r.fechaSalida >= :hoy)
        ORDER BY r.fechaEntrada ASC
    """)
    List<Reserva> findActivasParaDashboard(@Param("hoy") LocalDate hoy);

    // Búsqueda paginada con filtros opcionales (estado múltiple + filtroFecha + texto).
    // Solo se hace JOIN FETCH de relaciones to-one para no romper la paginación.
    @Query(
        value = """
            SELECT r FROM Reserva r
            JOIN FETCH r.habitacion h
            JOIN FETCH h.tipoHabitacion
            JOIN FETCH r.huesped hu
            WHERE (:sinEstados = true OR r.estado IN :estados)
              AND (:filtroFecha = ''
                   OR (:filtroFecha = 'ENTRADAS_HOY' AND r.estado = 'CONFIRMADA' AND r.fechaEntrada = :hoy)
                   OR (:filtroFecha = 'SALIDAS_HOY'  AND r.estado = 'CHECKIN'    AND r.fechaSalida  = :hoy))
              AND (:q = '' OR LOWER(hu.nombre) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.apellido) LIKE :q ESCAPE '\\'
                   OR LOWER(CONCAT(hu.nombre, ' ', hu.apellido)) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.nroDocumento) LIKE :q ESCAPE '\\'
                   OR LOWER(COALESCE(hu.telefono, '')) LIKE :q ESCAPE '\\'
                   OR LOWER(h.numero) LIKE :q ESCAPE '\\')
        """,
        countQuery = """
            SELECT COUNT(r) FROM Reserva r
            JOIN r.habitacion h
            JOIN r.huesped hu
            WHERE (:sinEstados = true OR r.estado IN :estados)
              AND (:filtroFecha = ''
                   OR (:filtroFecha = 'ENTRADAS_HOY' AND r.estado = 'CONFIRMADA' AND r.fechaEntrada = :hoy)
                   OR (:filtroFecha = 'SALIDAS_HOY'  AND r.estado = 'CHECKIN'    AND r.fechaSalida  = :hoy))
              AND (:q = '' OR LOWER(hu.nombre) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.apellido) LIKE :q ESCAPE '\\'
                   OR LOWER(CONCAT(hu.nombre, ' ', hu.apellido)) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.nroDocumento) LIKE :q ESCAPE '\\'
                   OR LOWER(COALESCE(hu.telefono, '')) LIKE :q ESCAPE '\\'
                   OR LOWER(h.numero) LIKE :q ESCAPE '\\')
        """
    )
    Page<Reserva> buscar(
            @Param("sinEstados")  boolean sinEstados,
            @Param("estados")     Collection<EstadoReserva> estados,
            @Param("filtroFecha") String filtroFecha,
            @Param("hoy")         LocalDate hoy,
            @Param("q")           String q,
            Pageable pageable);

    @Query("SELECT r.estado, COUNT(r) FROM Reserva r GROUP BY r.estado")
    List<Object[]> contarPorEstado();

    long countByEstado(EstadoReserva estado);

    long countByEstadoIn(Collection<EstadoReserva> estados);

    // --- Reportes: incluye late checkouts cuyo checkoutReal cae en el período (sin cargar huesped innecesariamente) ---
    @Query("""
        SELECT r FROM Reserva r
        JOIN FETCH r.habitacion h
        JOIN FETCH h.tipoHabitacion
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
