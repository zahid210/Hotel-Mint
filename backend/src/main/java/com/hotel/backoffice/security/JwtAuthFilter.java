package com.hotel.backoffice.security;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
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

    private final JwtTokenProvider   tokenProvider;
    private final AuthCookieService  cookieService;
    private final SesionCacheService sesionCache;
    private final Clock              clock;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain chain)
            throws ServletException, IOException {

        String token = extraerToken(request);

        if (StringUtils.hasText(token)) {
            JwtTokenProvider.AccessTokenData data = tokenProvider.validarAccessToken(token);

            if (data != null) {
                SesionCacheService.SessionSnapshot sesion = sesionCache.obtener(data.sessionId());
                boolean sesionValida = sesion != null
                        && sesion.estaActiva(LocalDateTime.now(clock))
                        && sesion.username().equalsIgnoreCase(data.username());

                if (!sesionValida) {
                    if (!esEndpointAutenticacion(request)) {
                        responderNoAutorizado(response, "Sesión revocada o expirada.");
                        return;
                    }
                    SecurityContextHolder.clearContext();
                } else if (!sesion.activo()) {
                    if (!esEndpointAutenticacion(request)) {
                        responderNoAutorizado(response, "La cuenta está desactivada.");
                        return;
                    }
                    SecurityContextHolder.clearContext();
                } else {
                    UserPrincipal principal = new UserPrincipal(
                            sesion.usuarioId(),
                            sesion.username(),
                            sesion.nombre(),
                            sesion.rol(),
                            sesion.sessionId()
                    );

                    var auth = new UsernamePasswordAuthenticationToken(
                            principal, null, principal.getAuthorities()
                    );
                    auth.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(auth);
                }
            }
        }

        chain.doFilter(request, response);
    }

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
