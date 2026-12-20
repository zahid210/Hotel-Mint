package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;

public record PasswordDTO(
        @NotBlank(message = "La contraseña es obligatoria")
        @Size(min = 6, max = 72, message = "La contraseña debe tener entre 6 y 72 caracteres")
        String password
) {}
