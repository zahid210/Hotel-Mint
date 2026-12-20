package com.hotel.backoffice.dto.response;

import com.hotel.backoffice.entity.Auditoria;

import java.time.LocalDateTime;

public record AuditoriaResponseDTO(
        Long          id,
        String        actor,
        String        accion,
        String        entidad,
        String        entidadId,
        String        detalles,
        String        ip,
        LocalDateTime createdAt
) {
    public static AuditoriaResponseDTO from(Auditoria a) {
        return new AuditoriaResponseDTO(
                a.getId(),
                a.getActor(),
                a.getAccion(),
                a.getEntidad(),
                a.getEntidadId(),
                a.getDetalles(),
                a.getIp(),
                a.getCreatedAt()
        );
    }
}
