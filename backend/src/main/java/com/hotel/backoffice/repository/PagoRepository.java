package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Pago;
import com.hotel.backoffice.entity.Pago.EstadoPago;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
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
}
