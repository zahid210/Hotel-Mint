package com.hotel.backoffice.dto.response;

import com.hotel.backoffice.entity.TipoHabitacion;
import java.math.BigDecimal;

public record TipoHabitacionResponseDTO(
        Integer    id,
        String     nombre,
        Integer    capacidad,
        BigDecimal precioBase,
        String     descripcion,
        long       totalHabitaciones
) {
    public static TipoHabitacionResponseDTO from(TipoHabitacion t, long totalHabitaciones) {
        return new TipoHabitacionResponseDTO(
                t.getId(),
                t.getNombre(),
                t.getCapacidad(),
                t.getPrecioBase(),
                t.getDescripcion(),
                totalHabitaciones
        );
    }
}
