package com.hotel.backoffice.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.cors.*;

import java.util.ArrayList;
import java.util.List;

@Configuration
public class CorsConfig {

    @Value("${FRONTEND_URL:}")
    private String frontendUrl;

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();

        List<String> origins = new ArrayList<>();
        if (frontendUrl != null && !frontendUrl.isBlank()) {
            for (String u : frontendUrl.split(",")) {
                String trimmed = u.trim();
                if (!trimmed.isEmpty() && !origins.contains(trimmed)) {
                    origins.add(trimmed);
                }
            }
        }

        // Si no se especificó frontendUrl (modo local/desarrollo), habilitar localhost
        if (origins.isEmpty()) {
            origins.addAll(List.of(
                    "http://localhost",
                    "http://localhost:80",
                    "http://localhost:5173",
                    "https://localhost",
                    "https://localhost:443",
                    "http://127.0.0.1",
                    "http://127.0.0.1:80",
                    "http://127.0.0.1:5173"
            ));
        }
        config.setAllowedOrigins(origins);

        config.setAllowedMethods(List.of(
                "GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"
        ));
        // Lista explícita: nunca "*" combinado con credenciales.
        config.setAllowedHeaders(List.of(
                "Authorization",
                "Content-Type",
                "Accept",
                "Idempotency-Key",
                "X-XSRF-TOKEN"
        ));
        // Necesario para enviar las cookies HttpOnly de sesión desde el SPA.
        // Los orígenes siguen siendo explícitos y no se permite "*".
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source =
                new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }
}
