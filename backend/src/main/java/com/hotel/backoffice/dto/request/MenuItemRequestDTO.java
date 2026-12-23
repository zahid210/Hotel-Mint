package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public record MenuItemRequestDTO(

        @NotBlank(message = "El nombre del producto es obligatorio")
        @Size(max = 100, message = "El nombre no puede exceder 100 caracteres")
        String nombre,

        @Size(max = 255, message = "La descripción no puede exceder 255 caracteres")
        String descripcion,

        @NotNull(message = "El precio es obligatorio")
        @DecimalMin(value = "0.01", message = "El precio debe ser mayor que cero")
        @DecimalMax(value = "99999999.99", message = "El precio excede el máximo permitido")
        @Digits(integer = 8, fraction = 2, message = "El precio debe tener como máximo 8 enteros y 2 decimales")
        BigDecimal precio,

        Boolean disponible,

        @Min(value = 0, message = "El stock no puede ser negativo")
        @Max(value = 99999, message = "El stock no puede exceder 99,999 unidades")
        Integer stock
) {
    public MenuItemRequestDTO(String nombre, String descripcion, BigDecimal precio, Boolean disponible) {
        this(nombre, descripcion, precio, disponible, null);
    }
}
