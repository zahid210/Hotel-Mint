package com.hotel.backoffice;

import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.repository.UsuarioRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthSecurityTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private UsuarioRepository usuarioRepo;

    private String usernameUnico() {
        return "test_" + System.currentTimeMillis();
    }

    private String cuerpo(String username) {
        return "{\"nombre\":\"Prueba\",\"username\":\"" + username
                + "\",\"password\":\"Tru3b4h1a!2026\"}";
    }

    @Test
    void registerSinTokenEsRechazado() throws Exception {
        mvc.perform(post("/api/v1/auth/register")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpo(usernameUnico())))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(roles = "RECEPCIONISTA")
    void registerComoRecepcionistaEsProhibido() throws Exception {
        mvc.perform(post("/api/v1/auth/register")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpo(usernameUnico())))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void registerComoAdminCreaRecepcionista() throws Exception {
        String username = usernameUnico();

        mvc.perform(post("/api/v1/auth/register")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cuerpo(username)))
                .andExpect(status().isCreated());

        Usuario creado = usuarioRepo.findByUsername(username)
                .orElseThrow(() -> new AssertionError("No se creó el usuario"));
        assertEquals(Usuario.Rol.RECEPCIONISTA, creado.getRol());
        usuarioRepo.delete(creado);
    }
}