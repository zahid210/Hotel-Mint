package com.hotel.backoffice.dto.response;

import com.hotel.backoffice.entity.Reserva;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.UUID;

public record ReservaResponseDTO(
        UUID          id,
        Integer       habitacionId,
        String        habitacionNumero,
        String        habitacionEstado,
        String        tipoHabitacion,
        BigDecimal    precioNoche,
        String        nombreHuesped,
        String        apellidoHuesped,
        String        nroDocumento,
        String        telefonoHuesped,
        LocalDate     fechaEntrada,
        LocalDate     fechaSalida,
        Short         numHuespedes,
        String        estado,
        String        notas,
        LocalDateTime createdAt,

        // ── Nivel 1: horas acordadas ──────────────────────────────
        LocalTime     horaEntradaAcordada,
        LocalTime     horaSalidaAcordada,

        // ── Nivel 1: timestamps reales ────────────────────────────
        LocalDateTime checkinReal,
        LocalDateTime checkoutReal,

        // ── Nivel 2: late check-out ───────────────────────────────
        Integer       horasExtra,
        BigDecimal    cargoHorasExtra,

        // ── Totales calculados ────────────────────────────────────
        Long          noches,
        BigDecimal    totalEstancia,
        BigDecimal    totalConsumo,
        BigDecimal    totalPagado,
        BigDecimal    saldoPendiente
) {
    public static ReservaResponseDTO from(Reserva r) {
        return from(r, BigDecimal.ZERO);
    }

    public static ReservaResponseDTO from(Reserva r, BigDecimal pagado) {
        long nochesFacturables = r.calcularNochesFacturables();
        BigDecimal totalEstancia = r.calcularTotalEstancia().setScale(2, RoundingMode.HALF_UP);
        BigDecimal totalPagado = (pagado != null ? pagado : BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
        BigDecimal saldo = r.getEstado() == EstadoReserva.CANCELADA
                ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                : totalEstancia.subtract(totalPagado).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);

        return new ReservaResponseDTO(
                r.getId(),
                r.getHabitacion().getId(),
                r.getHabitacion().getNumero(),
                r.getHabitacion().getEstado() != null ? r.getHabitacion().getEstado().name() : null,
                r.getHabitacion().getTipoNombre(),
                r.resolverPrecioNocheEfectivo(),
                r.getHuesped().getNombre(),
                r.getHuesped().getApellido(),
                r.getHuesped().getNroDocumento(),
                r.getHuesped().getTelefono(),
                r.getFechaEntrada(),
                r.getFechaSalida(),
                r.getNumHuespedes(),
                r.getEstado().name(),
                r.getNotas(),
                r.getCreatedAt(),
                r.getHoraEntradaAcordada(),
                r.getHoraSalidaAcordada(),
                r.getCheckinReal(),
                r.getCheckoutReal(),
                r.getHorasExtra(),
                r.getCargoHorasExtra() != null
                        ? r.getCargoHorasExtra()
                        : BigDecimal.ZERO,
                nochesFacturables,
                totalEstancia,
                r.getTotalConsumo() != null
                        ? r.getTotalConsumo()
                        : BigDecimal.ZERO,
                totalPagado,
                saldo
        );
    }
}
