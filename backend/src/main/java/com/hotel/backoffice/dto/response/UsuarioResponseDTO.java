package com.hotel.backoffice.dto.response;

import com.hotel.backoffice.entity.Usuario;
import java.time.LocalDateTime;
import java.util.UUID;

public record UsuarioResponseDTO(
        UUID          id,
        String        nombre,
        String        username,
        String        rol,
        Boolean       activo,
        LocalDateTime createdAt,
        LocalDateTime ultimoAcceso,
        long          sesionesActivas
) {
    public static UsuarioResponseDTO from(Usuario u) {
        return from(u, null, 0L);
    }

    public static UsuarioResponseDTO from(Usuario u, LocalDateTime ultimoAcceso, long sesionesActivas) {
        return new UsuarioResponseDTO(
                u.getId(),
                u.getNombre(),
                u.getUsername(),
                u.getRol().name(),
                Boolean.TRUE.equals(u.getActivo()),
                u.getCreatedAt(),
                ultimoAcceso,
                Math.max(0L, sesionesActivas)
        );
    }
}
