package com.hotel.backoffice.config;

import com.hotel.backoffice.entity.Habitacion;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.MenuItem;
import com.hotel.backoffice.entity.TipoHabitacion;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.entity.Usuario.Rol;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.MenuItemRepository;
import com.hotel.backoffice.repository.TipoHabitacionRepository;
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

    private final HabitacionRepository     habitRepo;
    private final TipoHabitacionRepository tipoRepo;
    private final UsuarioRepository        usuarioRepo;
    private final MenuItemRepository       menuRepo;
    private final PasswordEncoder          encoder;

    @Value("${app.admin.username:admin}")   private String adminUsername;
    @Value("${app.admin.nombre:Zahid Matos}") private String adminNombre;
    @Value("${app.admin.password:}")        private String adminPassword;

    @Override
    public void run(String... args) {
        seedHabitaciones();
        seedMenu();
        seedAdmin();
    }

    // ── Tipos base y habitaciones iniciales (50, piso 1-5) ─────
    private void seedHabitaciones() {
        TipoHabitacion simple   = asegurarTipo("Simple",   2,  80.00, "Habitación estándar individual o pareja");
        TipoHabitacion doble    = asegurarTipo("Doble",    4, 120.00, "Habitación amplia con dos camas");
        TipoHabitacion familiar = asegurarTipo("Familiar", 6, 180.00, "Habitación espaciosa para grupos o familias");
        TipoHabitacion suite    = asegurarTipo("Suite",    2, 250.00, "Habitación superior con mayor confort");

        if (habitRepo.count() > 0) return;

        habitRepo.saveAll(List.of(
                hab("101", 1, simple,   null),
                hab("102", 1, simple,   null),
                hab("103", 1, doble,    null),
                hab("104", 1, doble,    null),
                hab("105", 1, familiar, null),
                hab("106", 1, simple,   null),
                hab("107", 1, doble,    null),
                hab("108", 1, suite,    null),
                hab("109", 1, familiar, null),
                hab("110", 1, simple,   null),

                hab("201", 2, suite,    null),
                hab("202", 2, simple,   null),
                hab("203", 2, doble,    null),
                hab("204", 2, familiar, null),
                hab("205", 2, doble,    null),
                hab("206", 2, simple,   null),
                hab("207", 2, suite,    null),
                hab("208", 2, doble,    null),
                hab("209", 2, familiar, null),
                hab("210", 2, simple,   null),

                hab("301", 3, suite,    null),
                hab("302", 3, simple,   null),
                hab("303", 3, doble,    null),
                hab("304", 3, familiar, null),
                hab("305", 3, simple,   null),
                hab("306", 3, doble,    null),
                hab("307", 3, suite,    null),
                hab("308", 3, simple,   null),
                hab("309", 3, familiar, null),
                hab("310", 3, doble,    null),

                hab("401", 4, simple,   null),
                hab("402", 4, simple,   null),
                hab("403", 4, doble,    null),
                hab("404", 4, doble,    null),
                hab("405", 4, familiar, null),
                hab("406", 4, suite,    null),
                hab("407", 4, simple,   null),
                hab("408", 4, doble,    null),
                hab("409", 4, familiar, null),
                hab("410", 4, suite,    null),

                // Piso 5: vista panorámica (tarifa personalizada opcional)
                hab("501", 5, suite,    280.00),
                hab("502", 5, suite,    280.00),
                hab("503", 5, familiar, 200.00),
                hab("504", 5, familiar, 200.00),
                hab("505", 5, doble,    140.00),
                hab("506", 5, doble,    140.00),
                hab("507", 5, simple,    90.00),
                hab("508", 5, simple,    90.00),
                hab("509", 5, suite,    280.00),
                hab("510", 5, suite,    280.00)
        ));
    }

    private TipoHabitacion asegurarTipo(String nombre, int capacidad, double precioBase, String descripcion) {
        return tipoRepo.findByNombreIgnoreCase(nombre)
                .orElseGet(() -> tipoRepo.save(TipoHabitacion.builder()
                        .nombre(nombre)
                        .capacidad(capacidad)
                        .precioBase(BigDecimal.valueOf(precioBase))
                        .descripcion(descripcion)
                        .build()));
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
    private Habitacion hab(String num, int piso, TipoHabitacion tipo, Double precioPersonalizado) {
        return Habitacion.builder()
                .numero(num)
                .piso(piso)
                .tipoHabitacion(tipo)
                .precioPersonalizado(precioPersonalizado != null ? BigDecimal.valueOf(precioPersonalizado) : null)
                .estado(EstadoHabitacion.LIBRE)
                .build();
    }

    private MenuItem bocadito(String nombre, String descripcion, double precio) {
        return MenuItem.builder()
                .nombre(nombre)
                .descripcion(descripcion)
                .precio(BigDecimal.valueOf(precio))
                .disponible(true)
                .build();
    }

    private List<MenuItem> menuBocaditos() {
        return List.of(
                bocadito("Cuates", "Bolsa 100 g", 3.50),
                bocadito("Chizitos", "Bolsa 100 g", 2.50),
                bocadito("Papitas fritas", "Bolsa 150 g", 5.00),
                bocadito("Gusanitos", "Bolsa 100 g", 2.50),
                bocadito("Canchita serrana", "Bolsa 120 g", 4.00),
                bocadito("Maní confitado", "Bolsa 150 g", 3.00),

                bocadito("Galleta soda", "Paquete 2 unidades", 1.50),
                bocadito("Galleta vainilla", "Paquete 2 unidades", 2.00),
                bocadito("Galleta rellena de cacao", "Paquete 2 unidades", 2.50),
                bocadito("Galleta con mermelada", "Paquete 2 unidades", 2.00),
                bocadito("Galleta integral", "Paquete 2 unidades", 2.00),

                bocadito("Chocolate oscuro", "Barra 50 g", 3.50),
                bocadito("Caramelos surtidos", "Frasco 30 g", 2.00),
                bocadito("Chupetines", "Unidad", 1.00),
                bocadito("Chocotejas", "Unidad", 3.00),
                bocadito("Toffee", "Bolsa 50 g", 1.50),

                bocadito("Inca Kola personal", "Botella 500 ml fría", 4.00),
                bocadito("Coca-Cola personal", "Botella 500 ml fría", 4.00),
                bocadito("Sprite personal", "Botella 500 ml fría", 4.00),
                bocadito("Kola Real personal", "Botella 500 ml fría", 3.50),
                bocadito("Guaraná personal", "Botella 500 ml fría", 3.50),

                bocadito("Agua mineral", "Botella 625 ml fría", 2.50),
                bocadito("Jugo de naranja", "Vaso 350 ml", 5.00),
                bocadito("Gatorade", "Botella 500 ml fría", 7.00),
                bocadito("Café instantáneo", "Taza con azúcar a elección", 3.00),
                bocadito("Agua de cebada", "Vaso 350 ml", 2.00)
        );
    }
}
