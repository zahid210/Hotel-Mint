package com.hotel.backoffice.service;

import com.hotel.backoffice.dto.request.*;
import com.hotel.backoffice.dto.response.AuthResponseDTO;
import com.hotel.backoffice.entity.SesionUsuario;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.exception.*;
import com.hotel.backoffice.realtime.RealtimeEventService;
import com.hotel.backoffice.repository.SesionUsuarioRepository;
import com.hotel.backoffice.repository.UsuarioRepository;
import com.hotel.backoffice.security.JwtTokenProvider;
import com.hotel.backoffice.security.LoginRateLimiter;
import com.hotel.backoffice.security.PasswordPolicy;
import com.hotel.backoffice.security.SesionCacheService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.*;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional
public class AuthService {

    private final UsuarioRepository        repo;
    private final SesionUsuarioRepository  sesionRepo;
    private final PasswordEncoder          encoder;
    private final JwtTokenProvider         tokenProvider;
    private final AuthenticationManager    authManager;
    private final LoginRateLimiter         rateLimiter;
    private final AuditoriaService         auditoriaService;
    private final SesionCacheService       sesionCache;
    private final RealtimeEventService     realtimeEvents;
    private final Clock                    clock;

    public record LoginResult(AuthResponseDTO usuario, String accessToken, String refreshToken) {}

    // ── LOGIN ────────────────────────────────────────────────
    public LoginResult login(LoginRequestDTO dto, String ip, String userAgent) {
        String username = normalizarUsername(dto.username());
        if (rateLimiter.bloqueado(username, ip)) {
            auditoriaService.registrarEventoSeguridad(username, null,
                    "LOGIN_BLOQUEADO", "SesionUsuario", null,
                    "Acceso bloqueado temporalmente por exceso de intentos fallidos.");
            throw new ThrottledException(
                    "Demasiados intentos fallidos. Intente nuevamente en 15 minutos."
            );
        }

        try {
            authManager.authenticate(
                    new UsernamePasswordAuthenticationToken(username, dto.password())
            );
        } catch (AuthenticationException e) {
            rateLimiter.registrarFallo(username, ip);
            auditoriaService.registrarEventoSeguridad(username, null,
                    "LOGIN_FALLIDO", "SesionUsuario", null,
                    "Intento de inicio de sesión con credenciales inválidas.");
            throw new BadCredentialsException("Usuario o contraseña incorrectos.");
        }

        rateLimiter.limpiar(username);

        Usuario usuario = repo.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("Usuario no encontrado"));

        LocalDateTime ahora = LocalDateTime.now(clock);
        UUID refreshJti = UUID.randomUUID();
        SesionUsuario sesion = sesionRepo.save(SesionUsuario.builder()
                .usuario(usuario)
                .refreshJti(refreshJti)
                .createdAt(ahora)
                .expiresAt(ahora.plusNanos(tokenProvider.getRefreshExpirationMs() * 1_000_000))
                .lastUsedAt(ahora)
                .ip(recortar(ip, 45))
                .userAgent(recortar(userAgent, 255))
                .build());

        auditoriaService.registrarEventoSeguridad(usuario.getUsername(), usuario.getId(),
                "LOGIN_EXITOSO", "SesionUsuario", sesion.getId(),
                "Inicio de sesión correcto (" + usuario.getRol() + ").");

        realtimeEvents.publicar("usuarios", "auditorias");

