package com.hotel.backoffice;

import com.hotel.backoffice.entity.Habitacion;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.Huesped;
import com.hotel.backoffice.entity.Huesped.TipoDocumento;
import com.hotel.backoffice.entity.Reserva;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.entity.TipoHabitacion;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.repository.*;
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
import java.time.LocalDateTime;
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
    @Autowired private TipoHabitacionRepository tipoRepo;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private HuespedRepository huespedRepo;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private ReservaRepository reservaRepo;

    private TipoHabitacion asegurarTipo(String nombre, int cap, double precio) {
        return tipoRepo.findByNombreIgnoreCase(nombre)
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre(nombre)
                        .capacidad(cap)
                        .precioBase(BigDecimal.valueOf(precio))
                        .build()));
    }

    @Test
    @WithMockUser(username = "recep_hab", roles = "RECEPCIONISTA")
    @DisplayName("Recepcionista recibe 403 al intentar crear tipos o habitaciones")
    void recepcionistaNoPuedeGestionarInventario() throws Exception {
        TipoHabitacion simple = asegurarTipo("Simple", 2, 80.0);

        mvc.perform(post("/api/v1/habitaciones")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numero\":\"601\",\"piso\":6,\"tipoHabitacionId\":" + simple.getId() + "}"))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/tipos-habitacion")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Ejecutiva\",\"capacidad\":2,\"precioBase\":150.00}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "admin_hab", roles = "ADMIN")
    @DisplayName("Admin crea tipos, hereda tarifas, aplica override opcional, crea en lote y elimina")
    void adminCrudTiposYHabitacionesCompleto() throws Exception {
        // 1. Crear tipo personalizado (p. ej. Matrimonial)
        String nombreTipo = "Matrimonial " + (Math.abs(System.nanoTime()) % 10000);
        MvcResult tipoRes = mvc.perform(post("/api/v1/tipos-habitacion")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"" + nombreTipo + "\",\"capacidad\":2,\"precioBase\":110.00,\"descripcion\":\"Cama 2 plazas\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.nombre").value(nombreTipo))
                .andExpect(jsonPath("$.precioBase").value(110.0))
                .andReturn();
        int tipoId = jsonMapper.readTree(tipoRes.getResponse().getContentAsString()).get("id").asInt();

        // 2. Crear habitación heredando tarifa del tipo
        String num = "7" + (Math.abs(System.nanoTime()) % 900 + 100);
        MvcResult creada = mvc.perform(post("/api/v1/habitaciones")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numero\":\"" + num + "\",\"piso\":7,\"tipoHabitacionId\":" + tipoId + ",\"descripcion\":\"Vista a la calle\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.numero").value(num))
                .andExpect(jsonPath("$.tipo").value(nombreTipo))
                .andExpect(jsonPath("$.capacidad").value(2))
                .andExpect(jsonPath("$.precioNoche").value(110.0))
                .andExpect(jsonPath("$.precioPersonalizado").doesNotExist())
                .andReturn();
        int habId = jsonMapper.readTree(creada.getResponse().getContentAsString()).get("id").asInt();

        // 3. Actualizar tarifa base del tipo → la habitación hereda automáticamente S/ 130.00
        mvc.perform(put("/api/v1/tipos-habitacion/{id}", tipoId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"" + nombreTipo + "\",\"capacidad\":3,\"precioBase\":130.00}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.precioBase").value(130.0))
                .andExpect(jsonPath("$.totalHabitaciones").value(1));

        mvc.perform(get("/api/v1/habitaciones"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + habId + ")].precioNoche").value(130.0))
                .andExpect(jsonPath("$[?(@.id == " + habId + ")].capacidad").value(3));

        // 4. No se puede eliminar tipo con habitaciones asignadas → 409
        mvc.perform(delete("/api/v1/tipos-habitacion/{id}", tipoId).with(csrf()))
                .andExpect(status().isConflict());

        // 5. Editar habitación aplicando tarifa personalizada (override)
        mvc.perform(put("/api/v1/habitaciones/{id}", habId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numero\":\"" + num + "\",\"piso\":7,\"tipoHabitacionId\":" + tipoId
                                + ",\"precioPersonalizado\":160.00,\"descripcion\":\"Con balcón\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.precioNoche").value(160.0))
                .andExpect(jsonPath("$.precioPersonalizado").value(160.0));

        // 6. Creación en lote en piso 8
        int inicioLote = (int) (Math.abs(System.nanoTime()) % 500 + 8100);
        mvc.perform(post("/api/v1/habitaciones/lote")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"piso\":8,\"prefijo\":\"\",\"numeroInicial\":" + inicioLote
                                + ",\"cantidad\":3,\"tipoHabitacionId\":" + tipoId + "}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].numero").value(String.valueOf(inicioLote)))
                .andExpect(jsonPath("$[2].numero").value(String.valueOf(inicioLote + 2)));

        // Reintentar lote con colisión → 400 atómico
        mvc.perform(post("/api/v1/habitaciones/lote")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"piso\":8,\"prefijo\":\"\",\"numeroInicial\":" + inicioLote
                                + ",\"cantidad\":2,\"tipoHabitacionId\":" + tipoId + "}"))
                .andExpect(status().isBadRequest());

        // 7. Eliminar habitación individual sin reservas → 204
        mvc.perform(delete("/api/v1/habitaciones/{id}", habId).with(csrf()))
                .andExpect(status().isNoContent());
    }

    @Test
    @WithMockUser(username = "admin_hab", roles = "ADMIN")
    @DisplayName("Bloquea eliminar habitación con reservas, cambiar de piso ocupada y reducir capacidad bajo CHECKIN")
    void proteccionesOperativasSobreHabitacionesYTipos() throws Exception {
        TipoHabitacion familiar = asegurarTipo("Familiar Test " + (Math.abs(System.nanoTime()) % 10000), 4, 180.0);
        Habitacion hab = habitacionRepo.save(Habitacion.builder()
                .numero("9" + (Math.abs(System.nanoTime()) % 900 + 100))
                .piso(4)
                .tipoHabitacion(familiar)
                .estado(EstadoHabitacion.OCUPADA)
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
                .checkinReal(LocalDateTime.now())
                .numHuespedes((short) 4)
                .estado(EstadoReserva.CHECKIN)
                .build());

        // No se puede eliminar con reservas
        mvc.perform(delete("/api/v1/habitaciones/{id}", hab.getId()).with(csrf()))
                .andExpect(status().isConflict());

        // No se puede cambiar de piso mientras está ocupada
        mvc.perform(put("/api/v1/habitaciones/{id}", hab.getId())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"numero\":\"" + hab.getNumero() + "\",\"piso\":5,\"tipoHabitacionId\":" + familiar.getId() + "}"))
                .andExpect(status().isConflict());

        // No se puede reducir capacidad del tipo por debajo de los 4 huéspedes en CHECKIN
        mvc.perform(put("/api/v1/tipos-habitacion/{id}", familiar.getId())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"" + familiar.getNombre() + "\",\"capacidad\":2,\"precioBase\":180.00}"))
                .andExpect(status().isConflict());
    }
}
