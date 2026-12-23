package com.hotel.backoffice.config;

import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.caffeine.CaffeineCache;
import org.springframework.cache.support.SimpleCacheManager;
import org.springframework.cache.transaction.TransactionAwareCacheManagerProxy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;
import java.util.List;

/**
 * Gestor de caché en memoria (Caffeine) sincronizado con transacciones JDBC.
 *
 * <p>Envuelve el manager en {@link TransactionAwareCacheManagerProxy} para que
 * las escrituras y evicciones se apliquen tras {@code AFTER_COMMIT}, evitando
 * datos sucios ante rollbacks o lecturas obsoletas bajo concurrencia.</p>
 */
@Configuration
@EnableCaching
public class CacheConfig {

    public static final String CACHE_MENU                  = "menu";
    public static final String CACHE_TIPOS_HABITACION      = "tipos_habitacion";
    public static final String CACHE_HABITACIONES          = "habitaciones";
    public static final String CACHE_HABITACIONES_TIPO     = "habitaciones_tipo_count";
    public static final String CACHE_REPORTES              = "reportes";
    public static final String CACHE_RESERVAS_STATS        = "reservas_stats";
    public static final String CACHE_PEDIDOS_STATS         = "pedidos_stats";
    public static final String CACHE_SESIONES_ACTIVAS      = "sesiones_activas";

    @Bean
    public CacheManager cacheManager() {
        SimpleCacheManager delegate = new SimpleCacheManager();
        delegate.setCaches(List.of(
                construir(CACHE_MENU,              Duration.ofMinutes(10), 10),
                construir(CACHE_TIPOS_HABITACION,  Duration.ofMinutes(10), 20),
                construir(CACHE_HABITACIONES,      Duration.ofMinutes(2),  10),
                construir(CACHE_HABITACIONES_TIPO, Duration.ofMinutes(30), 5),
                construir(CACHE_REPORTES,          Duration.ofMinutes(5),  100),
                construir(CACHE_RESERVAS_STATS,    Duration.ofSeconds(60), 5),
                construir(CACHE_PEDIDOS_STATS,     Duration.ofSeconds(60), 5),
                construir(CACHE_SESIONES_ACTIVAS,  Duration.ofSeconds(30), 500)
        ));
        delegate.initializeCaches();
        return new TransactionAwareCacheManagerProxy(delegate);
    }

    private static CaffeineCache construir(String nombre, Duration ttl, long maxSize) {
        return new CaffeineCache(
                nombre,
                Caffeine.newBuilder()
                        .expireAfterWrite(ttl)
                        .maximumSize(maxSize)
                        .recordStats()
                        .build()
        );
    }
}
