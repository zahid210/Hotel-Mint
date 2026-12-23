package com.hotel.backoffice.entity;

import jakarta.persistence.*;
import lombok.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "habitaciones")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class Habitacion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Version
    private Long version;

    @Column(nullable = false, unique = true, length = 10)
    private String numero;

    @Column(nullable = false)
    private Integer piso;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "tipo_habitacion_id", nullable = false)
    private TipoHabitacion tipoHabitacion;

    // Tarifa personalizada opcional para habitaciones con característica especial
    // (p. ej. vista panorámica o terraza). Si es null, hereda tipoHabitacion.precioBase.
    @Column(name = "precio_personalizado", precision = 10, scale = 2)
    private BigDecimal precioPersonalizado;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private EstadoHabitacion estado = EstadoHabitacion.LIBRE;

    private String descripcion;

    @Column(name = "nota_mantenimiento", length = 255)
    private String notaMantenimiento;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        LocalDateTime ahora = LocalDateTime.now();
        this.createdAt = ahora;
        this.updatedAt = ahora;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }

    /** Nombre comercial del tipo asignado. */
    public String getTipoNombre() {
        return tipoHabitacion != null ? tipoHabitacion.getNombre() : "";
    }

    /** Capacidad máxima heredada del tipo de habitación. */
    public Integer getCapacidad() {
        return tipoHabitacion != null ? tipoHabitacion.getCapacidad() : 1;
    }

    /** Tarifa efectiva por noche: personalizada si existe, o tarifa base del tipo. */
    public BigDecimal getPrecioNoche() {
        if (precioPersonalizado != null) return precioPersonalizado;
        return tipoHabitacion != null ? tipoHabitacion.getPrecioBase() : BigDecimal.ZERO;
    }

    public BigDecimal getPrecioBaseTipo() {
        return tipoHabitacion != null ? tipoHabitacion.getPrecioBase() : BigDecimal.ZERO;
    }

    public enum EstadoHabitacion {
        LIBRE, OCUPADA, MANTENIMIENTO, LIMPIEZA
    }
}
