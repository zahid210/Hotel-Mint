package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public record HabitacionRequestDTO(

        @NotBlank(message = "El número de habitación es obligatorio")
        @Size(max = 10, message = "El número no puede exceder 10 caracteres")
        @Pattern(regexp = "^[a-zA-Z0-9-]+$",
                 message = "El número solo puede contener letras, números o guion")
        String numero,

        @NotNull(message = "El piso es obligatorio")
        @Min(value = 1, message = "El piso mínimo es 1")
        @Max(value = 99, message = "El piso máximo es 99")
        Integer piso,

        @NotNull(message = "El tipo de habitación es obligatorio")
        Integer tipoHabitacionId,

        // Opcional: si es null, hereda automáticamente la tarifa base del tipo.
        @DecimalMin(value = "0.01", message = "La tarifa personalizada debe ser mayor que cero")
        @DecimalMax(value = "99999999.99", message = "La tarifa personalizada excede el máximo permitido")
        @Digits(integer = 8, fraction = 2, message = "La tarifa personalizada debe tener como máximo 8 enteros y 2 decimales")
        BigDecimal precioPersonalizado,

        @Size(max = 255, message = "La descripción no puede exceder 255 caracteres")
        String descripcion
) {}
