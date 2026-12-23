package com.hotel.backoffice.service;

import com.hotel.backoffice.dto.request.*;
import com.hotel.backoffice.dto.response.UsuarioResponseDTO;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.realtime.RealtimeEventService;
import com.hotel.backoffice.repository.SesionUsuarioRepository;
import com.hotel.backoffice.repository.UsuarioRepository;
import com.hotel.backoffice.security.PasswordPolicy;
import com.hotel.backoffice.security.SesionCacheService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional
public class UsuarioService {

    private final UsuarioRepository        repo;
    private final SesionUsuarioRepository  sesionRepo;
    private final PasswordEncoder          encoder;
    private final AuditoriaService         auditoriaService;
    private final SesionCacheService       sesionCache;
    private final RealtimeEventService     realtimeEvents;
    private final Clock                    clock;

    private record ResumenSesion(LocalDateTime ultimoAcceso, long sesionesActivas) {}

    // ── Listar (sin contraseñas, con último acceso y sesiones activas) ──
    @Transactional(readOnly = true)
    public List<UsuarioResponseDTO> listar() {
        LocalDateTime ahora = LocalDateTime.now(clock);
        Map<UUID, ResumenSesion> resumenPorUsuario = new HashMap<>();
        for (Object[] fila : sesionRepo.resumenPorUsuario(ahora)) {
            UUID usuarioId = (UUID) fila[0];
            LocalDateTime ultimoAcceso = (LocalDateTime) fila[1];
            long activas = fila[2] == null ? 0L : ((Number) fila[2]).longValue();
            resumenPorUsuario.put(usuarioId, new ResumenSesion(ultimoAcceso, activas));
        }

        return repo.findAll().stream()
                .sorted(Comparator
                        .comparing((Usuario u) -> !Boolean.TRUE.equals(u.getActivo()))
                        .thenComparing(u -> u.getNombre().toLowerCase(Locale.ROOT)))
                .map(u -> {
                    ResumenSesion rs = resumenPorUsuario.get(u.getId());
                    return rs != null
                            ? UsuarioResponseDTO.from(u, rs.ultimoAcceso(), rs.sesionesActivas())
                            : UsuarioResponseDTO.from(u);
                })
                .toList();
    }

    // ── Crear usuario ────────────────────────────────────────
    public UsuarioResponseDTO crear(UsuarioRequestDTO dto) {
        String username = normalizarUsername(dto.username());
        if (repo.findByUsername(username).isPresent()) {
            throw new IllegalArgumentException("El nombre de usuario ya está registrado.");
        }
        PasswordPolicy.validar(dto.password());

        Rol rol = parseRol(dto.rol());

        Usuario nuevo = repo.save(Usuario.builder()
                .nombre(dto.nombre().trim())
                .username(username)
                .password(encoder.encode(dto.password()))
                .rol(rol)
                .activo(true)
                .build());

        auditoriaService.registrar("CREAR_USUARIO", "Usuario", nuevo.getId(),
                "Usuario " + nuevo.getUsername() + " creado con rol " + nuevo.getRol());
        realtimeEvents.publicar("usuarios", "auditorias");

        return UsuarioResponseDTO.from(nuevo);
    }

