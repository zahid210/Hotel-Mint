package com.hotel.backoffice;

import com.hotel.backoffice.dto.request.PasswordDTO;
import com.hotel.backoffice.entity.Habitacion;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.TipoHabitacion;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.TipoHabitacionRepository;
import com.hotel.backoffice.repository.UsuarioRepository;
import com.hotel.backoffice.service.UsuarioService;
import com.hotel.backoffice.util.ClientIpResolver;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Pruebas de regresión de seguridad y estabilidad HTTP (H-02, H-03, H-09, H-13, H-18, H-24).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuditoriaSeguridadYRegresionTest {

    @Autowired private MockMvc mvc;
    @Autowired private UsuarioRepository usuarioRepo;
    @Autowired private HabitacionRepository habitacionRepo;
    @Autowired private TipoHabitacionRepository tipoRepo;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private UsuarioService usuarioService;

    private Usuario crearUsuario(Rol rol) {
        String username = "reg_" + rol.name().toLowerCase() + "_" + System.nanoTime();
        return usuarioRepo.save(Usuario.builder()
                .nombre("Reg " + rol.name())
                .username(username)
                .password(passwordEncoder.encode("SeguraReg2026!Ok"))
                .rol(rol)
                .activo(true)
                .build());
    }

    @Test
    @DirtiesContext(methodMode = DirtiesContext.MethodMode.BEFORE_METHOD)
    @DisplayName("H-02: GET autenticado no borra la cookie XSRF-TOKEN y permite mutar con la misma cookie")
    void getAutenticadoNoExpiraCookieCsrf() throws Exception {
        Usuario admin = crearUsuario(Rol.ADMIN);
        Cookie xsrf = new Cookie("XSRF-TOKEN", "csrf-token-estable-" + System.nanoTime());

        MvcResult loginRes = mvc.perform(post("/api/v1/auth/login")
                        .cookie(xsrf)
                        .header("X-XSRF-TOKEN", xsrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + admin.getUsername() + "\",\"password\":\"SeguraReg2026!Ok\"}"))
                .andExpect(status().isOk())
                .andReturn();

        Cookie access = loginRes.getResponse().getCookie("access_token");
        assertNotNull(access);

        MvcResult getRes = mvc.perform(get("/api/v1/habitaciones/libres")
                        .cookie(access, xsrf))
                .andExpect(status().isOk())
                .andReturn();

        List<String> setCookies = getRes.getResponse().getHeaders("Set-Cookie");
        boolean expiroXsrf = setCookies.stream()
                .anyMatch(h -> h.startsWith("XSRF-TOKEN=;") || h.contains("Max-Age=0"));
        assertFalse(expiroXsrf, "GET autenticado no debe expirar la cookie XSRF-TOKEN");

        // Una petición mutante posterior usando la MISMA cookie XSRF-TOKEN debe funcionar
        mvc.perform(post("/api/v1/menu")
                        .cookie(access, xsrf)
                        .header("X-XSRF-TOKEN", xsrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nombre\":\"Snack CSRF\",\"precio\":3.00,\"disponible\":true}"))
                .andExpect(status().isCreated());
    }

    @Test
    @DisplayName("H-03: ClientIpResolver evita spoofing y sanitiza cabeceras largas")
    void clientIpResolverSanitizaYEvitaSpoofing() {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("10.0.0.5");
        req.addHeader("X-Forwarded-For", "1.2.3.4, 203.0.113.9");
        assertEquals("203.0.113.9", ClientIpResolver.getClientIp(req));

        req.addHeader("X-Real-IP", "198.51.100.7");
        assertEquals("198.51.100.7", ClientIpResolver.getClientIp(req));

        MockHttpServletRequest reqLargo = new MockHttpServletRequest();
        reqLargo.setRemoteAddr("127.0.0.1");
        reqLargo.addHeader("X-Forwarded-For", "1234567890.1234567890.1234567890.1234567890.1234567890");
        assertEquals("127.0.0.1", ClientIpResolver.getClientIp(reqLargo));
    }

    @Test
    @DisplayName("H-03: Login con X-Forwarded-For > 45 caracteres no falla con 409")
    void loginConXForwardedForLargoNoFalla() throws Exception {
        Usuario user = crearUsuario(Rol.RECEPCIONISTA);

        mvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .header("X-Forwarded-For", "a".repeat(80))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + user.getUsername() + "\",\"password\":\"SeguraReg2026!Ok\"}"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("H-09: Reuso de refresh token rotado revoca la sesión completa")
    void reusoRefreshTokenRevocaTodaLaSesion() throws Exception {
        Usuario user = crearUsuario(Rol.RECEPCIONISTA);

        MvcResult login = mvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + user.getUsername() + "\",\"password\":\"SeguraReg2026!Ok\"}"))
                .andExpect(status().isOk())
                .andReturn();
        Cookie refresh1 = login.getResponse().getCookie("refresh_token");
        assertNotNull(refresh1);

        MvcResult rotado = mvc.perform(post("/api/v1/auth/refresh")
                        .with(csrf())
                        .cookie(refresh1))
                .andExpect(status().isOk())
                .andReturn();
        Cookie refresh2 = rotado.getResponse().getCookie("refresh_token");
        assertNotNull(refresh2);

        // Reutilizar refresh1 debe rechazarse y revocar la sesión completa
        mvc.perform(post("/api/v1/auth/refresh")
                        .with(csrf())
                        .cookie(refresh1))
                .andExpect(status().isUnauthorized());

        // Por lo tanto refresh2 también queda revocado
        mvc.perform(post("/api/v1/auth/refresh")
                        .with(csrf())
                        .cookie(refresh2))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("H-09: resetPassword revoca todas las sesiones activas del usuario")
    void resetPasswordRevocaSesionesActivas() throws Exception {
        Usuario user = crearUsuario(Rol.RECEPCIONISTA);

        MvcResult login = mvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + user.getUsername() + "\",\"password\":\"SeguraReg2026!Ok\"}"))
                .andExpect(status().isOk())
                .andReturn();
        Cookie access = login.getResponse().getCookie("access_token");
        assertNotNull(access);

        usuarioService.resetPassword(user.getId(), new PasswordDTO("NuevaClave2026!Seg"));

        mvc.perform(get("/api/v1/auth/me").cookie(access))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("H-13: Rutas inexistentes devuelven 404 y método no permitido devuelve 405")
    void rutasInexistentesYMetodoNoPermitidoDevuelven404Y405() throws Exception {
        mvc.perform(get("/api/v1/ruta-que-no-existe"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.codigo").value("RUTA_NO_ENCONTRADA"));

        mvc.perform(delete("/api/v1/auth/login").with(csrf()))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.codigo").value("METODO_NO_PERMITIDO"));
    }

    @Test
    @WithMockUser(roles = "LIMPIEZA")
    @DisplayName("H-18: Personal de limpieza recibe 403 al intentar transición prohibida")
    void limpiezaRecibe403EnTransicionNoAutorizada() throws Exception {
        TipoHabitacion tipo = tipoRepo.findByNombreIgnoreCase("Simple")
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre("Simple").capacidad(2).precioBase(BigDecimal.valueOf(90)).build()));

        Habitacion hab = habitacionRepo.save(Habitacion.builder()
                .numero("L" + (System.nanoTime() % 100000))
                .piso(1)
                .tipoHabitacion(tipo)
                .estado(EstadoHabitacion.LIBRE)
                .build());

        mvc.perform(patch("/api/v1/habitaciones/{id}/estado", hab.getId())
                        .with(csrf())
                        .param("estado", "MANTENIMIENTO"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.codigo").value("SIN_PERMISOS"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("H-24: GET /api/v1/auditorias devuelve DTO paginado y soporta filtros")
    void auditoriasSoportaFiltrosYPaginacionEstable() throws Exception {
        mvc.perform(get("/api/v1/auditorias")
                        .param("page", "0")
                        .param("size", "10")
                        .param("entidad", "Usuario"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").isArray())
                .andExpect(jsonPath("$.totalElements").isNumber())
                .andExpect(jsonPath("$.size").value(10));
    }
}
