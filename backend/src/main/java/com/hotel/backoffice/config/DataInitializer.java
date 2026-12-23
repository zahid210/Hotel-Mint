package com.hotel.backoffice.config;

import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.repository.UsuarioRepository;
import com.hotel.backoffice.security.PasswordPolicy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.Locale;

/**
 * Crea únicamente el usuario administrador inicial cuando la base de datos
 * no tiene usuarios registrados (sin datos de prueba ni seeds de negocio).
 */
@Slf4j
@Component
@Profile("!test")
@RequiredArgsConstructor
public class DataInitializer implements CommandLineRunner {

    private final UsuarioRepository usuarioRepo;
    private final PasswordEncoder   encoder;

    @Value("${app.admin.username:admin}")   private String adminUsername;
    @Value("${app.admin.nombre:Admin}")     private String adminNombre;
    @Value("${app.admin.password:}")        private String adminPassword;

    @Override
    public void run(String... args) {
        seedAdmin();
    }

    private void seedAdmin() {
        if (usuarioRepo.count() > 0) return;

        if (adminPassword == null || adminPassword.isBlank()) {
            log.warn("No se creó el usuario administrador inicial: "
                    + "define APP_ADMIN_PASSWORD en el entorno o en application-local.yml.");
            return;
        }

        try {
            PasswordPolicy.validar(adminPassword);
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException(
                    "APP_ADMIN_PASSWORD no cumple la política: " + e.getMessage(), e);
        }

        String username = adminUsername.trim().toLowerCase(Locale.ROOT);
        usuarioRepo.save(Usuario.builder()
                .nombre(adminNombre.trim())
                .username(username)
                .password(encoder.encode(adminPassword))
                .rol(Rol.ADMIN)
                .activo(true)
                .build());
        log.info("Usuario administrador inicial creado: {}", username);
    }
}
