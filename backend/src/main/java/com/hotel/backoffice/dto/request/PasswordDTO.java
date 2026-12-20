package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;

public record PasswordDTO(
        @NotBlank(message = "La contraseña es obligatoria")
        @Size(min = 12, max = 72, message = "La contraseña debe tener entre 12 y 72 caracteres")
        String password
) {}
