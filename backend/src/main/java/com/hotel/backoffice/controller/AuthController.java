package com.hotel.backoffice.controller;

import com.hotel.backoffice.dto.request.*;
import com.hotel.backoffice.dto.response.AuthResponseDTO;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.repository.UsuarioRepository;
import com.hotel.backoffice.security.AuthCookieService;
import com.hotel.backoffice.security.UserPrincipal;
import com.hotel.backoffice.service.AuthService;
import com.hotel.backoffice.util.ClientIpResolver;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService        authService;
    private final UsuarioRepository  usuarioRepo;
    private final AuthCookieService  cookieService;

    @Value("${app.security.trust-proxy-headers:false}")
    private boolean trustProxyHeaders;

    public record MeResponse(String username, String nombre, String rol) {}

    @PostMapping("/login")
    public AuthResponseDTO login(@Valid @RequestBody LoginRequestDTO dto,
                                 HttpServletRequest request,
                                 HttpServletResponse response) {
        var resultado = authService.login(
                dto,
                ClientIpResolver.getClientIp(request, trustProxyHeaders),
                request.getHeader("User-Agent")
        );
        cookieService.escribirCookies(response, resultado.accessToken(), resultado.refreshToken());
        return resultado.usuario();
    }

    @PostMapping("/refresh")
    public AuthResponseDTO refresh(
            @CookieValue(value = AuthCookieService.REFRESH_COOKIE, required = false) String refreshToken,
            HttpServletRequest request,
            HttpServletResponse response) {
        if (!StringUtils.hasText(refreshToken)) {
            throw new BadCredentialsException("Sesión expirada. Inicie sesión nuevamente.");
        }
        var resultado = authService.refresh(
                refreshToken,
                ClientIpResolver.getClientIp(request, trustProxyHeaders),
                request.getHeader("User-Agent")
        );
        cookieService.escribirCookies(response, resultado.accessToken(), resultado.refreshToken());
        return resultado.usuario();
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(
            @CookieValue(value = AuthCookieService.REFRESH_COOKIE, required = false) String refreshToken,
            @CookieValue(value = AuthCookieService.ACCESS_COOKIE, required = false) String accessToken,
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            HttpServletResponse response) {
        String token = StringUtils.hasText(refreshToken) ? refreshToken : accessToken;
        if (!StringUtils.hasText(token) && StringUtils.hasText(authHeader) && authHeader.startsWith("Bearer ")) {
            token = authHeader.substring(7);
        }
        authService.logout(token);
        cookieService.limpiarCookies(response);
    }

    @GetMapping("/csrf")
    public ResponseEntity<Void> csrf(CsrfToken csrfToken) {
        csrfToken.getToken();
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/register")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponseDTO register(@Valid @RequestBody RegisterRequestDTO dto) {
        return authService.register(dto);
    }

    @GetMapping("/me")
    public MeResponse me(Authentication auth) {
        if (auth.getPrincipal() instanceof UserPrincipal principal) {
            return new MeResponse(principal.username(), principal.nombre(), principal.rol().name());
        }
        Usuario u = usuarioRepo.findByUsername(auth.getName())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Usuario no encontrado: " + auth.getName()));
        return new MeResponse(u.getUsername(), u.getNombre(), u.getRol().name());
    }
}
