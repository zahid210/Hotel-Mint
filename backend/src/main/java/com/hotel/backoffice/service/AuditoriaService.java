package com.hotel.backoffice.service;

import com.hotel.backoffice.dto.response.AuditoriaResponseDTO;
import com.hotel.backoffice.entity.Auditoria;
import com.hotel.backoffice.repository.AuditoriaRepository;
import com.hotel.backoffice.security.UserPrincipal;
import com.hotel.backoffice.util.ClientIpResolver;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuditoriaService {

    private static final List<String> SIN_ACCIONES = List.of("__none__");

    private static final Map<String, List<String>> ACCIONES_POR_CATEGORIA = Map.of(
            "SEGURIDAD", List.of(
                    "login_fallido", "login_bloqueado", "reuso_refresh_token",
                    "reset_password", "cerrar_sesiones", "login_exitoso", "logout"
            ),
            "CAJA", List.of(
                    "registro_pago", "crear_pedido", "cambio_estado_pedido",
                    "extender_reserva", "cambiar_habitacion",
                    "actualizar_tipo_habitacion", "actualizar_habitacion"
            ),
            "CANCELACIONES", List.of(
                    "cancelar", "eliminar_habitacion", "eliminar_tipo_habitacion",
                    "eliminar_menu_item", "desactivar_menu_item"
            )
    );

    private final AuditoriaRepository repo;
    private final ObjectProvider<HttpServletRequest> requestProvider;

    @Value("${app.security.trust-proxy-headers:false}")
    private boolean trustProxyHeaders;

    /**
     * Participa en la transacción de negocio (REQUIRED) para garantizar
     * atomicidad: si la operación hace rollback no quedan falsos positivos
     * y no se solicita una segunda conexión concurrente al pool HikariCP.
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public void registrar(String accion, String entidad, Object entidadId, String detalles) {
        persistir(null, null, accion, entidad, entidadId, detalles);
    }

    /**
     * Transacción independiente (REQUIRES_NEW) reservada exclusivamente para
     * eventos de seguridad que deben persistir incluso si la operación falla
     * (p. ej. intentos de login fallidos, bloqueos por rate limit o reuso de refresh token).
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void registrarEventoSeguridad(String actorExplicito, UUID usuarioId,
                                         String accion, String entidad, Object entidadId, String detalles) {
        persistir(actorExplicito, usuarioId, accion, entidad, entidadId, detalles);
    }

    private void persistir(String actorExplicito, UUID usuarioIdExplicito,
                           String accion, String entidad, Object entidadId, String detalles) {
        try {
            String actor = actorExplicito;
            UUID usuarioId = usuarioIdExplicito;
            if (actor == null || actor.isBlank()) {
                actor = "SISTEMA";
                Authentication auth = SecurityContextHolder.getContext().getAuthentication();
                if (auth != null && auth.isAuthenticated() && !"anonymousUser".equals(auth.getName())) {
                    actor = auth.getName();
                    if (usuarioId == null && auth.getPrincipal() instanceof UserPrincipal principal) {
                        usuarioId = principal.id();
                    }
                }
            }

            String ip = "unknown";
            try {
                HttpServletRequest req = requestProvider.getIfAvailable();
                if (req != null) {
                    ip = ClientIpResolver.getClientIp(req, trustProxyHeaders);
                }
            } catch (Exception ignored) {}

            Auditoria audit = Auditoria.builder()
                    .actor(recortar(actor, 150))
                    .usuarioId(usuarioId)
                    .accion(recortar(accion, 50))
                    .entidad(recortar(entidad, 50))
                    .entidadId(entidadId != null ? recortar(entidadId.toString(), 50) : null)
                    .detalles(detalles)
                    .ip(recortar(ip, 45))
                    .build();

            repo.save(audit);
            log.info("AUDIT: [actor={}, accion={}, entidad={}, id={}, ip={}] {}",
                    actor, accion, entidad, entidadId, ip, detalles);
        } catch (Exception e) {
            log.error("Error al registrar auditoría: {}", e.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public Page<AuditoriaResponseDTO> listar(String entidad, String accion, String q, Pageable pageable) {
        return listar(entidad, accion, null, q, null, null, pageable);
    }

    @Transactional(readOnly = true)
    public Page<AuditoriaResponseDTO> listar(
            String entidad,
            String accion,
            String categoria,
            String q,
            LocalDate desde,
            LocalDate hasta,
            Pageable pageable
    ) {
        if (desde != null && hasta != null && desde.isAfter(hasta)) {
            throw new IllegalArgumentException("La fecha de inicio no puede ser posterior a la fecha de fin.");
        }

        String ent = entidad == null ? "" : entidad.trim().toLowerCase(Locale.ROOT);
        String acc = accion == null ? "" : accion.trim().toLowerCase(Locale.ROOT);
        String texto = normalizarBusqueda(q);
        String cat = categoria == null ? "" : categoria.trim().toUpperCase(Locale.ROOT);

        List<String> accionesCategoria = cat.isEmpty()
                ? SIN_ACCIONES
                : ACCIONES_POR_CATEGORIA.getOrDefault(cat, SIN_ACCIONES);
        boolean filtrarAcciones = !cat.isEmpty() && ACCIONES_POR_CATEGORIA.containsKey(cat);

        LocalDateTime desdeDt = desde != null ? desde.atStartOfDay() : null;
        LocalDateTime hastaExclusivo = hasta != null ? hasta.plusDays(1).atStartOfDay() : null;

        if (ent.isEmpty() && acc.isEmpty() && !filtrarAcciones && texto.isEmpty()
                && desdeDt == null && hastaExclusivo == null) {
            return repo.findAllByOrderByCreatedAtDesc(pageable).map(AuditoriaResponseDTO::from);
        }

        return repo.buscar(ent, acc, filtrarAcciones, accionesCategoria, texto, desdeDt, hastaExclusivo, pageable)
                .map(AuditoriaResponseDTO::from);
    }

    private static String normalizarBusqueda(String q) {
        if (q == null || q.isBlank()) return "";
        String escapado = q.trim().toLowerCase(Locale.ROOT)
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
        return "%" + escapado + "%";
    }

    private static String recortar(String valor, int max) {
        if (valor == null) return null;
        return valor.length() <= max ? valor : valor.substring(0, max);
    }
}
