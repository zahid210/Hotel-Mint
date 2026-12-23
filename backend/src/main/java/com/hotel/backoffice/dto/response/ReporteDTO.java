package com.hotel.backoffice.dto.response;

import java.math.BigDecimal;
import java.util.List;

public class ReporteDTO {

    // ── Resumen general del período ───────────────────────────
    public record ResumenPeriodo(
            int        totalReservas,
            int        reservasActivas,
            int        checkoutsRealizados,
            int        cancelaciones,
            BigDecimal ingresoTotal,
            BigDecimal ingresoConsumo,
            BigDecimal ingresoPromedioPorNoche,
            BigDecimal revPar,
            double     ocupacionPromedio,
            long       nochesVendidas
    ) {}

    // ── Arqueo / Caja real del período (dinero cobrado en pagos) ─
    public record RecaudacionCajero(
            String     nombre,
            String     username,
            long       cantidad,
            BigDecimal total
    ) {}

    public record CajaPeriodo(
            BigDecimal              totalCobrado,
            long                    cantidadPagos,
            BigDecimal              saldoPorCobrar,
            int                     reservasConSaldo,
            List<RecaudacionCajero> porCajero
    ) {}

    // ── Ocupación por día ─────────────────────────────────────
    public record OcupacionDia(
            String     fecha,
            int        habitacionesOcupadas,
            int        totalHabitaciones,
            double     porcentaje,
            BigDecimal ingresoDia
    ) {}

    // ── Rendimiento por tipo de habitación ────────────────────
    public record RendimientoTipo(
            String     tipo,
            int        reservas,
            long       nochesVendidas,
            BigDecimal ingresoTotal,
            double     ocupacionPromedio
    ) {}

    // ── Habitación más rentable ───────────────────────────────
    public record HabitacionTop(
            String     numero,
            String     tipo,
            int        reservas,
            long       nochesVendidas,
            BigDecimal ingresoTotal
    ) {}

    // ── Respuesta completa del reporte ────────────────────────
    public record ReporteCompleto(
            String                 periodoInicio,
            String                 periodoFin,
            ResumenPeriodo         resumen,
            CajaPeriodo            caja,
            List<OcupacionDia>     ocupacionPorDia,
            List<RendimientoTipo>  rendimientoPorTipo,
            List<HabitacionTop>    topHabitaciones,
            int                    totalHabitacionesHotel
    ) {}
}
