package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PedidoEstadoDTO(
        @NotBlank(message = "El estado es obligatorio")
        @Size(max = 20, message = "El estado no puede exceder 20 caracteres")
        String estado
) {}
