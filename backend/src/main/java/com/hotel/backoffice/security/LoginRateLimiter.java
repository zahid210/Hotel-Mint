package com.hotel.backoffice.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Deque;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.TimeUnit;

@Component
public class LoginRateLimiter {

    private static final int MAX_INTENTOS_USUARIO = 5;
    private static final int MAX_INTENTOS_IP      = 20;
    private static final Duration VENTANA         = Duration.ofMinutes(15);

    // Bounded caches with automatic eviction after 15 minutes to prevent memory leaks
    private final Cache<String, Deque<Long>> intentosUsuario = Caffeine.newBuilder()
            .expireAfterWrite(15, TimeUnit.MINUTES)
            .maximumSize(5000)
            .build();

    private final Cache<String, Deque<Long>> intentosIp = Caffeine.newBuilder()
            .expireAfterWrite(15, TimeUnit.MINUTES)
            .maximumSize(5000)
            .build();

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

        long ahora = System.currentTimeMillis();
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
            cola.addLast(System.currentTimeMillis());
            while (cola.size() > maxIntentos) {
                cola.pollFirst();
            }
        }
    }

    private String normalizar(String username) {
        return username == null ? "" : username.toLowerCase().trim();
    }
}
