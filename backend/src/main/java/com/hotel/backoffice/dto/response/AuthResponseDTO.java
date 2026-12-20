package com.hotel.backoffice.dto.response;

/**
 * Datos públicos de la sesión. El token JWT nunca se incluye en el cuerpo:
 * viaja exclusivamente en cookies HttpOnly.
 */
public record AuthResponseDTO(
        String username,
        String nombre,
        String rol
) {}
