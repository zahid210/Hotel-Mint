package com.hotel.backoffice.config;

import com.hotel.backoffice.entity.Habitacion;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.Habitacion.TipoHabitacion;
import com.hotel.backoffice.entity.MenuItem;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.MenuItemRepository;
import com.hotel.backoffice.repository.UsuarioRepository;
import com.hotel.backoffice.security.PasswordPolicy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;

@Slf4j
@Component
@Profile("!test")
@RequiredArgsConstructor
public class DataInitializer implements CommandLineRunner {

    private final HabitacionRepository habitRepo;
    private final UsuarioRepository    usuarioRepo;
    private final MenuItemRepository   menuRepo;
    private final PasswordEncoder      encoder;

    @Value("${app.admin.username:admin}")   private String adminUsername;
    @Value("${app.admin.nombre:Zahid Matos}") private String adminNombre;
    @Value("${app.admin.password:}")        private String adminPassword;

    @Override
    public void run(String... args) {
        seedHabitaciones();
        seedMenu();
        seedAdmin();
    }

    // ── Habitaciones (50, piso 1-5) ────────────────────────────
    private void seedHabitaciones() {
        if (habitRepo.count() > 0) return;

        habitRepo.saveAll(List.of(
                hab("101", 1, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("102", 1, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("103", 1, TipoHabitacion.DOBLE,    4, 120.00),
                hab("104", 1, TipoHabitacion.DOBLE,    4, 120.00),
                hab("105", 1, TipoHabitacion.FAMILIAR, 6, 180.00),
                hab("106", 1, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("107", 1, TipoHabitacion.DOBLE,    4, 120.00),
                hab("108", 1, TipoHabitacion.SUITE,    2, 250.00),
                hab("109", 1, TipoHabitacion.FAMILIAR, 6, 180.00),
                hab("110", 1, TipoHabitacion.SIMPLE,   2,  80.00),

                hab("201", 2, TipoHabitacion.SUITE,    2, 250.00),
                hab("202", 2, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("203", 2, TipoHabitacion.DOBLE,    4, 120.00),
                hab("204", 2, TipoHabitacion.FAMILIAR, 6, 180.00),
                hab("205", 2, TipoHabitacion.DOBLE,    4, 120.00),
                hab("206", 2, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("207", 2, TipoHabitacion.SUITE,    2, 250.00),
                hab("208", 2, TipoHabitacion.DOBLE,    4, 120.00),
                hab("209", 2, TipoHabitacion.FAMILIAR, 6, 180.00),
                hab("210", 2, TipoHabitacion.SIMPLE,   2,  80.00),

                hab("301", 3, TipoHabitacion.SUITE,    2, 250.00),
                hab("302", 3, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("303", 3, TipoHabitacion.DOBLE,    4, 120.00),
                hab("304", 3, TipoHabitacion.FAMILIAR, 6, 180.00),
                hab("305", 3, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("306", 3, TipoHabitacion.DOBLE,    4, 120.00),
                hab("307", 3, TipoHabitacion.SUITE,    2, 250.00),
                hab("308", 3, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("309", 3, TipoHabitacion.FAMILIAR, 6, 180.00),
                hab("310", 3, TipoHabitacion.DOBLE,    4, 120.00),

                hab("401", 4, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("402", 4, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("403", 4, TipoHabitacion.DOBLE,    4, 120.00),
                hab("404", 4, TipoHabitacion.DOBLE,    4, 120.00),
                hab("405", 4, TipoHabitacion.FAMILIAR, 6, 180.00),
                hab("406", 4, TipoHabitacion.SUITE,    2, 250.00),
                hab("407", 4, TipoHabitacion.SIMPLE,   2,  80.00),
                hab("408", 4, TipoHabitacion.DOBLE,    4, 120.00),
                hab("409", 4, TipoHabitacion.FAMILIAR, 6, 180.00),
                hab("410", 4, TipoHabitacion.SUITE,    2, 250.00),

                hab("501", 5, TipoHabitacion.SUITE,    2, 280.00),
                hab("502", 5, TipoHabitacion.SUITE,    2, 280.00),
                hab("503", 5, TipoHabitacion.FAMILIAR, 6, 200.00),
                hab("504", 5, TipoHabitacion.FAMILIAR, 6, 200.00),
                hab("505", 5, TipoHabitacion.DOBLE,    4, 140.00),
                hab("506", 5, TipoHabitacion.DOBLE,    4, 140.00),
                hab("507", 5, TipoHabitacion.SIMPLE,   2,  90.00),
                hab("508", 5, TipoHabitacion.SIMPLE,   2,  90.00),
                hab("509", 5, TipoHabitacion.SUITE,    2, 280.00),
                hab("510", 5, TipoHabitacion.SUITE,    2, 280.00)
        ));
    }

    // ── Menú de bocaditos ──────────────────────────────────────
    private void seedMenu() {
        if (menuRepo.count() > 0) return;
        menuRepo.saveAll(menuBocaditos());
    }

    // ── Administrador inicial (solo si la BD no tiene usuarios) ─
    private void seedAdmin() {
        if (usuarioRepo.count() > 0) return;

        if (adminPassword == null || adminPassword.isBlank()) {
            log.warn("No se creó el usuario administrador inicial: "
                    + "define APP_ADMIN_PASSWORD en el entorno o en application-local.yml.");
            return;
        }

        try {
            PasswordPolicy.validar(adminPassword);
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException(
                    "APP_ADMIN_PASSWORD no cumple la política: " + e.getMessage(), e);
        }

        String username = adminUsername.trim().toLowerCase(Locale.ROOT);
        usuarioRepo.save(Usuario.builder()
                .nombre(adminNombre.trim())
                .username(username)
                .password(encoder.encode(adminPassword))
                .rol(Rol.ADMIN)
                .activo(true)
                .build());
        log.info("Usuario administrador inicial creado: {}", username);
    }

    // ── Helpers ────────────────────────────────────────────────
    private Habitacion hab(String num, int piso, TipoHabitacion tipo,
                           int cap, double precio) {
        return Habitacion.builder()
                .numero(num).piso(piso).tipo(tipo).capacidad(cap)
                .precioNoche(BigDecimal.valueOf(precio))
                .estado(EstadoHabitacion.LIBRE)
                .build();
    }

    private MenuItem bocadito(String nombre, String descripcion, String categoria, double precio) {
        return MenuItem.builder()
                .nombre(nombre)
                .descripcion(descripcion)
                .categoria(categoria)
                .precio(BigDecimal.valueOf(precio))
                .disponible(true)
                .build();
    }

    private List<MenuItem> menuBocaditos() {
        return List.of(
                bocadito("Cuates", "Bolsa 100 g", "SNACKS", 3.50),
                bocadito("Chizitos", "Bolsa 100 g", "SNACKS", 2.50),
                bocadito("Papitas fritas", "Bolsa 150 g", "SNACKS", 5.00),
                bocadito("Gusanitos", "Bolsa 100 g", "SNACKS", 2.50),
                bocadito("Canchita serrana", "Bolsa 120 g", "SNACKS", 4.00),
                bocadito("Maní confitado", "Bolsa 150 g", "SNACKS", 3.00),

                bocadito("Galleta soda", "Paquete 2 unidades", "GALLETAS", 1.50),
                bocadito("Galleta vainilla", "Paquete 2 unidades", "GALLETAS", 2.00),
                bocadito("Galleta rellena de cacao", "Paquete 2 unidades", "GALLETAS", 2.50),
                bocadito("Galleta con mermelada", "Paquete 2 unidades", "GALLETAS", 2.00),
                bocadito("Galleta integral", "Paquete 2 unidades", "GALLETAS", 2.00),

                bocadito("Chocolate oscuro", "Barra 50 g", "DULCES", 3.50),
                bocadito("Caramelos surtidos", "Frasco 30 g", "DULCES", 2.00),
                bocadito("Chupetines", "Unidad", "DULCES", 1.00),
                bocadito("Chocotejas", "Unidad", "DULCES", 3.00),
                bocadito("Toffee", "Bolsa 50 g", "DULCES", 1.50),

                bocadito("Inca Kola personal", "Botella 500 ml fría", "GASEOSAS", 4.00),
                bocadito("Coca-Cola personal", "Botella 500 ml fría", "GASEOSAS", 4.00),
                bocadito("Sprite personal", "Botella 500 ml fría", "GASEOSAS", 4.00),
                bocadito("Kola Real personal", "Botella 500 ml fría", "GASEOSAS", 3.50),
                bocadito("Guaraná personal", "Botella 500 ml fría", "GASEOSAS", 3.50),

                bocadito("Agua mineral", "Botella 625 ml fría", "BEBIDAS", 2.50),
                bocadito("Jugo de naranja", "Vaso 350 ml", "BEBIDAS", 5.00),
                bocadito("Gatorade", "Botella 500 ml fría", "BEBIDAS", 7.00),
                bocadito("Café instantáneo", "Taza con azúcar a elección", "BEBIDAS", 3.00),
                bocadito("Agua de cebada", "Vaso 350 ml", "BEBIDAS", 2.00)
        );
    }
}
