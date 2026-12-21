package com.hotel.backoffice.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.Deque;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.TimeUnit;

@Component
public class LoginRateLimiter {

    private static final int MAX_INTENTOS_USUARIO = 5;
    private static final int MAX_INTENTOS_IP      = 20;
    private static final int MAX_REFRESH_IP       = 60;
    private static final Duration VENTANA         = Duration.ofMinutes(15);

    private final Clock clock;

    private final Cache<String, Deque<Long>> intentosUsuario = Caffeine.newBuilder()
            .expireAfterWrite(15, TimeUnit.MINUTES)
            .maximumSize(5000)
            .build();

    private final Cache<String, Deque<Long>> intentosIp = Caffeine.newBuilder()
            .expireAfterWrite(15, TimeUnit.MINUTES)
            .maximumSize(5000)
            .build();

    private final Cache<String, Deque<Long>> refreshPorIp = Caffeine.newBuilder()
            .expireAfterWrite(15, TimeUnit.MINUTES)
            .maximumSize(5000)
            .build();

    @Autowired
    public LoginRateLimiter(Clock clock) {
        this.clock = clock;
    }

    public LoginRateLimiter() {
        this(Clock.systemDefaultZone());
    }

    public boolean bloqueado(String username) {
        return estaBloqueado(intentosUsuario, normalizar(username), MAX_INTENTOS_USUARIO);
    }

    public boolean bloqueado(String username, String ip) {
        if (estaBloqueado(intentosUsuario, normalizar(username), MAX_INTENTOS_USUARIO)) {
            return true;
        }
        if (ip != null && !ip.isBlank() && estaBloqueado(intentosIp, ip.trim(), MAX_INTENTOS_IP)) {
            return true;
        }
        return false;
    }

    public boolean refreshBloqueado(String ip) {
        if (ip == null || ip.isBlank()) return false;
        String key = ip.trim();
        if (estaBloqueado(refreshPorIp, key, MAX_REFRESH_IP)) {
            return true;
        }
        registrarEnCache(refreshPorIp, key, MAX_REFRESH_IP);
        return false;
    }

    public void registrarFallo(String username) {
        registrarEnCache(intentosUsuario, normalizar(username), MAX_INTENTOS_USUARIO);
    }

    public void registrarFallo(String username, String ip) {
        registrarFallo(username);
        if (ip != null && !ip.isBlank()) {
            registrarEnCache(intentosIp, ip.trim(), MAX_INTENTOS_IP);
        }
    }

    public void limpiar(String username) {
        if (username != null) {
            intentosUsuario.invalidate(normalizar(username));
        }
    }

    private boolean estaBloqueado(Cache<String, Deque<Long>> cache, String key, int maxIntentos) {
        if (key == null || key.isBlank()) return false;
        Deque<Long> cola = cache.getIfPresent(key);
        if (cola == null) return false;

        long ahora = clock.millis();
        while (!cola.isEmpty() && ahora - cola.peekFirst() > VENTANA.toMillis()) {
            cola.pollFirst();
        }
        if (cola.isEmpty()) {
            cache.invalidate(key);
            return false;
        }
        return cola.size() >= maxIntentos;
    }

    private void registrarEnCache(Cache<String, Deque<Long>> cache, String key, int maxIntentos) {
        if (key == null || key.isBlank()) return;
        Deque<Long> cola = cache.get(key, k -> new ConcurrentLinkedDeque<>());
        if (cola != null) {
            cola.addLast(clock.millis());
            while (cola.size() > maxIntentos) {
                cola.pollFirst();
            }
        }
    }

    private String normalizar(String username) {
        return username == null ? "" : username.toLowerCase().trim();
    }
}
