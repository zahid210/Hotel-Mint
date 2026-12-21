package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Pedido;
import com.hotel.backoffice.entity.Pedido.EstadoPedido;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PedidoRepository extends JpaRepository<Pedido, UUID> {

    @Override
    @EntityGraph(attributePaths = {"reserva", "reserva.habitacion", "reserva.huesped", "usuario", "items", "items.menuItem"})
    Optional<Pedido> findById(UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
        SELECT p FROM Pedido p
        JOIN FETCH p.reserva r
        JOIN FETCH r.habitacion
        JOIN FETCH r.huesped
        JOIN FETCH p.usuario
        WHERE p.id = :id
    """)
    Optional<Pedido> findWithLockById(@Param("id") UUID id);

    @EntityGraph(attributePaths = {"reserva", "reserva.habitacion", "reserva.huesped", "usuario", "items", "items.menuItem"})
    List<Pedido> findAllByOrderByCreatedAtDesc();

    @Override
    @EntityGraph(attributePaths = {"reserva", "reserva.habitacion", "reserva.huesped", "usuario"})
    Page<Pedido> findAll(Pageable pageable);

    @EntityGraph(attributePaths = {"reserva", "reserva.habitacion", "reserva.huesped", "usuario", "items", "items.menuItem"})
    List<Pedido> findByEstadoOrderByCreatedAtDesc(EstadoPedido estado);

    @EntityGraph(attributePaths = {"reserva", "reserva.habitacion", "reserva.huesped", "usuario"})
    Page<Pedido> findByEstado(EstadoPedido estado, Pageable pageable);

    // Búsqueda paginada: solo relaciones to-one en el fetch; items se resuelven con @BatchSize.
    @Query(
        value = """
            SELECT p FROM Pedido p
            JOIN FETCH p.reserva r
            JOIN FETCH r.habitacion h
            JOIN FETCH r.huesped hu
            JOIN FETCH p.usuario u
            WHERE (:sinEstados = true OR p.estado IN :estados)
              AND (:q = '' OR LOWER(h.numero) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.nombre) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.apellido) LIKE :q ESCAPE '\\'
                   OR LOWER(CONCAT(hu.nombre, ' ', hu.apellido)) LIKE :q ESCAPE '\\')
        """,
        countQuery = """
            SELECT COUNT(p) FROM Pedido p
            JOIN p.reserva r
            JOIN r.habitacion h
            JOIN r.huesped hu
            WHERE (:sinEstados = true OR p.estado IN :estados)
              AND (:q = '' OR LOWER(h.numero) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.nombre) LIKE :q ESCAPE '\\'
                   OR LOWER(hu.apellido) LIKE :q ESCAPE '\\'
                   OR LOWER(CONCAT(hu.nombre, ' ', hu.apellido)) LIKE :q ESCAPE '\\')
        """
    )
    Page<Pedido> buscar(
            @Param("sinEstados") boolean sinEstados,
            @Param("estados") Collection<EstadoPedido> estados,
            @Param("q") String q,
            Pageable pageable);

    @Query("SELECT p.estado, COUNT(p) FROM Pedido p GROUP BY p.estado")
    List<Object[]> contarPorEstado();

    long countByEstado(EstadoPedido estado);

    @EntityGraph(attributePaths = {"reserva", "reserva.habitacion", "reserva.huesped", "usuario", "items", "items.menuItem"})
    List<Pedido> findByReservaIdOrderByCreatedAtDesc(UUID reservaId);

    boolean existsByReservaIdAndEstado(UUID reservaId, EstadoPedido estado);

    @Query("""
        SELECT COALESCE(SUM(p.total), 0)
        FROM Pedido p
        WHERE p.estado = com.hotel.backoffice.entity.Pedido.EstadoPedido.ENTREGADO
          AND p.reserva.checkoutReal >= :inicio
          AND p.reserva.checkoutReal <  :fin
    """)
    BigDecimal sumarConsumoEntre(
            @Param("inicio") LocalDateTime inicio,
            @Param("fin")    LocalDateTime fin
    );
}
