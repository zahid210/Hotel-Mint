package com.hotel.backoffice.config;

import com.hotel.backoffice.security.JwtAuthFilter;
import com.hotel.backoffice.security.UserDetailsServiceImpl;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.security.authentication.*;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthFilter          jwtAuthFilter;
    private final UserDetailsServiceImpl userDetailsService;

    @Bean
    public SecurityFilterChain filterChain(
            HttpSecurity http,
            @Value("${app.jwt.cookie-secure:true}") boolean cookieSecure,
            @Value("${app.jwt.cookie-same-site:Strict}") String cookieSameSite) throws Exception {
        // CSRF con cookie XSRF-TOKEN (legible por Axios) + header X-XSRF-TOKEN.
        // La autenticación por cookie HttpOnly exige esta protección.
        // Los clientes API que usan Bearer quedan exentos (no hay cookie de sesión).
        var csrfRequestHandler = new CsrfTokenRequestAttributeHandler();

        var csrfRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfRepository.setCookieCustomizer(builder -> builder
                .path("/")
                .secure(cookieSecure || "None".equalsIgnoreCase(cookieSameSite))
                .sameSite(normalizarSameSite(cookieSameSite)));

        var nullSessionStrategy = new NullAuthenticatedSessionStrategy();

        http
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfRepository)
                        .csrfTokenRequestHandler(csrfRequestHandler)
                        // Stateless JWT: evita que CsrfAuthenticationStrategy borre
                        // XSRF-TOKEN en cada petición autenticada al no existir sesión HTTP.
                        .sessionAuthenticationStrategy(nullSessionStrategy)
                        .ignoringRequestMatchers(request -> {
                            String header = request.getHeader("Authorization");
                            if (header == null || !header.startsWith("Bearer ")) return false;

                            // Solo exento si no hay cookies de sesión: un cliente
                            // Bearer puro no es vulnerable a CSRF. Si el navegador
                            // envía cookies, la protección sigue aplicando.
                            var cookies = request.getCookies();
                            if (cookies == null) return true;
                            return java.util.Arrays.stream(cookies).noneMatch(c ->
                                    com.hotel.backoffice.security.AuthCookieService.ACCESS_COOKIE
                                            .equals(c.getName())
                                    || com.hotel.backoffice.security.AuthCookieService.REFRESH_COOKIE
                                            .equals(c.getName()));
                        })
                )
                .cors(cors -> {})
                .headers(headers -> headers
                        .referrerPolicy(ref -> ref.policy(
                                org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
                        .permissionsPolicyHeader(perm -> perm.policy("camera=(), microphone=(), geolocation=()"))
                )
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS)
                        .sessionAuthenticationStrategy(nullSessionStrategy)
                )
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) -> {
                            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                            response.setContentType("application/json;charset=UTF-8");
                            response.getWriter().write(
                                    "{\"codigo\":\"NO_AUTORIZADO\",\"mensaje\":\"Token inválido o expirado.\"}");
                        })
                        .accessDeniedHandler((request, response, accessDeniedException) -> {
                            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                            response.setContentType("application/json;charset=UTF-8");
                            String codigo = accessDeniedException instanceof CsrfException
                                    ? "CSRF_INVALIDO"
                                    : "SIN_PERMISOS";
                            String mensaje = accessDeniedException instanceof CsrfException
                                    ? "Token CSRF inválido o ausente. Recargue la página e intente nuevamente."
                                    : "No tiene permisos para esta acción.";
                            response.getWriter().write(
                                    "{\"codigo\":\"" + codigo + "\",\"mensaje\":\"" + mensaje + "\"}");
                        })
                )
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()
                        // ── Rutas públicas ──────────────────────────
                        .requestMatchers(
                                "/api/v1/auth/login",
                                "/api/v1/auth/refresh",
                                "/api/v1/auth/logout",
                                "/api/v1/auth/csrf",
                                "/api/v1/server/**",
                                "/", "/index.html",
                                "/favicon.*",
                                "/assets/**"
                        ).permitAll()
                        // ── Todo lo demás requiere autenticación ─────
                        .anyRequest().authenticated()
                )
                .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class);

        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        // Coste 12: equilibrio razonable entre seguridad y latencia en login.
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    public AuthenticationManager authenticationManager() {
        // Se construye el provider explícitamente y se expone solo el
        // AuthenticationManager: evita el warning de Spring Security sobre
        // un AuthenticationProvider global que desplaza al UserDetailsService.
        var provider = new DaoAuthenticationProvider(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder());
        return new ProviderManager(provider);
    }

    private static String normalizarSameSite(String value) {
        if (value == null) return "Strict";
        return switch (value.trim().toLowerCase()) {
            case "lax"  -> "Lax";
            case "none" -> "None";
            default     -> "Strict";
        };
    }

    /**
     * Fuerza a Spring a materializar el token CSRF para que la cookie
     * XSRF-TOKEN se emita incluso en peticiones GET iniciales.
     */
    private static final class CsrfCookieFilter extends OncePerRequestFilter {
        @Override
        protected void doFilterInternal(HttpServletRequest request,
                                        HttpServletResponse response,
                                        FilterChain filterChain)
                throws ServletException, IOException {
            CsrfToken csrfToken = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
            if (csrfToken != null) {
                csrfToken.getToken();
            }
            filterChain.doFilter(request, response);
        }
    }
}
