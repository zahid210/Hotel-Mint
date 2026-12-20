package com.hotel.backoffice;

import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.repository.UsuarioRepository;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthCookieFlowTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private UsuarioRepository usuarioRepo;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private String crearUsuario() {
        String username = "cookie_" + System.nanoTime();
        usuarioRepo.save(Usuario.builder()
                .nombre("Cookie Test")
                .username(username)
                .password(passwordEncoder.encode("PasswordSegura123!"))
                .rol(Usuario.Rol.RECEPCIONISTA)
                .activo(true)
                .build());
        return username;
    }

    private String cuerpoLogin(String username) {
        return "{\"username\":\"" + username + "\",\"password\":\"PasswordSegura123!\"}";
    }

    @Test
    @DisplayName("P1-01: login emite cookies HttpOnly y no expone el token en JSON")
    void loginEmiteCookiesHttpOnlySinTokenEnBody() throws Exception {
        String username = crearUsuario();

        MvcResult result = mvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(username)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(jsonPath("$.username").value(username))
                .andReturn();

        Cookie access = result.getResponse().getCookie("access_token");
        Cookie refresh = result.getResponse().getCookie("refresh_token");
        assertNotNull(access, "Debe emitirse access_token");
        assertNotNull(refresh, "Debe emitirse refresh_token");
        assertTrue(access.isHttpOnly());
        assertTrue(refresh.isHttpOnly());
        assertEquals("/api", access.getPath());
        assertEquals("/api/v1/auth", refresh.getPath());
        assertTrue(access.getSecure() == false, "En test el perfil usa HTTP");

        // El token ya no se expone en el cuerpo; se valida con la cookie.
        mvc.perform(get("/api/v1/auth/me").cookie(access))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(username));
    }

    @Test
    @DisplayName("P1-01: refresh rota el token y el anterior deja de ser válido")
    void refreshRotaTokenYRevocaElAnterior() throws Exception {
        String username = crearUsuario();

        MvcResult login = mvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(username)))
                .andExpect(status().isOk())
                .andReturn();

        Cookie refreshOriginal = login.getResponse().getCookie("refresh_token");
        assertNotNull(refreshOriginal);

        MvcResult refresco = mvc.perform(post("/api/v1/auth/refresh")
                        .with(csrf())
                        .cookie(refreshOriginal))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(username))
                .andReturn();

        Cookie refreshNuevo = refresco.getResponse().getCookie("refresh_token");
        assertNotNull(refreshNuevo);
        assertNotEquals(refreshOriginal.getValue(), refreshNuevo.getValue());

        // El refresh anterior ya fue rotado y debe rechazarse.
        mvc.perform(post("/api/v1/auth/refresh")
                        .with(csrf())
                        .cookie(refreshOriginal))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("P1-01: logout revoca la sesión y el access token deja de servir")
    void logoutRevocaSesionEnServidor() throws Exception {
        String username = crearUsuario();

        MvcResult login = mvc.perform(post("/api/v1/auth/login")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(username)))
                .andExpect(status().isOk())
                .andReturn();

        Cookie access = login.getResponse().getCookie("access_token");
        Cookie refresh = login.getResponse().getCookie("refresh_token");
        assertNotNull(access);
        assertNotNull(refresh);

        mvc.perform(post("/api/v1/auth/logout")
                        .with(csrf())
                        .cookie(access, refresh))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/v1/auth/me").cookie(access))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("P1-01: una petición mutante sin CSRF es rechazada")
    void peticionSinCsrfEsRechazada() throws Exception {
        String username = crearUsuario();

        mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpoLogin(username)))
                .andExpect(status().isForbidden());
    }
}