    // ── Editar datos (sin contraseña) ────────────────────────
    public UsuarioResponseDTO actualizar(UUID id, UsuarioUpdateDTO dto) {
        Usuario u = repo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Usuario no encontrado"));

        Rol rolAnterior = u.getRol();
        String usernameAnterior = u.getUsername();
        boolean activoAnterior = Boolean.TRUE.equals(u.getActivo());

        // Proteger al último administrador activo de quedar desactivado o degradado
        if (rolAnterior == Rol.ADMIN && activoAnterior) {
            boolean desactivando = dto.activo() != null && !dto.activo();
            boolean degradandoRol = dto.rol() != null && parseRol(dto.rol()) != Rol.ADMIN;
            if (desactivando || degradandoRol) {
                long adminsActivos = repo.countByRolAndActivoTrue(Rol.ADMIN);
                if (adminsActivos <= 1) {
                    throw new IllegalStateException("No se puede desactivar o degradar al último administrador activo.");
                }
            }
        }

        // Usuario único (excepto si no cambia)
        if (dto.username() != null) {
            String nuevoUsername = normalizarUsername(dto.username());
            if (!nuevoUsername.equalsIgnoreCase(usernameAnterior)) {
                if (repo.findByUsername(nuevoUsername).isPresent()) {
                    throw new IllegalArgumentException("El nombre de usuario ya está registrado.");
                }
                u.setUsername(nuevoUsername);
            }
        }

        if (dto.nombre() != null)  u.setNombre(dto.nombre().trim());
        if (dto.activo() != null)  u.setActivo(dto.activo());
        if (dto.rol() != null)     u.setRol(parseRol(dto.rol()));

        Usuario guardado = repo.save(u);

        // Revoca sesiones activas si se desactivó la cuenta o cambió usuario/rol
        boolean requiereRevocacion = !Boolean.TRUE.equals(guardado.getActivo())
                || !guardado.getUsername().equalsIgnoreCase(usernameAnterior)
                || guardado.getRol() != rolAnterior;
        if (requiereRevocacion) {
            sesionRepo.revocarTodasPorUsuario(guardado.getId(), LocalDateTime.now(clock));
            sesionCache.invalidarTodas();
        }

        auditoriaService.registrar("ACTUALIZAR_USUARIO", "Usuario", guardado.getId(),
                "Usuario " + guardado.getUsername() + " actualizado: rol=" + guardado.getRol() + ", activo=" + guardado.getActivo());
        realtimeEvents.publicar("usuarios", "auditorias");
        return construirRespuesta(guardado);
    }

    // ── Reset contraseña ─────────────────────────────────────
    public UsuarioResponseDTO resetPassword(UUID id, PasswordDTO dto) {
        Usuario u = repo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Usuario no encontrado"));
        PasswordPolicy.validar(dto.password());
        u.setPassword(encoder.encode(dto.password()));
        Usuario guardado = repo.save(u);
        // Revoca todas las sesiones existentes tras cambio de contraseña
        sesionRepo.revocarTodasPorUsuario(guardado.getId(), LocalDateTime.now(clock));
        sesionCache.invalidarTodas();
        auditoriaService.registrar("RESET_PASSWORD", "Usuario", guardado.getId(),
                "Contraseña restablecida y sesiones revocadas para usuario " + guardado.getUsername());
        realtimeEvents.publicar("usuarios", "auditorias");
        return construirRespuesta(guardado);
    }

    // ── Cerrar todas las sesiones activas de un usuario ──────
    public int cerrarSesiones(UUID id) {
        Usuario u = repo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Usuario no encontrado"));
        int revocadas = sesionRepo.revocarTodasPorUsuario(u.getId(), LocalDateTime.now(clock));
        sesionCache.invalidarTodas();
        auditoriaService.registrar("CERRAR_SESIONES", "Usuario", u.getId(),
                "Sesiones activas cerradas manualmente para " + u.getUsername()
                        + " (" + revocadas + " revocada" + (revocadas == 1 ? "" : "s") + ")");
        realtimeEvents.publicar("usuarios", "auditorias");
        return revocadas;
    }

    private UsuarioResponseDTO construirRespuesta(Usuario u) {
        List<Object[]> filas = sesionRepo.resumenDeUsuario(u.getId(), LocalDateTime.now(clock));
        if (filas.isEmpty() || filas.get(0) == null) {
            return UsuarioResponseDTO.from(u);
        }
        Object[] fila = filas.get(0);
        LocalDateTime ultimoAcceso = (LocalDateTime) fila[0];
        long activas = fila[1] == null ? 0L : ((Number) fila[1]).longValue();
        return UsuarioResponseDTO.from(u, ultimoAcceso, activas);
    }

    private static String normalizarUsername(String username) {
        return username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
    }

    private Rol parseRol(String valor) {
        if (valor == null || valor.isBlank()) return Rol.RECEPCIONISTA;
        try {
            return Rol.valueOf(valor.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(
                    "Rol inválido: debe ser ADMIN, RECEPCIONISTA o LIMPIEZA.");
        }
    }
}
