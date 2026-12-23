package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public record HabitacionLoteRequestDTO(

        @NotNull(message = "El piso es obligatorio")
        @Min(value = 1, message = "El piso mínimo es 1")
        @Max(value = 99, message = "El piso máximo es 99")
        Integer piso,

        @Size(max = 4, message = "El prefijo no puede exceder 4 caracteres")
        @Pattern(regexp = "^[a-zA-Z0-9-]*$",
                 message = "El prefijo solo puede contener letras, números o guion")
        String prefijo,

        @NotNull(message = "El número inicial es obligatorio")
        @Min(value = 1, message = "El número inicial debe ser al menos 1")
        @Max(value = 99999, message = "El número inicial es demasiado grande")
        Integer numeroInicial,

        @NotNull(message = "La cantidad es obligatoria")
        @Min(value = 1, message = "Debe crear al menos 1 habitación")
        @Max(value = 50, message = "Máximo 50 habitaciones por lote")
        Integer cantidad,

        @NotNull(message = "El tipo de habitación es obligatorio")
        Integer tipoHabitacionId,

        @DecimalMin(value = "0.01", message = "La tarifa personalizada debe ser mayor que cero")
        @DecimalMax(value = "99999999.99", message = "La tarifa personalizada excede el máximo permitido")
        @Digits(integer = 8, fraction = 2, message = "La tarifa personalizada debe tener como máximo 8 enteros y 2 decimales")
        BigDecimal precioPersonalizado,

        @Size(max = 255, message = "La descripción no puede exceder 255 caracteres")
        String descripcion
) {}
