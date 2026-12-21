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

import java.util.Locale;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuditoriaService {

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
        String ent = entidad == null ? "" : entidad.trim().toLowerCase(Locale.ROOT);
        String acc = accion == null ? "" : accion.trim().toLowerCase(Locale.ROOT);
        String texto = normalizarBusqueda(q);
        if (ent.isEmpty() && acc.isEmpty() && texto.isEmpty()) {
            return repo.findAllByOrderByCreatedAtDesc(pageable).map(AuditoriaResponseDTO::from);
        }
        return repo.buscar(ent, acc, texto, pageable).map(AuditoriaResponseDTO::from);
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
