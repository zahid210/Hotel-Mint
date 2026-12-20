package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;

public record UsuarioUpdateDTO(
        @NotBlank(message = "El nombre es obligatorio")
        @Size(max = 100, message = "El nombre no puede exceder 100 caracteres")
        String nombre,

        @NotBlank @Email(message = "Email inválido")
        @Size(max = 150, message = "El email no puede exceder 150 caracteres")
        String email,

        @Pattern(regexp = "ADMIN|RECEPCIONISTA|LIMPIEZA", flags = Pattern.Flag.CASE_INSENSITIVE,
                 message = "El rol debe ser ADMIN, RECEPCIONISTA o LIMPIEZA")
        String rol,

        Boolean activo
) {}
