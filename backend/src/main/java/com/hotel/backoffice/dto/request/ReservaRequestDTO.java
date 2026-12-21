package com.hotel.backoffice.dto.request;

import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.time.LocalTime;

public record ReservaRequestDTO(

        @NotNull(message = "La habitación es obligatoria")
        Integer habitacionId,

        @NotBlank(message = "El nombre del huésped es obligatorio")
        @Size(min = 2, max = 100, message = "El nombre debe tener entre 2 y 100 caracteres")
        @Pattern(regexp = "^[\\p{L}]+([\\s'-][\\p{L}]+)*$",
                 message = "El nombre solo puede contener letras y espacios")
        String nombreHuesped,

        @NotBlank(message = "El apellido del huésped es obligatorio")
        @Size(min = 2, max = 100, message = "El apellido debe tener entre 2 y 100 caracteres")
        @Pattern(regexp = "^[\\p{L}]+([\\s'-][\\p{L}]+)*$",
                 message = "El apellido solo puede contener letras y espacios")
        String apellidoHuesped,

        @NotBlank(message = "El tipo de documento es obligatorio")
        @Pattern(regexp = "DNI|PASAPORTE|CE",
                 flags = Pattern.Flag.CASE_INSENSITIVE,
                 message = "El tipo de documento debe ser DNI, PASAPORTE o CE")
        String tipoDocumento,

        @NotBlank(message = "El número de documento es obligatorio")
        @Size(min = 6, max = 12, message = "El número de documento debe tener entre 6 y 12 caracteres")
        String nroDocumento,

        @NotNull(message = "La fecha de entrada es obligatoria")
        LocalDate fechaEntrada,

        @NotNull(message = "La fecha de salida es obligatoria")
        LocalDate fechaSalida,

        // ── Horas acordadas — vienen del formulario ──────────────
        // Si el recepcionista no las especifica, el servicio aplica
        // los defaults del hotel (15:00 entrada / 12:00 salida)
        LocalTime horaEntradaAcordada,    // nullable → default 15:00
        LocalTime horaSalidaAcordada,     // nullable → default 12:00

        @NotNull(message = "El número de huéspedes es obligatorio")
        @Min(value = 1,  message = "Debe haber al menos 1 huésped")
        @Max(value = 10, message = "Máximo 10 huéspedes")
        Short numHuespedes,

        @Size(max = 255, message = "Las notas no pueden exceder 255 caracteres")
        String notas
) {}
