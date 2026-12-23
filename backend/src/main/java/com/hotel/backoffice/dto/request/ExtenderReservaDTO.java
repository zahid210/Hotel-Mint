package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.time.LocalTime;

public record ExtenderReservaDTO(
        @NotNull(message = "La nueva fecha de salida es obligatoria")
        LocalDate nuevaFechaSalida,

        LocalTime nuevaHoraSalida
) {}
