package com.hotel.backoffice.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;

public record PedidoRequestDTO(

        @NotNull(message = "La reserva es obligatoria")
        UUID reservaId,

        @NotEmpty(message = "Selecciona al menos un producto")
        @Size(max = 50, message = "No se pueden incluir más de 50 ítems por pedido")
        List<@Valid ItemPedido> items,

        @Size(max = 255, message = "Las notas no pueden exceder 255 caracteres")
        String notas,

        Boolean entregarInmediatamente
) {
    public PedidoRequestDTO(UUID reservaId, List<ItemPedido> items, String notas) {
        this(reservaId, items, notas, false);
    }

    public record ItemPedido(
            @NotNull(message = "El producto es obligatorio")
            Integer menuItemId,

            @NotNull(message = "La cantidad es obligatoria")
            @Min(value = 1, message = "La cantidad debe ser al menos 1")
            @Max(value = 100, message = "La cantidad máxima por ítem es 100")
            Integer cantidad
    ) {}
}
