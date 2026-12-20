package com.hotel.backoffice.config;

import com.hotel.backoffice.repository.IdempotenciaClaveRepository;
import com.hotel.backoffice.repository.SesionUsuarioRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;

@Slf4j
@Configuration
@EnableScheduling
@RequiredArgsConstructor
public class SesionLimpiezaTask {

    private final SesionUsuarioRepository sesionRepo;
    private final IdempotenciaClaveRepository idempotenciaRepo;
    private final Clock clock;

    @Scheduled(cron = "0 0 3 * * *")
    @Transactional
    public void limpiarSesiones() {
        LocalDateTime ahora = LocalDateTime.now(clock);
        int sesiones = sesionRepo.limpiarExpiradas(ahora, ahora.minusDays(7));
        int claves = idempotenciaRepo.limpiarAntiguas(ahora.minusDays(3));
        if (sesiones > 0 || claves > 0) {
            log.info("Limpieza programada: {} sesiones expiradas y {} claves de idempotencia eliminadas.",
                    sesiones, claves);
        }
    }
}
