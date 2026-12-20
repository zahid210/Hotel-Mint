package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;

public record RegisterRequestDTO(
        @NotBlank(message = "El nombre es obligatorio")
        @Size(max = 100, message = "El nombre no puede exceder 100 caracteres")
        String nombre,

        @NotBlank @Email(message = "Email inválido")
        @Size(max = 150, message = "El email no puede exceder 150 caracteres")
        String email,

        @NotBlank
        @Size(min = 12, max = 72, message = "La contraseña debe tener entre 12 y 72 caracteres")
        String password,

        @Pattern(regexp = "ADMIN|RECEPCIONISTA|LIMPIEZA", flags = Pattern.Flag.CASE_INSENSITIVE,
                 message = "El rol debe ser ADMIN, RECEPCIONISTA o LIMPIEZA")
        String rol   // ADMIN, RECEPCIONISTA o LIMPIEZA (opcional, default RECEPCIONISTA)
) {}
