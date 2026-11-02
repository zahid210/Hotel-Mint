package com.hotel.backoffice.security;

import java.util.Locale;
import java.util.Set;

/**
 * Política de contraseñas del back-office.
 *
 * <p>Requisitos: mínimo 12 caracteres, al menos una mayúscula, una minúscula,
 * un dígito y un símbolo; se rechazan contraseñas comunes y secuencias
 * triviales. No se almacena historial de contraseñas en esta versión.</p>
 */
public final class PasswordPolicy {

    private static final int MIN_LONGITUD = 12;

    private static final Set<String> COMUNES = Set.of(
            "password", "password123", "password1234", "contrasena",
            "contrasena123", "123456789012", "1234567890123", "qwertyuiop123",
            "admin1234567", "hotel1234567", "bienvenido123", "administrador",
            "passwordsegura", "changeme1234", "letmein12345"
    );

    private PasswordPolicy() {}

    public static void validar(String password) {
        if (password == null || password.length() < MIN_LONGITUD) {
            throw new IllegalArgumentException(
                    "La contraseña debe tener al menos " + MIN_LONGITUD + " caracteres."
            );
        }
        if (password.chars().anyMatch(Character::isWhitespace)) {
            throw new IllegalArgumentException("La contraseña no debe contener espacios.");
        }
        boolean mayuscula = password.chars().anyMatch(Character::isUpperCase);
        boolean minuscula = password.chars().anyMatch(Character::isLowerCase);
        boolean digito    = password.chars().anyMatch(Character::isDigit);
        boolean simbolo   = password.chars().anyMatch(c -> !Character.isLetterOrDigit(c));

        if (!mayuscula || !minuscula || !digito || !simbolo) {
            throw new IllegalArgumentException(
                    "La contraseña debe incluir mayúscula, minúscula, número y símbolo."
            );
        }

        String normalizada = password.toLowerCase(Locale.ROOT);
        if (COMUNES.contains(normalizada)
                || normalizada.contains("123456")
                || normalizada.contains("qwerty")
                || normalizada.contains("password")) {
            throw new IllegalArgumentException(
                    "La contraseña es demasiado común o predecible. Elija una diferente."
            );
        }
    }
}
