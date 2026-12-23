package com.hotel.backoffice.realtime;

import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Servicio de notificaciones en tiempo real vía Server-Sent Events (SSE).
 *
 * - Publica los eventos únicamente tras confirmar la transacción (AFTER_COMMIT),
 *   garantizando que los clientes siempre lean datos ya persistidos y sin caché obsoleta.
 * - Filtra los temas según el rol del suscriptor (cero fuga de información).
 * - Envía heartbeats periódicos para mantener viva la conexión a través de proxies.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class RealtimeEventService {

    private static final int MAX_POR_USUARIO = 10;
    private static final int MAX_GLOBAL      = 200;

    private static final Map<String, Set<String>> TEMAS_POR_ROL = Map.of(
            "LIMPIEZA", Set.of("habitaciones"),
            "RECEPCIONISTA", Set.of("habitaciones", "reservas", "pagos", "pedidos", "menu"),
            "ADMIN", Set.of("habitaciones", "reservas", "pagos", "pedidos", "menu", "usuarios", "reportes", "auditorias")
    );

    private record Suscripcion(SseEmitter emitter, String username, String rol, Instant creadaEn) {}

    private final ApplicationEventPublisher eventPublisher;
    private final CopyOnWriteArrayList<Suscripcion> suscripciones = new CopyOnWriteArrayList<>();

    public SseEmitter suscribir(String username, String rol) {
        String rolNorm = normalizarRol(rol);
        String userNorm = username == null ? "anon" : username.trim().toLowerCase(Locale.ROOT);

        aplicarLimites(userNorm);

        SseEmitter emitter = new SseEmitter(0L);
        Suscripcion sub = new Suscripcion(emitter, userNorm, rolNorm, Instant.now());
        suscripciones.add(sub);

        Runnable limpiar = () -> suscripciones.remove(sub);
        emitter.onCompletion(limpiar);
        emitter.onTimeout(() -> {
            limpiar.run();
            emitter.complete();
        });
        emitter.onError(ex -> limpiar.run());

        try {
            emitter.send(SseEmitter.event()
                    .name("conectado")
                    .reconnectTime(3000)
                    .data("ok"));
        } catch (IOException | IllegalStateException e) {
            suscripciones.remove(sub);
            emitter.complete();
        }
        return emitter;
    }

    public void publicar(String... temas) {
        if (temas == null || temas.length == 0) return;
        Set<String> conjunto = new LinkedHashSet<>();
        for (String t : temas) {
            if (t != null && !t.isBlank()) conjunto.add(t.trim().toLowerCase(Locale.ROOT));
        }
        if (conjunto.isEmpty()) return;
        eventPublisher.publishEvent(new EventoNegocio(Set.copyOf(conjunto)));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void alConfirmarEvento(EventoNegocio evento) {
        if (suscripciones.isEmpty() || evento.temas().isEmpty()) return;

        for (Suscripcion sub : suscripciones) {
            Set<String> permitidos = TEMAS_POR_ROL.getOrDefault(sub.rol(), Set.of());
            List<String> relevantes = evento.temas().stream()
                    .filter(permitidos::contains)
                    .toList();
            if (relevantes.isEmpty()) continue;

            try {
                sub.emitter().send(SseEmitter.event()
                        .name("cambio")
                        .data(Map.of("temas", relevantes)));
            } catch (IOException | IllegalStateException e) {
                suscripciones.remove(sub);
            }
        }
    }

    @Scheduled(fixedRate = 25_000)
    public void enviarHeartbeat() {
        if (suscripciones.isEmpty()) return;
        for (Suscripcion sub : suscripciones) {
            try {
                sub.emitter().send(SseEmitter.event().comment("ping"));
            } catch (IOException | IllegalStateException e) {
                suscripciones.remove(sub);
            }
        }
    }

    public int totalConectados() {
        return suscripciones.size();
    }

    @PreDestroy
    public void cerrarTodas() {
        for (Suscripcion sub : suscripciones) {
            try {
                sub.emitter().complete();
            } catch (Exception ignored) {}
        }
        suscripciones.clear();
    }

    private void aplicarLimites(String username) {
        List<Suscripcion> delUsuario = suscripciones.stream()
                .filter(s -> s.username().equals(username))
                .sorted(Comparator.comparing(Suscripcion::creadaEn))
                .toList();
        int excesoUsuario = delUsuario.size() - MAX_POR_USUARIO + 1;
        for (int i = 0; i < excesoUsuario && i < delUsuario.size(); i++) {
            desconectar(delUsuario.get(i));
        }

        while (suscripciones.size() >= MAX_GLOBAL) {
            Suscripcion masAntigua = suscripciones.stream()
                    .min(Comparator.comparing(Suscripcion::creadaEn))
                    .orElse(null);
            if (masAntigua == null) break;
            desconectar(masAntigua);
        }
    }

    private void desconectar(Suscripcion sub) {
        suscripciones.remove(sub);
        try {
            sub.emitter().complete();
        } catch (Exception ignored) {}
    }

    private static String normalizarRol(String rol) {
        if (rol == null) return "";
        String upper = rol.trim().toUpperCase(Locale.ROOT);
        return upper.startsWith("ROLE_") ? upper.substring(5) : upper;
    }
}
