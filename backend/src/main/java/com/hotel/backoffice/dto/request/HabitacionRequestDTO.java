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

        @NotBlank(message = "El tipo de habitación es obligatorio")
        @Pattern(regexp = "SIMPLE|DOBLE|SUITE|FAMILIAR", flags = Pattern.Flag.CASE_INSENSITIVE,
                 message = "El tipo debe ser SIMPLE, DOBLE, SUITE o FAMILIAR")
        String tipo,

        @NotNull(message = "La capacidad es obligatoria")
        @Min(value = 1, message = "La capacidad mínima es 1")
        @Max(value = 10, message = "La capacidad máxima es 10")
        Integer capacidad,

        @NotNull(message = "El precio por noche es obligatorio")
        @DecimalMin(value = "0.01", message = "El precio debe ser mayor que cero")
        @DecimalMax(value = "99999999.99", message = "El precio excede el máximo permitido")
        @Digits(integer = 8, fraction = 2, message = "El precio debe tener como máximo 8 enteros y 2 decimales")
        BigDecimal precioNoche,

        @Size(max = 255, message = "La descripción no puede exceder 255 caracteres")
        String descripcion
) {}
