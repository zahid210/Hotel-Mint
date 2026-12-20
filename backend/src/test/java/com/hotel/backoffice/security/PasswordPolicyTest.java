package com.hotel.backoffice.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class PasswordPolicyTest {

    @Test
    @DisplayName("Acepta contraseñas de 6 a 72 caracteres sin espacios")
    void aceptaPasswordCumpliendoPolitica() {
        assertDoesNotThrow(() -> PasswordPolicy.validar("admin123"));
        assertDoesNotThrow(() -> PasswordPolicy.validar("123456"));
        assertDoesNotThrow(() -> PasswordPolicy.validar("Hotel2026!Seguro"));
    }

    @Test
    @DisplayName("Rechaza contraseñas de menos de 6 caracteres")
    void rechazaLongitudInsuficiente() {
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("12345"));
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar(null));
    }

    @Test
    @DisplayName("Rechaza contraseñas de más de 72 caracteres")
    void rechazaLongitudExcesiva() {
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("a".repeat(73)));
    }

    @Test
    @DisplayName("Rechaza contraseñas con espacios")
    void rechazaEspacios() {
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("admin 123"));
    }
}