        return emitirTokens(usuario, sesion, refreshJti);
    }

    // ── REFRESH (rotación de token con detección de reuso) ───
    @Transactional(noRollbackFor = BadCredentialsException.class)
    public LoginResult refresh(String refreshToken, String ip, String userAgent) {
        if (rateLimiter.refreshBloqueado(ip)) {
            throw new ThrottledException(
                    "Demasiadas solicitudes de renovación de sesión. Espere unos minutos."
            );
        }

        JwtTokenProvider.RefreshTokenData data =
                tokenProvider.validarRefreshToken(refreshToken);
        if (data == null) {
            throw new BadCredentialsException("Sesión expirada o inválida. Inicie sesión nuevamente.");
        }

        SesionUsuario sesion = sesionRepo.findWithLockById(data.sessionId())
                .orElseThrow(() -> new BadCredentialsException("Sesión no encontrada."));

        LocalDateTime ahora = LocalDateTime.now(clock);
        if (!sesion.estaActiva(ahora)
                || !sesion.getUsuario().getUsername().equalsIgnoreCase(data.username())) {
            sesionCache.invalidar(sesion.getId());
            throw new BadCredentialsException("Sesión expirada o revocada. Inicie sesión nuevamente.");
        }

        // Detección de robo/reuso (RFC 9700)
        if (!Objects.equals(sesion.getRefreshJti(), data.jti())) {
            sesion.setRevokedAt(ahora);
            sesionRepo.save(sesion);
            sesionCache.invalidar(sesion.getId());
            auditoriaService.registrarEventoSeguridad(
                    sesion.getUsuario().getUsername(), sesion.getUsuario().getId(),
                    "REUSO_REFRESH_TOKEN", "SesionUsuario", sesion.getId(),
                    "Reutilización detectada de refresh token para " + sesion.getUsuario().getUsername()
                            + "; sesión revocada.");
            throw new BadCredentialsException("Sesión expirada o revocada. Inicie sesión nuevamente.");
        }

        Usuario usuario = sesion.getUsuario();
        if (!Boolean.TRUE.equals(usuario.getActivo())) {
            sesion.setRevokedAt(ahora);
            sesionRepo.save(sesion);
            sesionCache.invalidar(sesion.getId());
            throw new BadCredentialsException("La cuenta está desactivada.");
        }

        UUID nuevoJti = UUID.randomUUID();
        sesion.setRefreshJti(nuevoJti);
        sesion.setExpiresAt(ahora.plusNanos(tokenProvider.getRefreshExpirationMs() * 1_000_000));
        sesion.setLastUsedAt(ahora);
        sesion.setIp(recortar(ip, 45));
        sesion.setUserAgent(recortar(userAgent, 255));
        sesionRepo.save(sesion);
        sesionCache.invalidar(sesion.getId());

        return emitirTokens(usuario, sesion, nuevoJti);
    }

    // ── LOGOUT (revoca la sesión en servidor) ─────────────────
    public void logout(String token) {
        if (token == null || token.isBlank()) return;

        UUID sessionId = null;
        JwtTokenProvider.AccessTokenData access = tokenProvider.validarAccessToken(token);
        if (access != null) {
            sessionId = access.sessionId();
        } else {
            JwtTokenProvider.RefreshTokenData refresh = tokenProvider.validarRefreshToken(token);
            if (refresh != null) sessionId = refresh.sessionId();
        }
        if (sessionId == null) return;

        final UUID sid = sessionId;
        sesionRepo.findWithUsuarioById(sid).ifPresent(sesion -> {
            if (sesion.getRevokedAt() == null) {
                sesion.setRevokedAt(LocalDateTime.now(clock));
                sesionRepo.save(sesion);
                auditoriaService.registrarEventoSeguridad(
                        sesion.getUsuario().getUsername(), sesion.getUsuario().getId(),
                        "LOGOUT", "SesionUsuario", sesion.getId(),
                        "Cierre de sesión registrado.");
                realtimeEvents.publicar("usuarios", "auditorias");
            }
        });
        sesionCache.invalidar(sid);
    }

    // ── REGISTER (solo ADMIN) ─────────────────────────────────
    public AuthResponseDTO register(RegisterRequestDTO dto) {
        String username = normalizarUsername(dto.username());
        if (repo.findByUsername(username).isPresent()) {
            throw new IllegalArgumentException("El nombre de usuario ya está registrado.");
        }
        PasswordPolicy.validar(dto.password());

        Rol rol;
        if (dto.rol() == null || dto.rol().isBlank()) {
            rol = Rol.RECEPCIONISTA;
        } else {
            try {
                rol = Rol.valueOf(dto.rol().trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException(
                        "Rol inválido: debe ser ADMIN, RECEPCIONISTA o LIMPIEZA."
                );
            }
        }

        Usuario nuevo = repo.save(Usuario.builder()
                .nombre(dto.nombre().trim())
                .username(username)
                .password(encoder.encode(dto.password()))
                .rol(rol)
                .activo(true)
                .build());

        auditoriaService.registrar("CREAR_USUARIO", "Usuario", nuevo.getId(),
                "Usuario " + nuevo.getUsername() + " registrado con rol " + nuevo.getRol());

        realtimeEvents.publicar("usuarios", "auditorias");

        return new AuthResponseDTO(nuevo.getUsername(), nuevo.getNombre(), nuevo.getRol().name());
    }

    private LoginResult emitirTokens(Usuario usuario, SesionUsuario sesion, UUID refreshJti) {
        String access = tokenProvider.generarAccessToken(
                usuario.getUsername(), usuario.getRol().name(), usuario.getNombre(), sesion.getId());
        String refresh = tokenProvider.generarRefreshToken(
                usuario.getUsername(), sesion.getId(), refreshJti);
        return new LoginResult(
                new AuthResponseDTO(usuario.getUsername(), usuario.getNombre(), usuario.getRol().name()),
                access,
                refresh
        );
    }

    private static String normalizarUsername(String username) {
        return username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
    }

    private static String recortar(String valor, int max) {
        if (valor == null || valor.isBlank()) return null;
        return valor.length() <= max ? valor : valor.substring(0, max);
    }
}
