package com.hotel.backoffice.dto.response;

import com.hotel.backoffice.entity.Habitacion;
import java.math.BigDecimal;

public record HabitacionResponseDTO(
        Integer    id,
        String     numero,
        Integer    piso,
        Integer    tipoHabitacionId,
        String     tipo,
        Integer    capacidad,
        BigDecimal precioNoche,
        BigDecimal precioBaseTipo,
        BigDecimal precioPersonalizado,
        String     estado,
        String     descripcion,
        String     notaMantenimiento
) {
    public static HabitacionResponseDTO from(Habitacion h) {
        return new HabitacionResponseDTO(
                h.getId(),
                h.getNumero(),
                h.getPiso(),
                h.getTipoHabitacion() != null ? h.getTipoHabitacion().getId() : null,
                h.getTipoNombre(),
                h.getCapacidad(),
                h.getPrecioNoche(),
                h.getPrecioBaseTipo(),
                h.getPrecioPersonalizado(),
                h.getEstado().name(),
                h.getDescripcion(),
                h.getNotaMantenimiento()
        );
    }
}
