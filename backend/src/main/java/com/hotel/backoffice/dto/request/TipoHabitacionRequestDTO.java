package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public record TipoHabitacionRequestDTO(

        @NotBlank(message = "El nombre del tipo es obligatorio")
        @Size(min = 2, max = 50, message = "El nombre debe tener entre 2 y 50 caracteres")
        String nombre,

        @NotNull(message = "La capacidad es obligatoria")
        @Min(value = 1, message = "La capacidad mínima es 1")
        @Max(value = 10, message = "La capacidad máxima es 10")
        Integer capacidad,

        @NotNull(message = "La tarifa base por noche es obligatoria")
        @DecimalMin(value = "0.01", message = "La tarifa base debe ser mayor que cero")
        @DecimalMax(value = "99999999.99", message = "La tarifa base excede el máximo permitido")
        @Digits(integer = 8, fraction = 2, message = "La tarifa base debe tener como máximo 8 enteros y 2 decimales")
        BigDecimal precioBase,

        @Size(max = 255, message = "La descripción no puede exceder 255 caracteres")
        String descripcion
) {}
