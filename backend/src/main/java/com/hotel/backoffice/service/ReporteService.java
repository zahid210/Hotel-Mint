package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.response.ReporteDTO.*;
import com.hotel.backoffice.entity.Reserva;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.PagoRepository;
import com.hotel.backoffice.repository.ReservaRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class ReporteService {

    public static final long MAX_DIAS_REPORTE = 366;

    private final ReservaRepository    reservaRepo;
    private final HabitacionRepository habitacionRepo;
    private final HabitacionService    habitacionService;
    private final PagoRepository       pagoRepo;

    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    public record NochesEIngreso(long nochesEnPeriodo, BigDecimal ingresoEnPeriodo) {}

    @Autowired
    public ReporteService(
            ReservaRepository reservaRepo,
            HabitacionRepository habitacionRepo,
            HabitacionService habitacionService,
            PagoRepository pagoRepo) {
        this.reservaRepo = reservaRepo;
        this.habitacionRepo = habitacionRepo;
        this.habitacionService = habitacionService;
        this.pagoRepo = pagoRepo;
    }

    public ReporteService(
            ReservaRepository reservaRepo,
            HabitacionRepository habitacionRepo,
            HabitacionService habitacionService) {
        this(reservaRepo, habitacionRepo, habitacionService, null);
    }

    // ── Reporte completo por rango de fechas (cacheado con evicción en mutaciones) ──
    @Cacheable(value = CacheConfig.CACHE_REPORTES, key = "#inicio.toString() + '_' + #fin.toString()")
    public ReporteCompleto generarReporte(LocalDate inicio, LocalDate fin) {
        if (inicio.isAfter(fin)) {
            throw new IllegalArgumentException(
                    "La fecha de inicio no puede ser posterior a la de fin."
            );
        }
        long spanDias = ChronoUnit.DAYS.between(inicio, fin) + 1;
        if (spanDias > MAX_DIAS_REPORTE) {
            throw new IllegalArgumentException(
                    "El rango máximo permitido para reportes es de " + MAX_DIAS_REPORTE + " días."
            );
        }

        LocalDateTime inicioDt = inicio.atStartOfDay();
        LocalDateTime finExclusivoDt = fin.plusDays(1).atStartOfDay();

        List<Reserva> enPeriodo = reservaRepo.findEnPeriodo(inicio, fin, inicioDt);

        Map<String, Long> habsPorTipo = habitacionService != null
                ? habitacionService.contarPorTipo()
                : habitacionRepo.countPorTipo().stream()
                        .collect(Collectors.toMap(
                                fila -> String.valueOf(fila[0]),
                                fila -> ((Number) fila[1]).longValue()
                        ));
        int totalHabs = (int) habsPorTipo.values().stream().mapToLong(Long::longValue).sum();
        int diasPeriodo = (int) spanDias;

        // Precalcular noches e ingreso por reserva una sola vez (evita recalcular ~6x)
        Map<UUID, NochesEIngreso> calculos = new HashMap<>(enPeriodo.size() * 2);
        for (Reserva r : enPeriodo) {
            calculos.put(r.getId(), calcularNochesEIngreso(r, inicio, fin));
        }

        List<Reserva> activasConNoches = enPeriodo.stream()
                .filter(r -> calculos.get(r.getId()).nochesEnPeriodo() > 0)
                .toList();

        List<Reserva> facturadas = enPeriodo.stream()
                .filter(r -> r.getEstado() == EstadoReserva.CHECKOUT)
                .filter(r -> calculos.get(r.getId()).nochesEnPeriodo() > 0
                        || checkoutEnPeriodo(r, inicioDt, finExclusivoDt))
                .toList();

        return new ReporteCompleto(
                inicio.format(FMT),
                fin.format(FMT),
                calcularResumen(
                        reservaRepo.countActivasEnPeriodo(inicio, fin),
                        reservaRepo.countCanceladasEnPeriodo(inicio, fin),
                        facturadas, activasConNoches, calculos, totalHabs, diasPeriodo,
                        inicioDt, finExclusivoDt),
                calcularCaja(enPeriodo, inicioDt, finExclusivoDt),
                calcularOcupacionPorDia(activasConNoches, facturadas, totalHabs, inicio, fin, inicioDt, finExclusivoDt),
                calcularRendimientoPorTipo(facturadas, activasConNoches, calculos, habsPorTipo, diasPeriodo, inicioDt, finExclusivoDt),
                calcularTopHabitaciones(facturadas, calculos, inicioDt, finExclusivoDt),
                totalHabs
        );
    }

    private CajaPeriodo calcularCaja(
            List<Reserva> enPeriodo,
            LocalDateTime inicioDt,
            LocalDateTime finExclusivoDt) {
        if (pagoRepo == null) {
            return new CajaPeriodo(
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    0L,
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    0,
                    List.of()
            );
        }

        // 1. Recaudación por cajero/recepcionista en el período (y total real cobrado)
        List<RecaudacionCajero> porCajero = pagoRepo.resumenPorCajeroEntre(inicioDt, finExclusivoDt).stream()
                .map(fila -> new RecaudacionCajero(
                        String.valueOf(fila[0]),
                        String.valueOf(fila[1]),
                        ((Number) fila[2]).longValue(),
                        ((BigDecimal) fila[3]).setScale(2, RoundingMode.HALF_UP)
                ))
                .toList();

        BigDecimal totalCobrado = porCajero.stream()
                .map(RecaudacionCajero::total)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        long cantidadPagos = porCajero.stream()
                .mapToLong(RecaudacionCajero::cantidad)
                .sum();

        // 2. Saldo pendiente por cobrar sobre estancias activas/cerradas del período (1 query batch)
        List<Reserva> exigibles = enPeriodo.stream()
                .filter(r -> r.getEstado() == EstadoReserva.CHECKIN || r.getEstado() == EstadoReserva.CHECKOUT)
                .toList();

        BigDecimal saldoPorCobrar = BigDecimal.ZERO;
        int reservasConSaldo = 0;
        if (!exigibles.isEmpty()) {
            List<UUID> ids = exigibles.stream().map(Reserva::getId).toList();
            Map<UUID, BigDecimal> pagadoPorReserva = new HashMap<>(ids.size() * 2);
            for (Object[] fila : pagoRepo.sumarPagadoPorReservas(ids)) {
                pagadoPorReserva.put((UUID) fila[0], (BigDecimal) fila[1]);
            }
            for (Reserva r : exigibles) {
                BigDecimal pagado = pagadoPorReserva.getOrDefault(r.getId(), BigDecimal.ZERO);
                BigDecimal saldo = r.calcularTotalEstancia().subtract(pagado);
                if (saldo.signum() > 0) {
                    saldoPorCobrar = saldoPorCobrar.add(saldo);
                    reservasConSaldo++;
                }
            }
        }

        return new CajaPeriodo(
                totalCobrado.setScale(2, RoundingMode.HALF_UP),
                cantidadPagos,
                saldoPorCobrar.setScale(2, RoundingMode.HALF_UP),
                reservasConSaldo,
                porCajero
        );
    }

    private static boolean checkoutEnPeriodo(Reserva r, LocalDateTime inicioDt, LocalDateTime finExclusivoDt) {
        return r.getCheckoutReal() != null
                && !r.getCheckoutReal().isBefore(inicioDt)
                && r.getCheckoutReal().isBefore(finExclusivoDt);
    }

    private static BigDecimal consumoEnPeriodo(Reserva r, LocalDateTime inicioDt, LocalDateTime finExclusivoDt) {
        if (!checkoutEnPeriodo(r, inicioDt, finExclusivoDt)) return BigDecimal.ZERO;
        return r.getTotalConsumo() != null ? r.getTotalConsumo() : BigDecimal.ZERO;
    }

    // ── Resumen del período (fuente única de verdad unificada con las demás secciones) ──
    private ResumenPeriodo calcularResumen(
            long reservasActivas,
            long cancelaciones,
            List<Reserva> facturadas,
            List<Reserva> enPeriodo,
            Map<UUID, NochesEIngreso> calculos,
            int totalHabs,
            int diasPeriodo,
            LocalDateTime inicioDt,
            LocalDateTime finExclusivoDt) {

        long nochesVendidas = 0;
        BigDecimal ingresoHabitaciones = BigDecimal.ZERO;
        BigDecimal ingresoConsumo = BigDecimal.ZERO;

        for (Reserva r : facturadas) {
            NochesEIngreso ni = calculos.get(r.getId());
            nochesVendidas += ni.nochesEnPeriodo();
            ingresoHabitaciones = ingresoHabitaciones.add(ni.ingresoEnPeriodo());
            ingresoConsumo = ingresoConsumo.add(consumoEnPeriodo(r, inicioDt, finExclusivoDt));
        }

        BigDecimal ingresoTotal = ingresoHabitaciones.add(ingresoConsumo).setScale(2, RoundingMode.HALF_UP);

        BigDecimal ingresoPorNoche = nochesVendidas > 0
                ? ingresoTotal.divide(BigDecimal.valueOf(nochesVendidas), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        long habitacionesNocheDisponibles = (long) totalHabs * diasPeriodo;
        BigDecimal revPar = habitacionesNocheDisponibles > 0
                ? ingresoHabitaciones.divide(BigDecimal.valueOf(habitacionesNocheDisponibles), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        long ocupacionesTotales = enPeriodo.stream()
                .filter(r -> r.getEstado() == EstadoReserva.CHECKIN || r.getEstado() == EstadoReserva.CHECKOUT)
                .mapToLong(r -> calculos.get(r.getId()).nochesEnPeriodo())
                .sum();

        double ocupacionPromedio = totalHabs > 0 && diasPeriodo > 0
                ? (double) ocupacionesTotales / (totalHabs * diasPeriodo) * 100
                : 0;

        return new ResumenPeriodo(
                enPeriodo.size(),
                (int) reservasActivas,
                facturadas.size(),
                (int) cancelaciones,
                ingresoTotal,
                ingresoConsumo.setScale(2, RoundingMode.HALF_UP),
                ingresoPorNoche,
                revPar,
                Math.min(Math.round(ocupacionPromedio * 10.0) / 10.0, 100),
                nochesVendidas
        );
    }

    // ── Ocupación día por día (incluye consumo en día de checkout) ─
    private List<OcupacionDia> calcularOcupacionPorDia(
            List<Reserva> enPeriodo,
            List<Reserva> facturadas,
            int totalHabs,
            LocalDate inicio,
            LocalDate fin,
            LocalDateTime inicioDt,
            LocalDateTime finExclusivoDt) {

        List<Reserva> ocupacionReal = enPeriodo.stream()
                .filter(r -> r.getEstado() == EstadoReserva.CHECKIN || r.getEstado() == EstadoReserva.CHECKOUT)
                .toList();

        int dias = (int) ChronoUnit.DAYS.between(inicio, fin) + 1;
        LocalDate finExclusivo = fin.plusDays(1);

        long[]       ocupadas = new long[dias];
        BigDecimal[] ingreso  = new BigDecimal[dias];
        BigDecimal[] consumoDia = new BigDecimal[dias];
        Arrays.fill(ingreso, BigDecimal.ZERO);
        Arrays.fill(consumoDia, BigDecimal.ZERO);

        for (Reserva r : ocupacionReal) {
            LocalDate entrada = r.getFechaEntrada();
            LocalDate salida = resolverSalidaEfectiva(r);

            LocalDate desde = entrada.isBefore(inicio) ? inicio : entrada;
            LocalDate hasta = salida.isAfter(finExclusivo) ? finExclusivo : salida;

            if (!hasta.isAfter(desde)) continue;

            int desdeIdx = (int) ChronoUnit.DAYS.between(inicio, desde);
            int hastaIdx = (int) ChronoUnit.DAYS.between(inicio, hasta);

            ocupadas[desdeIdx]++;
            if (hastaIdx < dias) {
                ocupadas[hastaIdx]--;
            }

            if (r.getEstado() == EstadoReserva.CHECKOUT) {
                long nochesTotales = Math.max(1, ChronoUnit.DAYS.between(entrada, salida));
                BigDecimal precioNoche = r.resolverPrecioNocheEfectivo();
                BigDecimal totalHabitacionYExtra = precioNoche.multiply(BigDecimal.valueOf(r.calcularNochesFacturables()))
                        .add(r.getCargoHorasExtra() != null ? r.getCargoHorasExtra() : BigDecimal.ZERO);
                BigDecimal valorNoche = totalHabitacionYExtra.divide(BigDecimal.valueOf(nochesTotales), 4, RoundingMode.HALF_UP);

                ingreso[desdeIdx] = ingreso[desdeIdx].add(valorNoche);
                if (hastaIdx < dias) {
                    ingreso[hastaIdx] = ingreso[hastaIdx].subtract(valorNoche);
                }
            }
        }

        for (Reserva r : facturadas) {
            BigDecimal consumo = consumoEnPeriodo(r, inicioDt, finExclusivoDt);
            if (consumo.signum() > 0 && r.getCheckoutReal() != null) {
                int idx = (int) ChronoUnit.DAYS.between(inicio, r.getCheckoutReal().toLocalDate());
                if (idx >= 0 && idx < dias) {
                    consumoDia[idx] = consumoDia[idx].add(consumo);
                }
            }
        }

        List<OcupacionDia> resultado = new ArrayList<>(dias);
        long       acumOcupadas = 0;
        BigDecimal acumIngreso  = BigDecimal.ZERO;

        for (int i = 0; i < dias; i++) {
            acumOcupadas += ocupadas[i];
            acumIngreso   = acumIngreso.add(ingreso[i]);

            LocalDate dia = inicio.plusDays(i);
            double pct = totalHabs > 0
                    ? Math.min((double) acumOcupadas / totalHabs * 100, 100)
                    : 0;

            resultado.add(new OcupacionDia(
                    dia.format(FMT),
                    (int) acumOcupadas,
                    totalHabs,
                    Math.round(pct * 10.0) / 10.0,
                    acumIngreso.add(consumoDia[i]).setScale(2, RoundingMode.HALF_UP)
            ));
        }

        return resultado;
    }

    // ── Rendimiento por tipo de habitación ────────────────────
    private List<RendimientoTipo> calcularRendimientoPorTipo(
            List<Reserva> facturadas,
            List<Reserva> enPeriodo,
            Map<UUID, NochesEIngreso> calculos,
            Map<String, Long> habsPorTipo,
            int diasPeriodo,
            LocalDateTime inicioDt,
            LocalDateTime finExclusivoDt) {

        Map<String, Long> nochesOcupPorTipo = new HashMap<>();
        for (Reserva r : enPeriodo) {
            if (r.getEstado() != EstadoReserva.CHECKIN && r.getEstado() != EstadoReserva.CHECKOUT) {
                continue;
            }
            long noches = calculos.get(r.getId()).nochesEnPeriodo();
            if (noches == 0) continue;

            String tipo = r.getHabitacion().getTipoNombre();
            nochesOcupPorTipo.merge(tipo, noches, Long::sum);
        }

        Map<String, List<Reserva>> porTipo = facturadas.stream()
                .collect(Collectors.groupingBy(r -> r.getHabitacion().getTipoNombre()));

        Set<String> tipos = new LinkedHashSet<>(porTipo.keySet());
        tipos.addAll(nochesOcupPorTipo.keySet());

        return tipos.stream()
                .map(tipo -> {
                    List<Reserva> lista = porTipo.getOrDefault(tipo, List.of());

                    long noches = 0;
                    BigDecimal ingreso = BigDecimal.ZERO;
                    for (Reserva r : lista) {
                        NochesEIngreso ni = calculos.get(r.getId());
                        noches += ni.nochesEnPeriodo();
                        ingreso = ingreso.add(ni.ingresoEnPeriodo())
                                .add(consumoEnPeriodo(r, inicioDt, finExclusivoDt));
                    }

                    long capacidad = habsPorTipo.getOrDefault(tipo, 0L);
                    double ocupacionPct = capacidad > 0 && diasPeriodo > 0
                            ? Math.min(100.0,
                            (double) nochesOcupPorTipo.getOrDefault(tipo, 0L)
                                    / (capacidad * diasPeriodo) * 100)
                            : 0;

                    return new RendimientoTipo(
                            tipo,
                            lista.size(),
                            noches,
                            ingreso.setScale(2, RoundingMode.HALF_UP),
                            Math.round(ocupacionPct * 10.0) / 10.0
                    );
                })
                .sorted(Comparator.comparing(RendimientoTipo::ingresoTotal).reversed()
                        .thenComparing(Comparator.comparing(RendimientoTipo::ocupacionPromedio).reversed()))
                .toList();
    }

    // ── Top habitaciones más rentables ────────────────────────
    private List<HabitacionTop> calcularTopHabitaciones(
            List<Reserva> facturadas,
            Map<UUID, NochesEIngreso> calculos,
            LocalDateTime inicioDt,
            LocalDateTime finExclusivoDt) {

        Map<String, List<Reserva>> porHab = facturadas.stream()
                .collect(Collectors.groupingBy(r -> r.getHabitacion().getNumero()));

        return porHab.values().stream()
                .map(lista -> {
                    Reserva primera = lista.getFirst();

                    long noches = 0;
                    BigDecimal ingreso = BigDecimal.ZERO;
                    for (Reserva r : lista) {
                        NochesEIngreso ni = calculos.get(r.getId());
                        noches += ni.nochesEnPeriodo();
                        ingreso = ingreso.add(ni.ingresoEnPeriodo())
                                .add(consumoEnPeriodo(r, inicioDt, finExclusivoDt));
                    }

                    return new HabitacionTop(
                            primera.getHabitacion().getNumero(),
                            primera.getHabitacion().getTipoNombre(),
                            lista.size(),
                            noches,
                            ingreso.setScale(2, RoundingMode.HALF_UP)
                    );
                })
                .sorted(Comparator.comparing(HabitacionTop::ingresoTotal).reversed())
                .limit(10)
                .toList();
    }

    // ── Helper centralizado de noches e ingresos prorrateados ─
    public NochesEIngreso calcularNochesEIngreso(Reserva r, LocalDate inicio, LocalDate fin) {
        LocalDate entrada = r.getFechaEntrada();
        LocalDate salida = resolverSalidaEfectiva(r);

        long nochesTotales = Math.max(1, ChronoUnit.DAYS.between(entrada, salida));

        LocalDate finExclusivo = fin.plusDays(1);
        LocalDate desde = entrada.isBefore(inicio) ? inicio : entrada;
        LocalDate hasta = salida.isAfter(finExclusivo) ? finExclusivo : salida;

        long nochesEnPeriodo = Math.max(0, ChronoUnit.DAYS.between(desde, hasta));
        if (nochesEnPeriodo == 0) {
            return new NochesEIngreso(0, BigDecimal.ZERO);
        }

        if (r.getEstado() != EstadoReserva.CHECKOUT) {
            return new NochesEIngreso(nochesEnPeriodo, BigDecimal.ZERO);
        }

        BigDecimal precioNoche = r.resolverPrecioNocheEfectivo();

        BigDecimal totalHabitacionYExtra = precioNoche.multiply(BigDecimal.valueOf(r.calcularNochesFacturables()))
                .add(r.getCargoHorasExtra() != null ? r.getCargoHorasExtra() : BigDecimal.ZERO);

        BigDecimal valorPorNoche = totalHabitacionYExtra.divide(BigDecimal.valueOf(nochesTotales), 4, RoundingMode.HALF_UP);
        BigDecimal ingresoHabitacion = valorPorNoche.multiply(BigDecimal.valueOf(nochesEnPeriodo))
                .setScale(2, RoundingMode.HALF_UP);

        return new NochesEIngreso(nochesEnPeriodo, ingresoHabitacion);
    }

    private LocalDate resolverSalidaEfectiva(Reserva r) {
        LocalDate salida = r.getFechaSalida();
        if (r.getEstado() == EstadoReserva.CHECKOUT) {
            if (r.getHorasExtra() != null && r.getHorasExtra() > 0) {
                salida = salida.plusDays(r.getHorasExtra());
            } else if (r.getCheckoutReal() != null && r.getCheckoutReal().toLocalDate().isAfter(salida)) {
                salida = r.getCheckoutReal().toLocalDate();
            }
        }
        if (!salida.isAfter(r.getFechaEntrada())) {
            salida = r.getFechaEntrada().plusDays(1);
        }
        return salida;
    }
}
