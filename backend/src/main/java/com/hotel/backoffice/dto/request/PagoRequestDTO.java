package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public record PagoRequestDTO(
        @NotNull(message = "El monto es obligatorio")
        @DecimalMin(value = "0.01", message = "El monto mínimo es 0.01")
        @DecimalMax(value = "99999999.99", message = "El monto excede el máximo permitido")
        @Digits(integer = 8, fraction = 2, message = "El monto debe tener como máximo 8 enteros y 2 decimales")
        BigDecimal monto,

        @NotBlank(message = "El método de pago es obligatorio")
        @Pattern(regexp = "EFECTIVO|TARJETA|TRANSFERENCIA", flags = Pattern.Flag.CASE_INSENSITIVE,
                 message = "El método debe ser EFECTIVO, TARJETA o TRANSFERENCIA")
        String metodoPago,

        @Size(max = 255, message = "La referencia no puede exceder 255 caracteres")
        String referencia
) {}
