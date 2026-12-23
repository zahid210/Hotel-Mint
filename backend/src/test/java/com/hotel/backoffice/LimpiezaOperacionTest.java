package com.hotel.backoffice;

import com.hotel.backoffice.entity.*;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.Huesped.TipoDocumento;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.repository.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Pruebas integrales de QA para el rol LIMPIEZA:
 * - Motivo de mantenimiento persistido al reportar falla y limpiado automáticamente al rehabilitar.
 * - Exposición de huespedesProximaEntrada en /operacion sin exponer PII del huésped.
 * - Restricción estricta de transiciones permitidas para ROLE_LIMPIEZA.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LimpiezaOperacionTest {

    @Autowired private MockMvc mvc;
    @Autowired private JsonMapper jsonMapper;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private TipoHabitacionRepository tipoRepo;
    @Autowired private HuespedRepository huespedRepo;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private ReservaRepository reservaRepo;

    private Habitacion crearHabEnEstado(EstadoHabitacion estado) {
        TipoHabitacion tipo = tipoRepo.findByNombreIgnoreCase("Doble Limp")
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre("Doble Limp").capacidad(4).precioBase(BigDecimal.valueOf(120)).build()));
        return habitacionRepo.save(Habitacion.builder()
                .numero("L" + (System.nanoTime() % 1000000))
                .piso(4)
                .tipoHabitacion(tipo)
                .estado(estado)
                .descripcion("2 camas y balcón")
                .build());
    }

    @Test
    @WithMockUser(username = "limp_qa", roles = "LIMPIEZA")
    @DisplayName("Limpieza reporta falla con motivo, ve huespedesProximaEntrada sin PII y no puede alterar habitaciones LIBRE")
    void limpiezaReportaFallaYVeOperacionSinPii() throws Exception {
        Habitacion habLimp = crearHabEnEstado(EstadoHabitacion.LIMPIEZA);
        Habitacion habLibre = crearHabEnEstado(EstadoHabitacion.LIBRE);

        Usuario u = usuarioRepo.findByUsername("limp_admin_ref")
                .orElseGet(() -> usuarioRepo.save(Usuario.builder()
                        .nombre("Admin Ref")
                        .username("limp_admin_ref")
                        .password("$2a$12$abcdefghijklmnopqrstuv")
                        .rol(Rol.ADMIN)
                        .activo(true)
                        .build()));
        Huesped hue = huespedRepo.save(Huesped.builder()
                .nombre("Secreto")
                .apellido("Privado")
                .tipoDocumento(TipoDocumento.DNI)
                .nroDocumento("L" + (System.nanoTime() % 10000000))
                .build());
        reservaRepo.save(Reserva.builder()
                .habitacion(habLimp)
                .huesped(hue)
                .usuario(u)
                .fechaEntrada(LocalDate.now())
                .fechaSalida(LocalDate.now().plusDays(1))
                .horaEntradaAcordada(LocalTime.of(14, 0))
                .horaSalidaAcordada(LocalTime.of(12, 0))
                .precioNocheAcordado(BigDecimal.valueOf(120))
                .numHuespedes((short) 3)
                .estado(EstadoReserva.CONFIRMADA)
                .build());

        // 1. /operacion expone huespedesProximaEntrada=3 y prioridad=URGENTE sin PII
        MvcResult op = mvc.perform(get("/api/v1/habitaciones/operacion"))
                .andExpect(status().isOk())
                .andReturn();
        String body = op.getResponse().getContentAsString();
        assertFalse(body.contains("Secreto"), "No debe exponer nombre del huésped");
        assertFalse(body.contains("Privado"), "No debe exponer apellido del huésped");

        JsonNode nodo = null;
        for (JsonNode n : jsonMapper.readTree(body)) {
            if (n.get("id").asInt() == habLimp.getId()) nodo = n;
        }
        assertNotNull(nodo);
        assertEquals("URGENTE", nodo.get("prioridad").asText());
        assertEquals(3, nodo.get("huespedesProximaEntrada").asInt());

        // 2. Reportar mantenimiento con motivo -> persiste notaMantenimiento
        mvc.perform(patch("/api/v1/habitaciones/" + habLimp.getId() + "/estado")
                        .with(csrf())
                        .param("estado", "MANTENIMIENTO")
                        .param("motivo", "Fuga de agua en ducha"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("MANTENIMIENTO"))
                .andExpect(jsonPath("$.notaMantenimiento").value("Fuga de agua en ducha"));

        // 3. Limpieza NO puede alterar habitación LIBRE -> 403
        mvc.perform(patch("/api/v1/habitaciones/" + habLibre.getId() + "/estado")
                        .with(csrf())
                        .param("estado", "MANTENIMIENTO")
                        .param("motivo", "Intento indebido"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "recep_limp", roles = "RECEPCIONISTA")
    @DisplayName("Al rehabilitar habitación desde MANTENIMIENTO a LIBRE se limpia notaMantenimiento automáticamente")
    void rehabilitarLimpiaNotaMantenimiento() throws Exception {
        Habitacion hab = crearHabEnEstado(EstadoHabitacion.LIMPIEZA);
        hab.setEstado(EstadoHabitacion.MANTENIMIENTO);
        hab.setNotaMantenimiento("Cerradura trabada");
        habitacionRepo.save(hab);

        mvc.perform(patch("/api/v1/habitaciones/" + hab.getId() + "/estado")
                        .with(csrf())
                        .param("estado", "LIBRE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("LIBRE"))
                .andExpect(jsonPath("$.notaMantenimiento").isEmpty());
    }
}
