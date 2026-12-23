package com.hotel.backoffice;

import com.hotel.backoffice.entity.*;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.Huesped.TipoDocumento;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.HuespedRepository;
import com.hotel.backoffice.repository.ReservaRepository;
import com.hotel.backoffice.repository.TipoHabitacionRepository;
import com.hotel.backoffice.repository.UsuarioRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifica la paginación server-side y los filtros añadidos en P2-03:
 * tamaño acotado, filtro múltiple de estados, búsqueda y estadísticas.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PaginacionBusquedaTest {

    @Autowired private MockMvc mvc;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private TipoHabitacionRepository tipoRepo;
    @Autowired private HuespedRepository huespedRepo;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private ReservaRepository reservaRepo;

    private String sufijo;
    private static final java.util.concurrent.atomic.AtomicInteger SEQ =
            new java.util.concurrent.atomic.AtomicInteger();

    @BeforeEach
    void prepararReservas() {
        sufijo = "p" + SEQ.incrementAndGet() + (System.nanoTime() % 1000L);

        Usuario usuario = usuarioRepo.save(Usuario.builder()
                .nombre("Paginación Test")
                .username("user_" + sufijo)
                .password("$2a$12$abcdefghijklmnopqrstuv")
                .rol(Usuario.Rol.ADMIN)
                .activo(true)
                .build());

        TipoHabitacion tipo = tipoRepo.findByNombreIgnoreCase("Simple")
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre("Simple").capacidad(2).precioBase(BigDecimal.valueOf(100)).build()));

        for (int i = 0; i < 3; i++) {
            Habitacion hab = habitacionRepo.save(Habitacion.builder()
                    .numero(sufijo + i)
                    .piso(1)
                    .tipoHabitacion(tipo)
                    .estado(EstadoHabitacion.LIBRE)
                    .build());

            Huesped huesped = huespedRepo.save(Huesped.builder()
                    .nombre("Huesped" + sufijo + i)
                    .apellido("Prueba")
                    .tipoDocumento(TipoDocumento.DNI)
                    .nroDocumento(sufijo + i)
                    .build());

            reservaRepo.save(Reserva.builder()
                    .habitacion(hab)
                    .huesped(huesped)
                    .usuario(usuario)
                    .fechaEntrada(LocalDate.now().minusDays(2))
                    .fechaSalida(LocalDate.now().plusDays(1))
                    .numHuespedes((short) 1)
                    // 2 CONFIRMADA + 1 CHECKIN para probar el filtro múltiple
                    .estado(i == 2 ? EstadoReserva.CHECKIN : EstadoReserva.CONFIRMADA)
                    .build());
        }

        // Reserva histórica: el tablero no debe cargarla.
        Habitacion habHistorica = habitacionRepo.save(Habitacion.builder()
                .numero(sufijo + "h")
                .piso(1)
                .tipoHabitacion(tipo)
                .estado(EstadoHabitacion.LIBRE)
                .build());
        Huesped huespedHistorico = huespedRepo.save(Huesped.builder()
                .nombre("Historico" + sufijo)
                .apellido("Prueba")
                .tipoDocumento(TipoDocumento.DNI)
                .nroDocumento(sufijo + "h")
                .build());
        reservaRepo.save(Reserva.builder()
                .habitacion(habHistorica)
                .huesped(huespedHistorico)
                .usuario(usuario)
                .fechaEntrada(LocalDate.now().minusDays(10))
                .fechaSalida(LocalDate.now().minusDays(8))
                .numHuespedes((short) 1)
                .estado(EstadoReserva.CHECKOUT)
                .build());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("P2-03: /reservas/activas excluye el histórico y acota la carga del tablero")
    void activasExcluyeHistorico() throws Exception {
        mvc.perform(get("/api/v1/reservas/activas"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath(
                        "$[?(@.nroDocumento == '" + sufijo + "h')]").isEmpty());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("P2-03: la paginación acota size, filtra por varios estados y busca")
    void paginacionConFiltroMultipleYBusqueda() throws Exception {
        mvc.perform(get("/api/v1/reservas")
                        .param("page", "0")
                        .param("size", "9999")
                        .param("estados", "CONFIRMADA,CHECKIN")
                        .param("q", sufijo))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(3))
                .andExpect(jsonPath("$.size").value(100))
                .andExpect(jsonPath("$.totalElements").value(3));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("P2-03: el filtro de estado excluye los demás estados")
    void filtroDeEstadoExcluyeOtros() throws Exception {
        mvc.perform(get("/api/v1/reservas")
                        .param("page", "0")
                        .param("size", "10")
                        .param("estado", "CHECKIN")
                        .param("q", sufijo))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].estado").value("CHECKIN"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("P2-03: las estadísticas y los pedidos paginados responden")
    void estadisticasYListadoPaginadoDePedidos() throws Exception {
        mvc.perform(get("/api/v1/reservas/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").isNumber())
                .andExpect(jsonPath("$.activas").isNumber())
                .andExpect(jsonPath("$.checkin").isNumber())
                .andExpect(jsonPath("$.canceladas").isNumber());

        mvc.perform(get("/api/v1/pedidos")
                        .param("page", "0")
                        .param("size", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isArray())
                .andExpect(jsonPath("$.totalElements").isNumber());

        mvc.perform(get("/api/v1/pedidos/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pendiente").isNumber())
                .andExpect(jsonPath("$.entregado").isNumber())
                .andExpect(jsonPath("$.cancelado").isNumber());
    }
}
