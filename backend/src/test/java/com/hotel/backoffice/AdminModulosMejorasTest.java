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
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Pruebas integrales de QA para las 4 fases de mejoras en módulos ADMIN:
 * 1. Reportes: Caja Real (por método y cajero), saldo por cobrar, RevPAR e invalidación de caché al pagar.
 * 2. Auditoría: filtros por categoría (SEGURIDAD / CAJA / CANCELACIONES) y rango de fechas.
 * 3. Usuarios: último acceso, sesiones activas, cierre remoto de sesiones y validación de nombre sin números.
 * 4. Tienda: control de stock opcional, bloqueo sin stock, descuento atómico al entregar, reposición al cancelar y ventas.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AdminModulosMejorasTest {

    @Autowired private MockMvc mvc;
    @Autowired private JsonMapper jsonMapper;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private TipoHabitacionRepository tipoRepo;
    @Autowired private HuespedRepository huespedRepo;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private SesionUsuarioRepository sesionRepo;
    @Autowired private ReservaRepository reservaRepo;
    @Autowired private MenuItemRepository menuRepo;

    private Usuario asegurarAdminActor() {
        return usuarioRepo.findByUsername("admin_qa")
                .orElseGet(() -> usuarioRepo.save(Usuario.builder()
                        .nombre("Admin QA")
                        .username("admin_qa")
                        .password("$2a$12$abcdefghijklmnopqrstuv")
                        .rol(Rol.ADMIN)
                        .activo(true)
                        .build()));
    }

    private Reserva crearReservaCheckIn(double precio) {
        TipoHabitacion tipo = tipoRepo.findByNombreIgnoreCase("Suite QA")
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre("Suite QA").capacidad(2).precioBase(BigDecimal.valueOf(precio)).build()));
        Habitacion hab = habitacionRepo.save(Habitacion.builder()
                .numero("Q" + (System.nanoTime() % 1000000))
                .piso(3)
                .tipoHabitacion(tipo)
                .estado(EstadoHabitacion.OCUPADA)
                .build());
        Huesped hue = huespedRepo.save(Huesped.builder()
                .nombre("Elena")
                .apellido("Quispe")
                .tipoDocumento(TipoDocumento.DNI)
                .nroDocumento("Q" + (System.nanoTime() % 10000000))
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
                .precioNocheAcordado(BigDecimal.valueOf(precio))
                .checkinReal(LocalDateTime.now())
                .estado(EstadoReserva.CHECKIN)
                .totalConsumo(BigDecimal.ZERO)
                .build());
    }

    @Test
    @WithMockUser(username = "admin_qa", roles = "ADMIN")
    @DisplayName("Fase 1: Reporte incluye Caja Real, cajero, saldo por cobrar, RevPAR e invalida caché al cobrar")
    void reporteCajaRealYCacheEvictAlPagar() throws Exception {
        Reserva res = crearReservaCheckIn(200.0);

        // 1. Primera consulta calienta caché
        MvcResult r1 = mvc.perform(get("/api/v1/reportes/hoy"))
                .andExpect(status().isOk())
                .andReturn();
        BigDecimal cobradoAntes = jsonMapper.readTree(r1.getResponse().getContentAsString())
                .get("caja").get("totalCobrado").decimalValue();

        // 2. Registrar abono parcial de S/ 80 (sin enviar método de pago)
        mvc.perform(post("/api/v1/reservas/" + res.getId() + "/pagos")
                        .with(csrf())
                        .header("Idempotency-Key", "qa-pago-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "monto": 80.00
                                }
                                """))
                .andExpect(status().isCreated());

        // 3. Reconsultar hoy: caché debe haberse invalidado y reflejar +80.00 inmediatamente
        MvcResult r2 = mvc.perform(get("/api/v1/reportes/hoy"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode root = jsonMapper.readTree(r2.getResponse().getContentAsString());

        assertTrue(root.get("resumen").has("revPar"));
        JsonNode caja = root.get("caja");
        assertEquals(0, cobradoAntes.add(new BigDecimal("80.00"))
                .compareTo(caja.get("totalCobrado").decimalValue()));
        assertTrue(caja.get("saldoPorCobrar").decimalValue().compareTo(new BigDecimal("120.00")) >= 0);
        assertTrue(caja.get("reservasConSaldo").asInt() >= 1);
        assertTrue(caja.get("porCajero").size() >= 1);
    }

    @Test
    @WithMockUser(username = "admin_qa", roles = "ADMIN")
    @DisplayName("Fase 2: Auditoría filtra por categoría, fechas y rechaza rango invertido")
    void auditoriaFiltrosCategoriaYFechas() throws Exception {
        String hoy = LocalDate.now().toString();
        String ayer = LocalDate.now().minusDays(1).toString();

        mvc.perform(get("/api/v1/auditorias")
                        .param("categoria", "CAJA")
                        .param("desde", ayer)
                        .param("hasta", hoy))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isArray());

        // Rango invertido desde > hasta debe retornar 400
        mvc.perform(get("/api/v1/auditorias")
                        .param("desde", hoy)
                        .param("hasta", ayer))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(username = "admin_qa", roles = "ADMIN")
    @DisplayName("Fase 3: Usuarios reporta último acceso/sesiones, cierra sesiones remotamente y rechaza nombres con dígitos")
    void usuariosSesionesYCierreRemoto() throws Exception {
        // Rechaza nombre con dígitos
        mvc.perform(post("/api/v1/usuarios")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "nombre": "Carlos 123",
                                  "username": "carlos_qa_%d",
                                  "password": "Password123",
                                  "rol": "RECEPCIONISTA"
                                }
                                """.formatted(System.nanoTime() % 100000)))
                .andExpect(status().isBadRequest());

        // Crear usuario válido + sesión activa
        String uname = "recep_qa_" + (System.nanoTime() % 100000);
        MvcResult creado = mvc.perform(post("/api/v1/usuarios")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "nombre": "María Flores",
                                  "username": "%s",
                                  "password": "Password123",
                                  "rol": "RECEPCIONISTA"
                                }
                                """.formatted(uname)))
                .andExpect(status().isCreated())
                .andReturn();
        UUID userId = UUID.fromString(jsonMapper.readTree(creado.getResponse().getContentAsString()).get("id").asText());

        Usuario entity = usuarioRepo.findById(userId).orElseThrow();
        LocalDateTime ahora = LocalDateTime.now();
        sesionRepo.save(SesionUsuario.builder()
                .usuario(entity)
                .refreshJti(UUID.randomUUID())
                .createdAt(ahora.minusMinutes(5))
                .lastUsedAt(ahora)
                .expiresAt(ahora.plusDays(1))
                .ip("127.0.0.1")
                .build());

        // Listar debe reportar sesionesActivas = 1 y ultimoAcceso != null
        MvcResult lista1 = mvc.perform(get("/api/v1/usuarios"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode nodo1 = null;
        for (JsonNode n : jsonMapper.readTree(lista1.getResponse().getContentAsString())) {
            if (userId.toString().equals(n.get("id").asText())) nodo1 = n;
        }
        assertNotNull(nodo1);
        assertEquals(1, nodo1.get("sesionesActivas").asInt());
        assertFalse(nodo1.get("ultimoAcceso").isNull());

        // Cerrar sesiones remotamente
        mvc.perform(post("/api/v1/usuarios/" + userId + "/cerrar-sesiones").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.revocadas").value(1));

        // Verificar que ahora sesionesActivas = 0
        MvcResult lista2 = mvc.perform(get("/api/v1/usuarios"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode nodo2 = null;
        for (JsonNode n : jsonMapper.readTree(lista2.getResponse().getContentAsString())) {
            if (userId.toString().equals(n.get("id").asText())) nodo2 = n;
        }
        assertNotNull(nodo2);
        assertEquals(0, nodo2.get("sesionesActivas").asInt());
    }

    @Test
    @WithMockUser(username = "admin_qa", roles = "ADMIN")
    @DisplayName("Fase 4: Stock opcional descuenta al entregar, auto-agota en 0, bloquea sobreventa y repone al cancelar")
    void tiendaControlDeStockYVentas() throws Exception {
        Reserva res = crearReservaCheckIn(150.0);
        String nombreProd = "Agua QA " + (System.nanoTime() % 100000);

        // 1. Crear producto con stock = 3
        MvcResult prodRes = mvc.perform(post("/api/v1/menu")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "nombre": "%s",
                                  "descripcion": "Botella 625ml",
                                  "precio": 5.00,
                                  "disponible": true,
                                  "stock": 3
                                }
                                """.formatted(nombreProd)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.stock").value(3))
                .andReturn();
        int prodId = jsonMapper.readTree(prodRes.getResponse().getContentAsString()).get("id").asInt();

        // 2. Toggle 1-clic disponibilidad (false -> true)
        mvc.perform(patch("/api/v1/menu/" + prodId + "/disponible")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"disponible\": false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.disponible").value(false));

        mvc.perform(patch("/api/v1/menu/" + prodId + "/disponible")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"disponible\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.disponible").value(true));

        // 3. Intentar pedir 4 unidades (excede stock de 3) -> 400
        mvc.perform(post("/api/v1/pedidos")
                        .with(csrf())
                        .header("Idempotency-Key", "qa-ped-over-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reservaId": "%s",
                                  "items": [{ "menuItemId": %d, "cantidad": 4 }]
                                }
                                """.formatted(res.getId(), prodId)))
                .andExpect(status().isBadRequest());

        // 4. Pedir exactamente 3 unidades y entregar -> stock baja a 0 y disponible pasa a false
        MvcResult pedRes = mvc.perform(post("/api/v1/pedidos")
                        .with(csrf())
                        .header("Idempotency-Key", "qa-ped-ok-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reservaId": "%s",
                                  "items": [{ "menuItemId": %d, "cantidad": 3 }]
                                }
                                """.formatted(res.getId(), prodId)))
                .andExpect(status().isCreated())
                .andReturn();
        String pedidoId = jsonMapper.readTree(pedRes.getResponse().getContentAsString()).get("id").asText();

        mvc.perform(patch("/api/v1/pedidos/" + pedidoId + "/estado")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\": \"ENTREGADO\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("ENTREGADO"));

        MenuItem postEntrega = menuRepo.findById(prodId).orElseThrow();
        assertEquals(0, postEntrega.getStock());
        assertFalse(Boolean.TRUE.equals(postEntrega.getDisponible()));

        // 5. Intentar habilitar producto con stock 0 -> 400
        mvc.perform(patch("/api/v1/menu/" + prodId + "/disponible")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"disponible\": true}"))
                .andExpect(status().isBadRequest());

        // 6. Consultar catálogo admin -> verifica unidadesVendidas=3 e ingresosGenerados=15.00
        MvcResult menuList = mvc.perform(get("/api/v1/menu"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode prodNode = null;
        for (JsonNode n : jsonMapper.readTree(menuList.getResponse().getContentAsString())) {
            if (n.get("id").asInt() == prodId) prodNode = n;
        }
        assertNotNull(prodNode);
        assertEquals(3, prodNode.get("unidadesVendidas").asInt());
        assertEquals(0, new BigDecimal("15.00").compareTo(prodNode.get("ingresosGenerados").decimalValue()));

        // 7. Cancelar pedido entregado (sin pagos) -> repone stock a 3 y reactiva disponible=true
        mvc.perform(patch("/api/v1/pedidos/" + pedidoId + "/estado")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\": \"CANCELADO\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("CANCELADO"));

        MenuItem postCancel = menuRepo.findById(prodId).orElseThrow();
        assertEquals(3, postCancel.getStock());
        assertTrue(Boolean.TRUE.equals(postCancel.getDisponible()));
    }
}
