package com.hotel.backoffice.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import com.hotel.backoffice.repository.SesionUsuarioRepository;
import lombok.RequiredArgsConstructor;

import java.time.Clock;
import java.time.LocalDateTime;

@Configuration
@EnableScheduling
@RequiredArgsConstructor
public class SesionLimpiezaTask {

    private final SesionUsuarioRepository sesionRepo;
    private final Clock clock;

    @Scheduled(cron = "0 0 3 * * *")
    @org.springframework.transaction.annotation.Transactional
    public void limpiarSesiones() {
        LocalDateTime ahora = LocalDateTime.now(clock);
        sesionRepo.limpiarExpiradas(ahora, ahora.minusDays(7));
    }
}
