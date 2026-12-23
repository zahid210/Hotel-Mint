package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.NotNull;

public record CambiarHabitacionDTO(
        @NotNull(message = "La nueva habitación es obligatoria")
        Integer nuevaHabitacionId,

        /** Si es true, actualiza precioNocheAcordado al precio vigente de la nueva habitación. */
        Boolean actualizarTarifa
) {}
