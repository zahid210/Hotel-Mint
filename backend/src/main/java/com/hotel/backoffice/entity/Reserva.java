package com.hotel.backoffice.entity;

import jakarta.persistence.*;
import lombok.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Entity
@Table(name = "reservas")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class Reserva {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private Long version;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "habitacion_id", nullable = false)
    private Habitacion habitacion;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "huesped_id", nullable = false)
    private Huesped huesped;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usuario_id", nullable = false)
    private Usuario usuario;

    // ── Fechas acordadas ──────────────────────────────────────
    @Column(name = "fecha_entrada", nullable = false)
    private LocalDate fechaEntrada;

    @Column(name = "fecha_salida", nullable = false)
    private LocalDate fechaSalida;

    // ── Horas acordadas (manuales desde el formulario) ────────
    // Default hotel: check-in 15:00 / check-out 12:00
    @Column(name = "hora_entrada_acordada", nullable = false)
    @Builder.Default
    private LocalTime horaEntradaAcordada = LocalTime.of(15, 0);

    @Column(name = "hora_salida_acordada", nullable = false)
    @Builder.Default
    private LocalTime horaSalidaAcordada = LocalTime.of(12, 0);

    // ── Timestamps reales de operación (Nivel 1) ──────────────
    @Column(name = "checkin_real")
    private LocalDateTime checkinReal;

    @Column(name = "checkout_real")
    private LocalDateTime checkoutReal;

    // ── Cargo por noches adicionales post-medianoche ──────────
    // Nota histórica: el nombre de columna/campo es `horas_extra`, pero almacena
    // la cantidad de noches adicionales (0 si salió antes de 00:00, >=1 si pasó medianoche).
    @Column(name = "horas_extra")
    @Builder.Default
    private Integer horasExtra = 0;

    @Column(name = "cargo_horas_extra", precision = 10, scale = 2)
    @Builder.Default
    private BigDecimal cargoHorasExtra = BigDecimal.ZERO;

    // Tarifa por noche congelada al crear la reserva para que futuros cambios
    // de precio en la habitación no alteren reservas ni reportes históricos.
    @Column(name = "precio_noche_acordado", precision = 10, scale = 2)
    private BigDecimal precioNocheAcordado;

    // ── Servicio de habitación ─────────────────────────────────
    // Consumo acumulado de los pedidos ENTREGADO. Se suma al total
    // que se cobra al hacer checkout (ver calcularTotalEstancia()).
    @Column(name = "total_consumo", precision = 10, scale = 2)
    @Builder.Default
    private BigDecimal totalConsumo = BigDecimal.ZERO;

    // ── Campos de negocio estándar ────────────────────────────
    @Column(name = "num_huespedes", nullable = false)
    @Builder.Default
    private Short numHuespedes = 1;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private EstadoReserva estado = EstadoReserva.CONFIRMADA;

    private String notas;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        // Blindaje: garantiza que nunca se persistan nulos
        if (this.horaEntradaAcordada == null)
            this.horaEntradaAcordada = LocalTime.of(15, 0);
        if (this.horaSalidaAcordada == null)
            this.horaSalidaAcordada = LocalTime.of(12, 0);
        if (this.cargoHorasExtra == null)
            this.cargoHorasExtra = BigDecimal.ZERO;
        if (this.totalConsumo == null)
            this.totalConsumo = BigDecimal.ZERO;
        if (this.horasExtra == null)
            this.horasExtra = 0;
        if (this.precioNocheAcordado == null
                && this.habitacion != null
                && this.habitacion.getPrecioNoche() != null) {
            this.precioNocheAcordado = this.habitacion.getPrecioNoche();
        }
        this.createdAt = LocalDateTime.now();
        this.updatedAt = LocalDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }

    /**
     * Devuelve la tarifa congelada de la reserva, o la de la habitación si es
     * un registro antiguo/en memoria sin tarifa congelada explícita.
     */
    public BigDecimal resolverPrecioNocheEfectivo() {
        if (this.precioNocheAcordado != null) {
            return this.precioNocheAcordado;
        }
        if (this.habitacion != null && this.habitacion.getPrecioNoche() != null) {
            return this.habitacion.getPrecioNoche();
        }
        return BigDecimal.ZERO;
    }

    // ── NIVEL 2 MODIFICADO: Regla de medianoche ───────────────
    public void calcularCargoLateCheckout(LocalDateTime momentoCheckout) {
        this.checkoutReal = momentoCheckout;

        if (this.horaSalidaAcordada == null)
            this.horaSalidaAcordada = LocalTime.of(12, 0);
        if (this.cargoHorasExtra == null)
            this.cargoHorasExtra = BigDecimal.ZERO;

        LocalDateTime medianocheSalida = this.fechaSalida
                .plusDays(1)
                .atStartOfDay();

        if (momentoCheckout.isBefore(medianocheSalida)) {
            this.horasExtra      = 0;
            this.cargoHorasExtra = BigDecimal.ZERO;
        } else {
            long nochesExtra = ChronoUnit.DAYS.between(
                    this.fechaSalida,
                    momentoCheckout.toLocalDate()
            );

            if (nochesExtra < 1) {
                nochesExtra = 1;
            }

            this.horasExtra = (int) nochesExtra;

            BigDecimal precio = resolverPrecioNocheEfectivo();
            this.cargoHorasExtra = precio
                    .multiply(BigDecimal.valueOf(nochesExtra))
                    .setScale(2, RoundingMode.HALF_UP);
        }
    }

    // ── Noches facturables basadas en horas reales de ocupación ──
    public long calcularNochesFacturables() {
        LocalTime entrada = (this.horaEntradaAcordada != null)
                ? this.horaEntradaAcordada
                : LocalTime.of(15, 0);

        LocalTime salida = (this.horaSalidaAcordada != null)
                ? this.horaSalidaAcordada
                : LocalTime.of(12, 0);

        LocalDateTime dtEntrada = this.fechaEntrada.atTime(entrada);
        LocalDateTime dtSalida  = this.fechaSalida.atTime(salida);

        long minutos = ChronoUnit.MINUTES.between(dtEntrada, dtSalida);
        long noches = (long) Math.ceil(minutos / 60.0 / 24.0);
        return Math.max(noches, 1);
    }

    public BigDecimal calcularTotalEstancia() {
        BigDecimal precio = resolverPrecioNocheEfectivo();
        long noches = calcularNochesFacturables();

        BigDecimal totalNoches = precio
                .multiply(BigDecimal.valueOf(noches));

        BigDecimal extra = (this.cargoHorasExtra != null)
                ? this.cargoHorasExtra
                : BigDecimal.ZERO;

        BigDecimal consumo = (this.totalConsumo != null)
                ? this.totalConsumo
                : BigDecimal.ZERO;

        return totalNoches.add(extra).add(consumo)
                .setScale(2, RoundingMode.HALF_UP);
    }

    public enum EstadoReserva {
        PENDIENTE, CONFIRMADA, CHECKIN, CHECKOUT, CANCELADA
    }
}
