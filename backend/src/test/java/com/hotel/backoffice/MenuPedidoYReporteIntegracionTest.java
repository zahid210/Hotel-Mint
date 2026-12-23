package com.hotel.backoffice;

import com.hotel.backoffice.config.SesionLimpiezaTask;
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
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Cobertura integral de Menu, Pedidos, Pagos, Reservas, Reportes, ServerTime y SesionLimpiezaTask.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class MenuPedidoYReporteIntegracionTest {

    @Autowired private MockMvc mvc;
    @Autowired private JsonMapper jsonMapper;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private TipoHabitacionRepository tipoRepo;
    @Autowired private HuespedRepository huespedRepo;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private ReservaRepository reservaRepo;
    @Autowired private MenuItemRepository menuRepo;
    @Autowired private IdempotenciaClaveRepository idempotenciaRepo;
    @Autowired private SesionLimpiezaTask sesionLimpiezaTask;

    private Usuario asegurarAdminActor() {
        return usuarioRepo.findByUsername("admin_it")
                .orElseGet(() -> usuarioRepo.save(Usuario.builder()
                        .nombre("Admin IT")
                        .username("admin_it")
                        .password("$2a$12$abcdefghijklmnopqrstuv")
                        .rol(Rol.ADMIN)
                        .activo(true)
                        .build()));
    }

    private Habitacion crearHabitacion(EstadoHabitacion estado, double precio) {
        TipoHabitacion tipo = tipoRepo.findByNombreIgnoreCase("Doble")
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre("Doble").capacidad(2).precioBase(BigDecimal.valueOf(120.0)).build()));
        return habitacionRepo.save(Habitacion.builder()
                .numero("T" + (System.nanoTime() % 1000000))
                .piso(2)
                .tipoHabitacion(tipo)
                .precioPersonalizado(BigDecimal.valueOf(precio))
                .estado(estado)
                .build());
    }

    private Reserva crearReservaEnCheckIn(double precio) {
        Habitacion hab = crearHabitacion(EstadoHabitacion.OCUPADA, precio);
        Huesped hue = huespedRepo.save(Huesped.builder()
                .nombre("Luis")
                .apellido("Paredes")
                .tipoDocumento(TipoDocumento.DNI)
                .nroDocumento("D" + (System.nanoTime() % 10000000))
                .build());
        Usuario u = asegurarAdminActor();
        return reservaRepo.save(Reserva.builder()
                .habitacion(hab)
                .huesped(hue)
                .usuario(u)
                .fechaEntrada(LocalDate.now())
                .fechaSalida(LocalDate.now().plusDays(1))
                .horaEntradaAcordada(LocalTime.of(15, 0))
                .horaSalidaAcordada(LocalTime.of(12, 0))
                .precioNocheAcordado(hab.getPrecioNoche())
                .checkinReal(LocalDateTime.now())
                .estado(EstadoReserva.CHECKIN)
                .build());
    }

    @Test
    @WithMockUser(username = "admin_it", roles = "ADMIN")
    @DisplayName("CRUD completo de menú (crear, listar, actualizar, eliminar)")
    void crudMenuCompleto() throws Exception {
        MvcResult creado = mvc.perform(post("/api/v1/menu")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Jugo Test\",\"descripcion\":\"Natural\",\"precio\":6.50,\"disponible\":true}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.nombre").value("Jugo Test"))
                .andReturn();

        int id = jsonMapper.readTree(creado.getResponse().getContentAsString()).get("id").asInt();

        mvc.perform(get("/api/v1/menu?soloDisponibles=true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + id + ")]").isNotEmpty());

        mvc.perform(put("/api/v1/menu/{id}", id)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Jugo Especial\",\"descripcion\":\"Natural\",\"precio\":7.50,\"disponible\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.precio").value(7.5));

        mvc.perform(delete("/api/v1/menu/{id}", id).with(csrf()))
                .andExpect(status().isNoContent());
        assertFalse(menuRepo.existsById(id));
    }

    @Test
    @WithMockUser(username = "admin_it", roles = "ADMIN")
    @DisplayName("H-06 y H-07: Pedidos rechazan cantidad negativa y bloquean cancelación tras checkout")
    void pedidosValidanCantidadYBloqueanCancelacionTrasCheckout() throws Exception {
        Reserva res = crearReservaEnCheckIn(100.0);
        MenuItem item = menuRepo.save(MenuItem.builder()
                .nombre("Agua IT").precio(BigDecimal.valueOf(5.00)).disponible(true).build());

        // H-07: cantidad negativa debe rechazarse con 400
        mvc.perform(post("/api/v1/pedidos")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reservaId\":\"" + res.getId() + "\",\"items\":[{\"menuItemId\":" + item.getId() + ",\"cantidad\":-3}]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.codigo").value("VALIDACION_FALLIDA"));

        // Crear pedido válido con clave de idempotencia (H-08)
        String key = "ped-key-" + System.nanoTime();
        String payload = "{\"reservaId\":\"" + res.getId() + "\",\"items\":[{\"menuItemId\":" + item.getId() + ",\"cantidad\":2}],\"notas\":\"fría\"}";
        MvcResult pedRes = mvc.perform(post("/api/v1/pedidos")
                        .with(csrf())
                        .header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(10.0))
                .andReturn();
        String pedId = jsonMapper.readTree(pedRes.getResponse().getContentAsString()).get("id").asString();

        // Reintento con misma clave devuelve el mismo pedido
        mvc.perform(post("/api/v1/pedidos")
                        .with(csrf())
                        .header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(pedId));

        // Entregar pedido -> suma S/ 10 al consumo
        mvc.perform(patch("/api/v1/pedidos/{id}/estado", pedId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"ENTREGADO\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("ENTREGADO"));

        // Hacer checkout
        mvc.perform(patch("/api/v1/reservas/{id}/checkout", res.getId()).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("CHECKOUT"));

        // H-06: Cancelar pedido entregado tras checkout debe devolver 409
        mvc.perform(patch("/api/v1/pedidos/{id}/estado", pedId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"CANCELADO\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.codigo").value("ESTADO_INVALIDO"));

        // Al intentar borrar un menú usado en pedido, solo se desactiva
        mvc.perform(delete("/api/v1/menu/{id}", item.getId()).with(csrf()))
                .andExpect(status().isNoContent());
        assertFalse(menuRepo.findById(item.getId()).orElseThrow().getDisponible());
    }

    @Test
    @WithMockUser(username = "admin_it", roles = "ADMIN")
    @DisplayName("H-10, H-15 y H-16: Reserva rechaza fechas pasadas, congela precio y Pago rechaza sobrepago")
    void reservaCongelaPrecioYRechazaPasadoYPagoRechazaSobrepago() throws Exception {
        asegurarAdminActor();
        Habitacion hab = crearHabitacion(EstadoHabitacion.LIBRE, 120.0);

        // H-15: fecha pasada rechazada
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + hab.getId()
                                + ",\"nombreHuesped\":\"Ana\",\"apellidoHuesped\":\"Luz\""
                                + ",\"tipoDocumento\":\"DNI\",\"nroDocumento\":\"77665544\""
                                + ",\"fechaEntrada\":\"2020-01-01\",\"fechaSalida\":\"2020-01-02\",\"numHuespedes\":1}"))
                .andExpect(status().isBadRequest());

        LocalDate hoy = LocalDate.now();
        String dniUnico = String.format("%08d", Math.abs(System.nanoTime()) % 100_000_000L);
        MvcResult created = mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + hab.getId()
                                + ",\"nombreHuesped\":\"Ana\",\"apellidoHuesped\":\"Luz\""
                                + ",\"tipoDocumento\":\"DNI\",\"nroDocumento\":\"" + dniUnico + "\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.totalEstancia").value(120.0))
                .andReturn();
        String reservaId = jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asString();

        // H-16: cambiar precio de la habitación no debe alterar el total de la reserva existente
        hab.setPrecioPersonalizado(BigDecimal.valueOf(250.00));
        habitacionRepo.save(hab);
        mvc.perform(get("/api/v1/reservas/{id}", reservaId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.precioNoche").value(120.0))
                .andExpect(jsonPath("$.totalEstancia").value(120.0));

        // H-10: sobrepago rechazado con 400
        mvc.perform(post("/api/v1/reservas/{id}/pagos", reservaId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"monto\":500.00,\"metodoPago\":\"EFECTIVO\"}"))
                .andExpect(status().isBadRequest());

        // H-08: pago exacto con Idempotency-Key es idempotente
        String payKey = "pay-key-" + System.nanoTime();
        MvcResult p1 = mvc.perform(post("/api/v1/reservas/{id}/pagos", reservaId)
                        .with(csrf())
                        .header("Idempotency-Key", payKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"monto\":120.00,\"metodoPago\":\"TARJETA\",\"referencia\":\"OP-1\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        String pagoId = jsonMapper.readTree(p1.getResponse().getContentAsString()).get("id").asString();

        mvc.perform(post("/api/v1/reservas/{id}/pagos", reservaId)
                        .with(csrf())
                        .header("Idempotency-Key", payKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"monto\":120.00,\"metodoPago\":\"TARJETA\",\"referencia\":\"OP-1\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(pagoId));
    }

    @Test
    @WithMockUser(username = "admin_it", roles = "ADMIN")
    @DisplayName("Reserva valida nombres sin números y formato peruano de DNI, CE y Pasaporte")
    void reservaValidaNombreYDocumentosPeru() throws Exception {
        asegurarAdminActor();
        Habitacion hab = crearHabitacion(EstadoHabitacion.LIBRE, 100.0);
        LocalDate hoy = LocalDate.now();

        // Nombre con números → 400
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + hab.getId()
                                + ",\"nombreHuesped\":\"Maria123\",\"apellidoHuesped\":\"Perez\""
                                + ",\"tipoDocumento\":\"DNI\",\"nroDocumento\":\"41234567\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isBadRequest());

        // DNI con 7 dígitos → 400
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + hab.getId()
                                + ",\"nombreHuesped\":\"María\",\"apellidoHuesped\":\"Pérez\""
                                + ",\"tipoDocumento\":\"DNI\",\"nroDocumento\":\"1234567\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isBadRequest());

        // CE con 8 dígitos → 400
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + hab.getId()
                                + ",\"nombreHuesped\":\"Sofía\",\"apellidoHuesped\":\"Ramírez\""
                                + ",\"tipoDocumento\":\"CE\",\"nroDocumento\":\"12345678\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isBadRequest());

        // CE válido de 9 dígitos → 201
        Habitacion habCe = crearHabitacion(EstadoHabitacion.LIBRE, 100.0);
        String ceUnico = String.format("%09d", Math.abs(System.nanoTime()) % 1_000_000_000L);
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + habCe.getId()
                                + ",\"nombreHuesped\":\"Sofía\",\"apellidoHuesped\":\"O'Connor\""
                                + ",\"tipoDocumento\":\"CE\",\"nroDocumento\":\"" + ceUnico + "\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isCreated());

        // Pasaporte alfanumérico válido → 201
        Habitacion habPas = crearHabitacion(EstadoHabitacion.LIBRE, 100.0);
        String pasUnico = "AB" + String.format("%07d", Math.abs(System.nanoTime()) % 10_000_000L);
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + habPas.getId()
                                + ",\"nombreHuesped\":\"José Ángel\",\"apellidoHuesped\":\"Pérez-Silva\""
                                + ",\"tipoDocumento\":\"PASAPORTE\",\"nroDocumento\":\"" + pasUnico + "\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isCreated());
    }

    @Test
    @WithMockUser(username = "admin_it", roles = "ADMIN")
    @DisplayName("H-11 y H-12: Reportes limitan rango a 366 días y endpoints /hoy, /semana, /mes, /server/time funcionan")
    void reportesLimitanRangoYEndpointsResponden() throws Exception {
        mvc.perform(get("/api/v1/reportes")
                        .param("inicio", "2020-01-01")
                        .param("fin", "2025-12-31"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.codigo").value("SOLICITUD_INVALIDA"));

        mvc.perform(get("/api/v1/reportes/hoy")).andExpect(status().isOk());
        mvc.perform(get("/api/v1/reportes/semana")).andExpect(status().isOk());
        MvcResult mes = mvc.perform(get("/api/v1/reportes/mes"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode root = jsonMapper.readTree(mes.getResponse().getContentAsString());
        assertTrue(root.has("resumen"));
        assertTrue(root.has("ocupacionPorDia"));

        mvc.perform(get("/api/v1/server/time"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fecha").isString())
                .andExpect(jsonPath("$.zona").isString());
    }

    @Test
    @DisplayName("H-29: SesionLimpiezaTask purga claves de idempotencia antiguas")
    void limpiezaProgramadaPurgaIdempotenciaAntigua() {
        String vieja = "old-key-" + System.nanoTime();
        idempotenciaRepo.save(IdempotenciaClave.builder()
                .clave(vieja)
                .entidad("Reserva")
                .recursoId("1")
                .statusCode(201)
                .respuestaJson("{}")
                .createdAt(LocalDateTime.now().minusDays(5))
                .build());

        sesionLimpiezaTask.limpiarSesiones();
        assertFalse(idempotenciaRepo.existsById(vieja));
    }
}
