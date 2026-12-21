package com.hotel.backoffice.service;

import com.hotel.backoffice.dto.request.*;
import com.hotel.backoffice.dto.response.UsuarioResponseDTO;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.exception.ResourceNotFoundException;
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
import java.util.List;
import java.util.Locale;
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
    private final Clock                    clock;

    // ── Listar (sin contraseñas) ─────────────────────────────
    @Transactional(readOnly = true)
    public List<UsuarioResponseDTO> listar() {
        return repo.findAll().stream()
                .map(UsuarioResponseDTO::from)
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
        return UsuarioResponseDTO.from(guardado);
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
        return UsuarioResponseDTO.from(guardado);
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
