package com.hotel.backoffice.security;

/**
 * Política de contraseñas del back-office.
 * Requisitos: entre 6 y 72 caracteres, sin espacios.
 */
public final class PasswordPolicy {

    private static final int MIN_LONGITUD = 6;
    private static final int MAX_LONGITUD = 72;

    private PasswordPolicy() {}

    public static void validar(String password) {
        if (password == null || password.length() < MIN_LONGITUD) {
            throw new IllegalArgumentException(
                    "La contraseña debe tener al menos " + MIN_LONGITUD + " caracteres."
            );
        }
        if (password.length() > MAX_LONGITUD) {
            throw new IllegalArgumentException(
                    "La contraseña no puede exceder " + MAX_LONGITUD + " caracteres."
            );
        }
        if (password.chars().anyMatch(Character::isWhitespace)) {
            throw new IllegalArgumentException("La contraseña no debe contener espacios.");
        }
    }
}
