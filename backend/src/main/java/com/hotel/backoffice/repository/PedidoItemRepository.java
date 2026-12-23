package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Pedido.EstadoPedido;
import com.hotel.backoffice.entity.PedidoItem;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface PedidoItemRepository extends JpaRepository<PedidoItem, Long> {

    boolean existsByMenuItemId(Integer menuItemId);

    @Query("""
        SELECT pi.menuItem.id,
               COALESCE(SUM(pi.cantidad), 0),
               COALESCE(SUM(pi.subtotal), 0)
        FROM PedidoItem pi
        WHERE pi.pedido.estado = :estado
        GROUP BY pi.menuItem.id
    """)
    List<Object[]> resumenVentasPorProducto(@Param("estado") EstadoPedido estado);
}
