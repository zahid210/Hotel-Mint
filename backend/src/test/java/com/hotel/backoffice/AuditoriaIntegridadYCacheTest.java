package com.hotel.backoffice;

import com.hotel.backoffice.config.CacheConfig;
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
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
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

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Pruebas de integración para normalización 3FN, reglas de negocio hoteleras,
 * menor privilegio y gestor de caché Caffeine.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuditoriaIntegridadYCacheTest {

    @Autowired private MockMvc mvc;
    @Autowired private JsonMapper jsonMapper;
    @Autowired private CacheManager cacheManager;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private TipoHabitacionRepository tipoRepo;
    @Autowired private HuespedRepository huespedRepo;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private ReservaRepository reservaRepo;
    @Autowired private MenuItemRepository menuRepo;

    private Usuario asegurarActor(String username, Rol rol) {
        return usuarioRepo.findByUsername(username)
                .orElseGet(() -> usuarioRepo.save(Usuario.builder()
                        .nombre("Usuario " + username)
                        .username(username)
                        .password("$2a$12$abcdefghijklmnopqrstuv")
                        .rol(rol)
                        .activo(true)
                        .build()));
    }

    private Habitacion crearHab(EstadoHabitacion estado, double precio) {
        TipoHabitacion tipo = tipoRepo.findByNombreIgnoreCase("Doble")
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre("Doble").capacidad(2).precioBase(BigDecimal.valueOf(120.0)).build()));
        return habitacionRepo.save(Habitacion.builder()
                .numero("A" + (System.nanoTime() % 1_000_000))
                .piso(1)
                .tipoHabitacion(tipo)
                .precioPersonalizado(BigDecimal.valueOf(precio))
                .estado(estado)
                .build());
    }

    @Test
    @WithMockUser(username = "recep_audit", roles = "RECEPCIONISTA")
    @DisplayName("Bloquea overbooking hoy cuando existe estancia CHECKIN vencida")
    void bloqueaOverbookingConEstanciaVencida() throws Exception {
        Usuario u = asegurarActor("recep_audit", Rol.RECEPCIONISTA);
        Habitacion hab = crearHab(EstadoHabitacion.OCUPADA, 100.0);
        Huesped h = huespedRepo.save(Huesped.builder()
                .nombre("Carlos").apellido("Vega")
                .tipoDocumento(TipoDocumento.DNI)
                .nroDocumento(String.format("%08d", Math.abs(System.nanoTime()) % 100_000_000L))
                .build());

        LocalDate hoy = LocalDate.now();
        reservaRepo.save(Reserva.builder()
                .habitacion(hab)
                .huesped(h)
                .usuario(u)
                .fechaEntrada(hoy.minusDays(3))
                .fechaSalida(hoy.minusDays(1))
                .horaEntradaAcordada(LocalTime.of(15, 0))
                .horaSalidaAcordada(LocalTime.of(12, 0))
                .precioNocheAcordado(hab.getPrecioNoche())
                .checkinReal(LocalDateTime.now().minusDays(3))
                .estado(EstadoReserva.CHECKIN)
                .build());

        String nuevoDni = String.format("%08d", Math.abs(System.nanoTime() + 7) % 100_000_000L);
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + hab.getId()
                                + ",\"nombreHuesped\":\"Elena\",\"apellidoHuesped\":\"Salas\""
                                + ",\"tipoDocumento\":\"DNI\",\"nroDocumento\":\"" + nuevoDni + "\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.codigo").value("NO_DISPONIBLE"));
    }

    @Test
    @WithMockUser(username = "recep_audit", roles = "RECEPCIONISTA")
    @DisplayName("Bloquea check-in de reserva vencida (no-show)")
    void bloqueaCheckInDeReservaVencida() throws Exception {
        Usuario u = asegurarActor("recep_audit", Rol.RECEPCIONISTA);
        Habitacion hab = crearHab(EstadoHabitacion.LIBRE, 100.0);
        Huesped h = huespedRepo.save(Huesped.builder()
                .nombre("Mario").apellido("Campos")
                .tipoDocumento(TipoDocumento.DNI)
                .nroDocumento(String.format("%08d", Math.abs(System.nanoTime()) % 100_000_000L))
                .build());

        LocalDate hoy = LocalDate.now();
        Reserva vencida = reservaRepo.save(Reserva.builder()
                .habitacion(hab)
                .huesped(h)
                .usuario(u)
                .fechaEntrada(hoy.minusDays(3))
                .fechaSalida(hoy.minusDays(1))
                .horaEntradaAcordada(LocalTime.of(15, 0))
                .horaSalidaAcordada(LocalTime.of(12, 0))
                .precioNocheAcordado(hab.getPrecioNoche())
                .estado(EstadoReserva.CONFIRMADA)
                .build());

        mvc.perform(patch("/api/v1/reservas/{id}/checkin", vencida.getId()).with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.codigo").value("SOLICITUD_INVALIDA"));
    }

    @Test
    @WithMockUser(username = "recep_audit", roles = "RECEPCIONISTA")
    @DisplayName("Bloquea cancelar reserva con pagos y cancelar pedido entregado ya pagado (sin reembolsos)")
    void protegeInvarianteSinReembolsos() throws Exception {
        Usuario u = asegurarActor("recep_audit", Rol.RECEPCIONISTA);
        Habitacion hab = crearHab(EstadoHabitacion.OCUPADA, 100.0);
        Huesped h = huespedRepo.save(Huesped.builder()
                .nombre("Lucia").apellido("Rojas")
                .tipoDocumento(TipoDocumento.DNI)
                .nroDocumento(String.format("%08d", Math.abs(System.nanoTime()) % 100_000_000L))
                .build());

        LocalDate hoy = LocalDate.now();
        Reserva res = reservaRepo.save(Reserva.builder()
                .habitacion(hab)
                .huesped(h)
                .usuario(u)
                .fechaEntrada(hoy)
                .fechaSalida(hoy.plusDays(1))
                .horaEntradaAcordada(LocalTime.of(15, 0))
                .horaSalidaAcordada(LocalTime.of(12, 0))
                .precioNocheAcordado(hab.getPrecioNoche())
                .checkinReal(LocalDateTime.now())
                .estado(EstadoReserva.CHECKIN)
                .build());

        MenuItem prod = menuRepo.save(MenuItem.builder()
                .nombre("Snack Audit " + System.nanoTime())
                .precio(BigDecimal.valueOf(20.00))
                .disponible(true)
                .build());

        // Crear y entregar pedido (total estancia sube a 120)
        MvcResult pedRes = mvc.perform(post("/api/v1/pedidos")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reservaId\":\"" + res.getId() + "\",\"items\":[{\"menuItemId\":" + prod.getId() + ",\"cantidad\":1}]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.estadoReserva").value("CHECKIN"))
                .andReturn();
        String pedId = jsonMapper.readTree(pedRes.getResponse().getContentAsString()).get("id").asString();

        mvc.perform(patch("/api/v1/pedidos/{id}/estado", pedId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"ENTREGADO\"}"))
                .andExpect(status().isOk());

        // Renombrar producto no altera el snapshot histórico del pedido
        prod.setNombre("Nombre Cambiado " + System.nanoTime());
        menuRepo.save(prod);
        mvc.perform(get("/api/v1/pedidos/{id}", pedId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].nombre").value(org.hamcrest.Matchers.startsWith("Snack Audit")));

        // Pagar los S/ 120 completos
        mvc.perform(post("/api/v1/reservas/{id}/pagos", res.getId())
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"monto\":120.00,\"metodoPago\":\"EFECTIVO\"}"))
                .andExpect(status().isCreated());

        // Intentar cancelar el pedido entregado ya pagado → 409
        mvc.perform(patch("/api/v1/pedidos/{id}/estado", pedId)
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"CANCELADO\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.codigo").value("ESTADO_INVALIDO"));

        // Intentar cancelar la reserva ya pagada → 409
        mvc.perform(patch("/api/v1/reservas/{id}/cancelar", res.getId()).with(csrf()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.codigo").value("ESTADO_INVALIDO"));
    }

    @Test
    @WithMockUser(username = "recep_audit", roles = "RECEPCIONISTA")
    @DisplayName("Clave compuesta (tipoDocumento, nroDocumento) permite igual número en DNI y PASAPORTE y endpoint /huespedes/buscar")
    void claveCompuestaHuespedYBusqueda() throws Exception {
        asegurarActor("recep_audit", Rol.RECEPCIONISTA);
        Habitacion h1 = crearHab(EstadoHabitacion.LIBRE, 90.0);
        Habitacion h2 = crearHab(EstadoHabitacion.LIBRE, 95.0);
        LocalDate hoy = LocalDate.now();
        String numeroComun = String.format("%08d", Math.abs(System.nanoTime()) % 100_000_000L);

        // Reserva 1 con DNI
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + h1.getId()
                                + ",\"nombreHuesped\":\"Pedro\",\"apellidoHuesped\":\"Quispe\""
                                + ",\"tipoDocumento\":\"DNI\",\"nroDocumento\":\"" + numeroComun + "\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isCreated());

        // Reserva 2 con PASAPORTE usando los mismos 8 dígitos → permitido
        mvc.perform(post("/api/v1/reservas")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"habitacionId\":" + h2.getId()
                                + ",\"nombreHuesped\":\"John\",\"apellidoHuesped\":\"Smith\""
                                + ",\"tipoDocumento\":\"PASAPORTE\",\"nroDocumento\":\"" + numeroComun + "\""
                                + ",\"fechaEntrada\":\"" + hoy + "\",\"fechaSalida\":\"" + hoy.plusDays(1) + "\",\"numHuespedes\":1}"))
                .andExpect(status().isCreated());

        // Autocompletado encuentra exactamente al huésped según tipoDocumento
        mvc.perform(get("/api/v1/huespedes/buscar")
                        .param("tipoDocumento", "DNI")
                        .param("nroDocumento", numeroComun))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("Pedro"))
                .andExpect(jsonPath("$.apellido").value("Quispe"));

        mvc.perform(get("/api/v1/huespedes/buscar")
                        .param("tipoDocumento", "PASAPORTE")
                        .param("nroDocumento", numeroComun))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre").value("John"));
    }

    @Test
    @WithMockUser(username = "limp_audit", roles = "LIMPIEZA")
    @DisplayName("LIMPIEZA recibe 403 en /habitaciones y /libres, pero 200 en /operacion")
    void limpiezaSoloAccedeAOperacion() throws Exception {
        mvc.perform(get("/api/v1/habitaciones")).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/habitaciones/libres")).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/habitaciones/operacion")).andExpect(status().isOk());
    }

    @Test
    @WithMockUser(username = "admin_cache", roles = "ADMIN")
    @DisplayName("Gestor de caché Caffeine almacena catálogo de tienda e invalida al crear producto")
    void cacheMenuAlmacenaYSeInvalidaAlMutarse() throws Exception {
        asegurarActor("admin_cache", Rol.ADMIN);
        Cache cacheMenu = cacheManager.getCache(CacheConfig.CACHE_MENU);
        assertNotNull(cacheMenu, "Debe existir caché 'menu'");
        cacheMenu.clear();

        // Primera lectura puebla la caché
        mvc.perform(get("/api/v1/menu?soloDisponibles=false")).andExpect(status().isOk());
        assertNotNull(cacheMenu.get(false), "La lectura debe haberse almacenado en Caffeine");

        // Crear producto invalida la caché automáticamente
        String nombreUnico = "Producto Cache " + System.nanoTime();
        mvc.perform(post("/api/v1/menu")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"" + nombreUnico + "\",\"precio\":12.50,\"disponible\":true}"))
                .andExpect(status().isCreated());
        assertNull(cacheMenu.get(false), "La mutación debe haber evictado la caché 'menu'");
    }
}
