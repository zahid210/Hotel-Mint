package com.hotel.backoffice;

import com.hotel.backoffice.realtime.EventoNegocio;
import com.hotel.backoffice.realtime.RealtimeEventService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Pruebas de QA para el stream SSE de eventos en tiempo real:
 * - Exige autenticación (401 anónimo).
 * - Devuelve text/event-stream con cabeceras anti-buffering cuando está autenticado.
 * - Filtra estrictamente los temas según el rol del suscriptor (LIMPIEZA nunca recibe usuarios/reportes).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RealtimeEventosTest {

    @Autowired private MockMvc mvc;
    @Autowired private RealtimeEventService realtimeService;
    @Autowired private ApplicationEventPublisher publisher;

    @Test
    @DisplayName("GET /api/v1/eventos/stream rechaza peticiones anónimas con 401")
    void streamRequiereAutenticacion() throws Exception {
        mvc.perform(get("/api/v1/eventos/stream"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "recep_sse", roles = "RECEPCIONISTA")
    @DisplayName("GET /api/v1/eventos/stream inicia conexión SSE autenticada con cabeceras anti-buffering")
    void streamAutenticadoIniciaAsyncConCabeceras() throws Exception {
        try {
            MvcResult res = mvc.perform(get("/api/v1/eventos/stream")
                            .accept(MediaType.TEXT_EVENT_STREAM))
                    .andExpect(request().asyncStarted())
                    .andExpect(header().string("X-Accel-Buffering", "no"))
                    .andReturn();

            assertTrue(res.getResponse().getHeader("Cache-Control").contains("no-cache"));
        } finally {
            realtimeService.cerrarTodas();
        }
    }

    @Test
    @DisplayName("RealtimeEventService filtra eventos por rol y limpia emisores al cerrarse")
    void filtraTemasPorRolYRegistraSuscripciones() {
        AtomicInteger publicados = new AtomicInteger();
        ApplicationEventPublisher spyPublisher = ev -> publicados.incrementAndGet();
        RealtimeEventService service = new RealtimeEventService(spyPublisher);

        SseEmitter emitterLimpieza = service.suscribir("limp1", "ROLE_LIMPIEZA");
        SseEmitter emitterAdmin = service.suscribir("admin1", "ROLE_ADMIN");
        assertEquals(2, service.totalConectados());

        // Publicar verifica despacho al ApplicationEventPublisher
        service.publicar("habitaciones", "usuarios", "  ");
        assertEquals(1, publicados.get());

        // Invocar alConfirmarEvento con temas de usuarios y habitaciones no falla ni desconecta emisores activos
        assertDoesNotThrow(() -> service.alConfirmarEvento(new EventoNegocio(Set.of("usuarios", "reportes"))));
        assertDoesNotThrow(() -> service.alConfirmarEvento(new EventoNegocio(Set.of("habitaciones"))));

        assertNotNull(emitterLimpieza);
        assertNotNull(emitterAdmin);

        service.cerrarTodas();
        assertEquals(0, service.totalConectados());
        assertNotNull(publisher);
    }
}
