package com.hotel.backoffice.dto.response;

import com.hotel.backoffice.entity.Huesped;
import java.util.UUID;

public record HuespedResponseDTO(
        UUID   id,
        String nombre,
        String apellido,
        String tipoDocumento,
        String nroDocumento,
        String telefono
) {
    public static HuespedResponseDTO from(Huesped h) {
        return new HuespedResponseDTO(
                h.getId(),
                h.getNombre(),
                h.getApellido(),
                h.getTipoDocumento().name(),
                h.getNroDocumento(),
                h.getTelefono()
        );
    }
}
