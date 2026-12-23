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

        LocalTime horaEntradaAcordada,
        LocalTime horaSalidaAcordada,

        @NotNull(message = "El número de huéspedes es obligatorio")
        @Min(value = 1,  message = "Debe haber al menos 1 huésped")
        @Max(value = 10, message = "Máximo 10 huéspedes")
        Short numHuespedes,

        @Size(max = 255, message = "Las notas no pueden exceder 255 caracteres")
        String notas,

        @Size(max = 20, message = "El teléfono no puede exceder 20 caracteres")
        @Pattern(regexp = "^$|^[0-9+\\s()-]{6,20}$",
                 message = "El teléfono debe contener entre 6 y 20 dígitos o caracteres válidos")
        String telefonoHuesped,

        Boolean checkInInmediato
) {
    public ReservaRequestDTO(
            Integer habitacionId,
            String nombreHuesped,
            String apellidoHuesped,
            String tipoDocumento,
            String nroDocumento,
            LocalDate fechaEntrada,
            LocalDate fechaSalida,
            LocalTime horaEntradaAcordada,
            LocalTime horaSalidaAcordada,
            Short numHuespedes,
            String notas) {
        this(habitacionId, nombreHuesped, apellidoHuesped, tipoDocumento, nroDocumento,
                fechaEntrada, fechaSalida, horaEntradaAcordada, horaSalidaAcordada,
                numHuespedes, notas, null, false);
    }
}
