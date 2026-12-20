package com.hotel.backoffice.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class PasswordPolicyTest {

    @Test
    @DisplayName("Acepta una contraseña de 6+ con mayúscula, minúscula, número y símbolo")
    void aceptaPasswordCumpliendoPolitica() {
        assertDoesNotThrow(() -> PasswordPolicy.validar("Hotel2026!Seguro"));
        assertDoesNotThrow(() -> PasswordPolicy.validar("Ab1!xy"));
    }

    @Test
    @DisplayName("Rechaza contraseñas de menos de 6 caracteres")
    void rechazaLongitudInsuficiente() {
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("Ab1!x"));
    }

    @Test
    @DisplayName("Rechaza contraseñas sin mayúscula, número o símbolo")
    void rechazaFaltaDeComplejidad() {
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("sololetrasmin"));
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("SinNumerooSsimbolo"));
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("SinSimbolo12345"));
    }

    @Test
    @DisplayName("Rechaza contraseñas comunes o predecibles")
    void rechazaPasswordComun() {
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("Password123!"));
        assertThrows(IllegalArgumentException.class,
                () -> PasswordPolicy.validar("Qwerty2026!Ab"));
    }
}
