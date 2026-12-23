package com.hotel.backoffice.dto.response;

import com.hotel.backoffice.entity.MenuItem;
import java.math.BigDecimal;
import java.math.RoundingMode;

public record MenuItemResponseDTO(
        Integer     id,
        String      nombre,
        String      descripcion,
        BigDecimal  precio,
        Boolean     disponible,
        Integer     stock,
        long        unidadesVendidas,
        BigDecimal  ingresosGenerados
) {
    public static MenuItemResponseDTO from(MenuItem m) {
        return from(m, 0L, BigDecimal.ZERO);
    }

    public static MenuItemResponseDTO from(MenuItem m, long unidadesVendidas, BigDecimal ingresosGenerados) {
        return new MenuItemResponseDTO(
                m.getId(),
                m.getNombre(),
                m.getDescripcion(),
                m.getPrecio(),
                Boolean.TRUE.equals(m.getDisponible()),
                m.getStock(),
                Math.max(0L, unidadesVendidas),
                (ingresosGenerados != null ? ingresosGenerados : BigDecimal.ZERO)
                        .setScale(2, RoundingMode.HALF_UP)
        );
    }
}
