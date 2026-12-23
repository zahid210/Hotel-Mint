package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Pago;
import com.hotel.backoffice.entity.Pago.EstadoPago;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PagoRepository extends JpaRepository<Pago, UUID> {

    @Override
    @EntityGraph(attributePaths = {"usuario", "reserva"})
    Optional<Pago> findById(UUID id);

    @EntityGraph(attributePaths = {"usuario", "reserva"})
    List<Pago> findByReservaIdOrderByFechaPagoDesc(UUID reservaId);

    @Query("""
        SELECT COALESCE(SUM(p.monto), 0)
        FROM Pago p
        WHERE p.reserva.id = :reservaId
          AND p.estadoPago = :estado
    """)
    BigDecimal sumarPorReservaYEstado(
            @Param("reservaId") UUID reservaId,
            @Param("estado")    EstadoPago estado
    );

    @Query("""
        SELECT p.reserva.id, COALESCE(SUM(p.monto), 0)
        FROM Pago p
        WHERE p.estadoPago = com.hotel.backoffice.entity.Pago.EstadoPago.PAGADO
          AND p.reserva.id IN :reservaIds
        GROUP BY p.reserva.id
    """)
    List<Object[]> sumarPagadoPorReservas(@Param("reservaIds") Collection<UUID> reservaIds);

    @Query("""
        SELECT COALESCE(u.nombre, 'Sistema'), COALESCE(u.username, 'sistema'), COUNT(p), COALESCE(SUM(p.monto), 0)
        FROM Pago p
        LEFT JOIN p.usuario u
        WHERE p.estadoPago = com.hotel.backoffice.entity.Pago.EstadoPago.PAGADO
          AND p.fechaPago >= :inicio
          AND p.fechaPago <  :fin
        GROUP BY u.nombre, u.username
        ORDER BY SUM(p.monto) DESC
    """)
    List<Object[]> resumenPorCajeroEntre(
            @Param("inicio") LocalDateTime inicio,
            @Param("fin")    LocalDateTime fin
    );
}
