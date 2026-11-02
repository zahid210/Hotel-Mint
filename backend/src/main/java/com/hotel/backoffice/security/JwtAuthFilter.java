package com.hotel.backoffice.security;

import com.hotel.backoffice.entity.SesionUsuario;
import com.hotel.backoffice.repository.SesionUsuarioRepository;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Clock;
import java.time.LocalDateTime;

@Component
@RequiredArgsConstructor
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtTokenProvider         tokenProvider;
    private final UserDetailsServiceImpl   userDetailsService;
    private final AuthCookieService        cookieService;
    private final SesionUsuarioRepository  sesionRepo;
    private final Clock                    clock;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain chain)
            throws ServletException, IOException {

        String token = extraerToken(request);

        if (StringUtils.hasText(token)) {
            JwtTokenProvider.AccessTokenData data = tokenProvider.validarAccessToken(token);

            // Token con firma/expiración inválida: se deja continuar sin autenticar.
            // Así /auth/login y /auth/refresh pueden recuperar una sesión caducada.
            if (data != null) {
                SesionUsuario sesion = sesionRepo.findWithUsuarioById(data.sessionId()).orElse(null);
                boolean sesionValida = sesion != null
                        && sesion.estaActiva(LocalDateTime.now(clock))
                        && sesion.getUsuario().getEmail().equalsIgnoreCase(data.email());

                if (!sesionValida) {
                    // En los endpoints de autenticación se permite continuar:
                    // una cookie de acceso obsoleta no debe impedir un nuevo
                    // login/refresh/logout. En el resto, se corta con 401.
                    if (!esEndpointAutenticacion(request)) {
                        responderNoAutorizado(response, "Sesión revocada o expirada.");
                        return;
                    }
                    SecurityContextHolder.clearContext();
                } else {
                    try {
                        UserDetails userDetails = userDetailsService.loadUserByUsername(data.email());

                        // No autenticar cuentas desactivadas: aunque el token siga válido,
                        // un usuario desactivado pierde el acceso de inmediato.
                        if (!userDetails.isEnabled()) {
                            responderNoAutorizado(response, "La cuenta está desactivada.");
                            return;
                        }

                        var auth = new UsernamePasswordAuthenticationToken(
                                userDetails, null, userDetails.getAuthorities()
                        );
                        auth.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                        SecurityContextHolder.getContext().setAuthentication(auth);
                    } catch (org.springframework.security.core.AuthenticationException ex) {
                        responderNoAutorizado(response, "Usuario no encontrado o sesión inválida.");
                        return;
                    }
                }
            }
        }

        chain.doFilter(request, response);
    }

    // ── Cookie HttpOnly primero; Bearer solo para clientes API ─
    private String extraerToken(HttpServletRequest request) {
        String cookie = cookieService.leerAccessToken(request).orElse(null);
        if (StringUtils.hasText(cookie)) return cookie;

        String header = request.getHeader("Authorization");
        if (StringUtils.hasText(header) && header.startsWith("Bearer ")) {
            return header.substring(7);
        }
        return null;
    }

    private static boolean esEndpointAutenticacion(HttpServletRequest request) {
        String path = request.getRequestURI();
        return "/api/v1/auth/login".equals(path)
                || "/api/v1/auth/refresh".equals(path)
                || "/api/v1/auth/logout".equals(path)
                || "/api/v1/auth/csrf".equals(path);
    }

    private void responderNoAutorizado(HttpServletResponse response, String mensaje) throws IOException {
        SecurityContextHolder.clearContext();
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"codigo\":\"NO_AUTORIZADO\",\"mensaje\":\""
                + mensaje.replace("\"", "'") + "\"}");
    }
}
