package com.hotel.backoffice.dto.response;

import com.hotel.backoffice.entity.Habitacion;
import java.time.LocalDate;
import java.time.LocalTime;

/**
 * Vista operativa de habitación para el módulo de limpieza y supervisión.
 * No expone datos personales (PII) ni importes financieros de los huéspedes.
 */
public record HabitacionOperacionDTO(
        Integer id,
        String numero,
        Integer piso,
        String tipo,
        Integer capacidad,
        String estado,
        String descripcion,
        LocalDate proximaEntrada,
        LocalTime horaProximaEntrada,
        boolean entradaHoy,
        boolean salidaHoy,
        boolean excedida,
        LocalTime horaSalidaPrevista,
        String prioridad
) {
    public static HabitacionOperacionDTO of(
            Habitacion h,
            LocalDate proximaEntrada,
            LocalTime horaProximaEntrada,
            boolean entradaHoy,
            boolean salidaHoy,
            boolean excedida,
            LocalTime horaSalidaPrevista,
            String prioridad
    ) {
        return new HabitacionOperacionDTO(
                h.getId(),
                h.getNumero(),
                h.getPiso(),
                h.getTipo().name(),
                h.getCapacidad(),
                h.getEstado().name(),
                h.getDescripcion(),
                proximaEntrada,
                horaProximaEntrada,
                entradaHoy,
                salidaHoy,
                excedida,
                horaSalidaPrevista,
                prioridad
        );
    }
}
