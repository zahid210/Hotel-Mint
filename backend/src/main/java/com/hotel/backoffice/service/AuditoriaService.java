package com.hotel.backoffice.service;

import com.hotel.backoffice.dto.response.AuditoriaResponseDTO;
import com.hotel.backoffice.entity.Auditoria;
import com.hotel.backoffice.repository.AuditoriaRepository;
import com.hotel.backoffice.util.ClientIpResolver;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuditoriaService {

    private final AuditoriaRepository repo;
    private final ObjectProvider<HttpServletRequest> requestProvider;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void registrar(String accion, String entidad, Object entidadId, String detalles) {
        try {
            String actor = "SISTEMA";
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.isAuthenticated() && !"anonymousUser".equals(auth.getName())) {
                actor = auth.getName();
            }

            String ip = "unknown";
            try {
                HttpServletRequest req = requestProvider.getIfAvailable();
                if (req != null) {
                    ip = ClientIpResolver.getClientIp(req);
                }
            } catch (Exception ignored) {}

            Auditoria audit = Auditoria.builder()
                    .actor(recortar(actor, 150))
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
