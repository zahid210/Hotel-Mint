package com.hotel.backoffice;

import com.hotel.backoffice.entity.*;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Pruebas integrales de QA para las 4 fases de mejoras del rol RECEPCIONISTA:
 * 1. Walk-in (checkInInmediato) + teléfono del huésped y autocompletado.
 * 2. Extender estancia (con validación de conflictos) y cambiar habitación (con protección no-reembolsos).
 * 3. Saldo pendiente batch en listado paginado + filtros ENTRADAS_HOY / SALIDAS_HOY.
 * 4. Pedidos con entrega inmediata (descuento de stock + cargo a consumo en 1 paso).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RecepcionModulosMejorasTest {

    @Autowired private MockMvc mvc;
    @Autowired private JsonMapper jsonMapper;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private TipoHabitacionRepository tipoRepo;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private MenuItemRepository menuRepo;

    private Usuario asegurarRecepcionista() {
        return usuarioRepo.findByUsername("recep_qa")
                .orElseGet(() -> usuarioRepo.save(Usuario.builder()
                        .nombre("Recepcion QA")
                        .username("recep_qa")
                        .password("$2a$12$abcdefghijklmnopqrstuv")
                        .rol(Rol.RECEPCIONISTA)
                        .activo(true)
                        .build()));
    }

    private Habitacion crearHabitacionLibre(String tipoNombre, double precio, int capacidad) {
        TipoHabitacion tipo = tipoRepo.findByNombreIgnoreCase(tipoNombre)
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre(tipoNombre)
                        .capacidad(capacidad)
                        .precioBase(BigDecimal.valueOf(precio))
                        .build()));
        return habitacionRepo.save(Habitacion.builder()
                .numero("R" + (System.nanoTime() % 1000000))
                .piso(2)
                .tipoHabitacion(tipo)
                .precioPersonalizado(BigDecimal.valueOf(precio))
                .estado(EstadoHabitacion.LIBRE)
                .build());
    }

    @Test
    @WithMockUser(username = "recep_qa", roles = "RECEPCIONISTA")
    @DisplayName("Fase 1: Walk-in (checkInInmediato) + teléfono persistido y autocompletado por documento")
    void walkInInmediatoYTelefonoHuesped() throws Exception {
        asegurarRecepcionista();
        Habitacion hab = crearHabitacionLibre("Simple Recep", 90.0, 2);
        String hoy = LocalDate.now().toString();
        String manana = LocalDate.now().plusDays(1).toString();
        String pasado = LocalDate.now().plusDays(2).toString();
        String dni = String.format("%08d", System.nanoTime() % 90000000 + 10000000);

        // Rechaza checkInInmediato para fecha futura -> 400
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .header("Idempotency-Key", "wi-fut-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "habitacionId": %d,
                                  "nombreHuesped": "Pedro",
                                  "apellidoHuesped": "Rojas",
                                  "tipoDocumento": "DNI",
                                  "nroDocumento": "%s",
                                  "telefonoHuesped": "987654321",
                                  "fechaEntrada": "%s",
                                  "fechaSalida": "%s",
                                  "numHuespedes": 1,
                                  "checkInInmediato": true
                                }
                                """.formatted(hab.getId(), dni, manana, pasado)))
                .andExpect(status().isBadRequest());

        // Walk-in hoy -> crea directamente en CHECKIN y ocupa habitación
        MvcResult creada = mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .header("Idempotency-Key", "wi-hoy-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "habitacionId": %d,
                                  "nombreHuesped": "Pedro",
                                  "apellidoHuesped": "Rojas",
                                  "tipoDocumento": "DNI",
                                  "nroDocumento": "%s",
                                  "telefonoHuesped": "987654321",
                                  "fechaEntrada": "%s",
                                  "fechaSalida": "%s",
                                  "numHuespedes": 1,
                                  "checkInInmediato": true
                                }
                                """.formatted(hab.getId(), dni, hoy, manana)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.estado").value("CHECKIN"))
                .andExpect(jsonPath("$.habitacionEstado").value("OCUPADA"))
                .andExpect(jsonPath("$.telefonoHuesped").value("987654321"))
                .andExpect(jsonPath("$.saldoPendiente").value(90.0))
                .andReturn();

        assertFalse(jsonMapper.readTree(creada.getResponse().getContentAsString()).get("checkinReal").isNull());

        // Autocompletado de huésped devuelve también el teléfono
        mvc.perform(get("/api/v1/huespedes/buscar")
                        .param("tipoDocumento", "DNI")
                        .param("nroDocumento", dni))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("Pedro"))
                .andExpect(jsonPath("$.telefono").value("987654321"));
    }

    @Test
    @WithMockUser(username = "recep_qa", roles = "RECEPCIONISTA")
    @DisplayName("Fase 2 y 3: Extender estancia, cambiar habitación (con protección de pagos) y filtro de hoy")
    void extenderYCambiarHabitacionYSaldoEnListado() throws Exception {
        asegurarRecepcionista();
        Habitacion habA = crearHabitacionLibre("Simple Swap", 100.0, 2);
        Habitacion habB = crearHabitacionLibre("Doble Swap", 160.0, 4);
        Habitacion habC = crearHabitacionLibre("Economica Swap", 60.0, 2);

        String hoy = LocalDate.now().toString();
        String d1 = LocalDate.now().plusDays(1).toString();
        String d3 = LocalDate.now().plusDays(3).toString();
        String dni = String.format("%08d", System.nanoTime() % 90000000 + 10000000);

        // 1. Crear reserva en CHECKIN hoy -> mañana en habA (1 noche = S/ 100)
        MvcResult creada = mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .header("Idempotency-Key", "ext-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "habitacionId": %d,
                                  "nombreHuesped": "Lucia",
                                  "apellidoHuesped": "Vega",
                                  "tipoDocumento": "DNI",
                                  "nroDocumento": "%s",
                                  "fechaEntrada": "%s",
                                  "fechaSalida": "%s",
                                  "numHuespedes": 1,
                                  "checkInInmediato": true
                                }
                                """.formatted(habA.getId(), dni, hoy, d1)))
                .andExpect(status().isCreated())
                .andReturn();
        String resId = jsonMapper.readTree(creada.getResponse().getContentAsString()).get("id").asText();

        // 2. Extender estancia a +3 días (3 noches = S/ 300)
        mvc.perform(patch("/api/v1/reservas/" + resId + "/extender")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nuevaFechaSalida\": \"" + d3 + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.noches").value(3))
                .andExpect(jsonPath("$.totalEstancia").value(300.0))
                .andExpect(jsonPath("$.saldoPendiente").value(300.0));

        // 3. Registrar abono de S/ 250 y verificar saldo en listado paginado
        mvc.perform(post("/api/v1/reservas/" + resId + "/pagos")
                        .with(csrf())
                        .header("Idempotency-Key", "pg-ext-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"monto\": 250.00}"))
                .andExpect(status().isCreated());

        mvc.perform(get("/api/v1/reservas")
                        .param("page", "0")
                        .param("size", "20")
                        .param("q", dni))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].totalPagado").value(250.0))
                .andExpect(jsonPath("$.content[0].saldoPendiente").value(50.0));

        // 4. Cambiar de habA -> habB (S/ 160/noche, actualizarTarifa=true -> total 480, saldo 230)
        mvc.perform(patch("/api/v1/reservas/" + resId + "/cambiar-habitacion")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "nuevaHabitacionId": %d,
                                  "actualizarTarifa": true
                                }
                                """.formatted(habB.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.habitacionId").value(habB.getId()))
                .andExpect(jsonPath("$.precioNoche").value(160.0))
                .andExpect(jsonPath("$.totalEstancia").value(480.0))
                .andExpect(jsonPath("$.saldoPendiente").value(230.0));

        // Verificar que habA quedó en LIMPIEZA y habB en OCUPADA
        assertEquals(EstadoHabitacion.LIMPIEZA, habitacionRepo.findById(habA.getId()).orElseThrow().getEstado());
        assertEquals(EstadoHabitacion.OCUPADA, habitacionRepo.findById(habB.getId()).orElseThrow().getEstado());

        // 5. Intentar bajar a habC (S/ 60 x 3 = 180 < 250 pagado) con actualizarTarifa=true -> 409 (no reembolsos)
        mvc.perform(patch("/api/v1/reservas/" + resId + "/cambiar-habitacion")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "nuevaHabitacionId": %d,
                                  "actualizarTarifa": true
                                }
                                """.formatted(habC.getId())))
                .andExpect(status().isConflict());

        // 6. Filtro ENTRADAS_HOY y SALIDAS_HOY responden 200
        mvc.perform(get("/api/v1/reservas")
                        .param("page", "0")
                        .param("size", "10")
                        .param("filtroFecha", "ENTRADAS_HOY"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isArray());
    }

    @Test
    @WithMockUser(username = "recep_qa", roles = "RECEPCIONISTA")
    @DisplayName("Fase 4: Pedido con entregarInmediatamente descuenta stock y suma al consumo en 1 paso")
    void pedidoEntregaInmediata() throws Exception {
        asegurarRecepcionista();
        Habitacion hab = crearHabitacionLibre("Simple Ped", 100.0, 2);
        String hoy = LocalDate.now().toString();
        String manana = LocalDate.now().plusDays(1).toString();
        String dni = String.format("%08d", System.nanoTime() % 90000000 + 10000000);

        MvcResult resCre = mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .header("Idempotency-Key", "ped-res-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "habitacionId": %d,
                                  "nombreHuesped": "Diego",
                                  "apellidoHuesped": "Salas",
                                  "tipoDocumento": "DNI",
                                  "nroDocumento": "%s",
                                  "fechaEntrada": "%s",
                                  "fechaSalida": "%s",
                                  "numHuespedes": 1,
                                  "checkInInmediato": true
                                }
                                """.formatted(hab.getId(), dni, hoy, manana)))
                .andExpect(status().isCreated())
                .andReturn();
        String reservaId = jsonMapper.readTree(resCre.getResponse().getContentAsString()).get("id").asText();

        MenuItem item = menuRepo.save(MenuItem.builder()
                .nombre("Agua Directa " + (System.nanoTime() % 100000))
                .precio(new BigDecimal("4.50"))
                .disponible(true)
                .stock(5)
                .build());

        mvc.perform(post("/api/v1/pedidos")
                        .with(csrf())
                        .header("Idempotency-Key", "ped-ent-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reservaId": "%s",
                                  "items": [{ "menuItemId": %d, "cantidad": 2 }],
                                  "entregarInmediatamente": true
                                }
                                """.formatted(reservaId, item.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.estado").value("ENTREGADO"))
                .andExpect(jsonPath("$.total").value(9.0));

        // Stock bajó de 5 a 3
        assertEquals(3, menuRepo.findById(item.getId()).orElseThrow().getStock());

        // Reserva refleja el consumo de S/ 9.00 y total S/ 109.00 inmediatamente
        MvcResult resGet = mvc.perform(get("/api/v1/reservas/" + reservaId))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode nodo = jsonMapper.readTree(resGet.getResponse().getContentAsString());
        assertEquals(0, new BigDecimal("9.00").compareTo(nodo.get("totalConsumo").decimalValue()));
        assertEquals(0, new BigDecimal("109.00").compareTo(nodo.get("totalEstancia").decimalValue()));
    }
}
