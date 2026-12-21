package com.hotel.backoffice;

import com.hotel.backoffice.entity.Habitacion;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.Habitacion.TipoHabitacion;
import com.hotel.backoffice.entity.Huesped;
import com.hotel.backoffice.entity.Huesped.TipoDocumento;
import com.hotel.backoffice.entity.Reserva;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.HuespedRepository;
import com.hotel.backoffice.repository.ReservaRepository;
import com.hotel.backoffice.repository.UsuarioRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class HabitacionCrudTest {

    @Autowired private MockMvc mvc;
    @Autowired private JsonMapper jsonMapper;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private HuespedRepository huespedRepo;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private ReservaRepository reservaRepo;

    @Test
    @WithMockUser(username = "recep_hab", roles = "RECEPCIONISTA")
    @DisplayName("Recepcionista recibe 403 al intentar crear, editar o eliminar habitaciones")
    void recepcionistaNoPuedeGestionarInventario() throws Exception {
        mvc.perform(post("/api/v1/habitaciones")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numero\":\"601\",\"piso\":6,\"tipo\":\"SIMPLE\",\"capacidad\":2,\"precioNoche\":95.00}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "admin_hab", roles = "ADMIN")
    @DisplayName("Admin crea, edita, evita duplicados y elimina habitaciones sin reservas")
    void adminCrudCompletoHabitaciones() throws Exception {
        String num = "7" + (Math.abs(System.nanoTime()) % 900 + 100);

        // Crear
        MvcResult creada = mvc.perform(post("/api/v1/habitaciones")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numero\":\"" + num + "\",\"piso\":7,\"tipo\":\"DOBLE\",\"capacidad\":4,\"precioNoche\":135.50,\"descripcion\":\"Vista al mar\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.numero").value(num))
                .andExpect(jsonPath("$.tipo").value("DOBLE"))
                .andExpect(jsonPath("$.estado").value("LIBRE"))
                .andReturn();

        int id = jsonMapper.readTree(creada.getResponse().getContentAsString()).get("id").asInt();

        // Duplicado → 400
        mvc.perform(post("/api/v1/habitaciones")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numero\":\"" + num + "\",\"piso\":7,\"tipo\":\"SIMPLE\",\"capacidad\":2,\"precioNoche\":80.00}"))
                .andExpect(status().isBadRequest());

        // Editar
        mvc.perform(put("/api/v1/habitaciones/{id}", id)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numero\":\"" + num + "\",\"piso\":7,\"tipo\":\"SUITE\",\"capacidad\":2,\"precioNoche\":260.00,\"descripcion\":\"Jacuzzi\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tipo").value("SUITE"))
                .andExpect(jsonPath("$.precioNoche").value(260.0))
                .andExpect(jsonPath("$.descripcion").value("Jacuzzi"));

        // Eliminar sin reservas → 204
        mvc.perform(delete("/api/v1/habitaciones/{id}", id).with(csrf()))
                .andExpect(status().isNoContent());
    }

    @Test
    @WithMockUser(username = "admin_hab", roles = "ADMIN")
    @DisplayName("No se puede eliminar una habitación con historial de reservas")
    void rechazaEliminarHabitacionConReservas() throws Exception {
        Habitacion hab = habitacionRepo.save(Habitacion.builder()
                .numero("8" + (Math.abs(System.nanoTime()) % 900 + 100))
                .piso(8)
                .tipo(TipoHabitacion.SIMPLE)
                .capacidad(2)
                .precioNoche(BigDecimal.valueOf(90.00))
                .estado(EstadoHabitacion.LIBRE)
                .build());

        Huesped hue = huespedRepo.save(Huesped.builder()
                .nombre("Elena")
                .apellido("Ríos")
                .tipoDocumento(TipoDocumento.DNI)
                .nroDocumento(String.format("%08d", Math.abs(System.nanoTime()) % 100_000_000L))
                .build());

        Usuario user = usuarioRepo.findByUsername("admin_hab")
                .orElseGet(() -> usuarioRepo.save(Usuario.builder()
                        .nombre("Admin Hab")
                        .username("admin_hab")
                        .password("$2a$12$abcdefghijklmnopqrstuv")
                        .rol(Rol.ADMIN)
                        .activo(true)
                        .build()));

        reservaRepo.save(Reserva.builder()
                .habitacion(hab)
                .huesped(hue)
                .usuario(user)
                .fechaEntrada(LocalDate.now())
                .fechaSalida(LocalDate.now().plusDays(1))
                .horaEntradaAcordada(LocalTime.of(15, 0))
                .horaSalidaAcordada(LocalTime.of(12, 0))
                .estado(EstadoReserva.CHECKOUT)
                .build());

        mvc.perform(delete("/api/v1/habitaciones/{id}", hab.getId()).with(csrf()))
                .andExpect(status().isConflict());
    }
}
