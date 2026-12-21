package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.request.ReservaRequestDTO;
import com.hotel.backoffice.dto.response.ReservaResponseDTO;
import com.hotel.backoffice.entity.*;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.Huesped.TipoDocumento;
import com.hotel.backoffice.entity.Pago.EstadoPago;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.exception.*;
import com.hotel.backoffice.repository.*;
import com.hotel.backoffice.security.UserPrincipal;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;

@Service
@Transactional
public class ReservaService {

    private final ReservaRepository    reservaRepo;
    private final HabitacionRepository habitacionRepo;
    private final HuespedRepository    huespedRepo;
    private final UsuarioRepository    usuarioRepo;
    private final PedidoRepository     pedidoRepo;
    private final PagoRepository       pagoRepo;
    private final AuditoriaService     auditoriaService;
    private final Clock                clock;

    @Autowired
    public ReservaService(
            ReservaRepository reservaRepo,
            HabitacionRepository habitacionRepo,
            HuespedRepository huespedRepo,
            UsuarioRepository usuarioRepo,
            PedidoRepository pedidoRepo,
            PagoRepository pagoRepo,
            AuditoriaService auditoriaService,
            Clock clock) {
        this.reservaRepo = reservaRepo;
        this.habitacionRepo = habitacionRepo;
        this.huespedRepo = huespedRepo;
        this.usuarioRepo = usuarioRepo;
        this.pedidoRepo = pedidoRepo;
        this.pagoRepo = pagoRepo;
        this.auditoriaService = auditoriaService;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<ReservaResponseDTO> listarTodas() {
        return reservaRepo.findAllByOrderByFechaEntradaDesc()
                .stream().map(ReservaResponseDTO::from).toList();
    }

    @Transactional(readOnly = true)
    public List<ReservaResponseDTO> listarActivas() {
        return reservaRepo.findActivasParaDashboard(LocalDate.now(clock))
                .stream().map(ReservaResponseDTO::from).toList();
    }

    @Transactional(readOnly = true)
    public Page<ReservaResponseDTO> listarPaginado(
            String estado, List<String> estados, String q, int page, int size) {
        int boundedSize = Math.min(Math.max(size, 1), 100);
        Pageable pageable = PageRequest.of(
                Math.max(page, 0), boundedSize, Sort.by("fechaEntrada").descending());

        List<EstadoReserva> filtro = parsearEstados(estado, estados);
        String texto = normalizarBusqueda(q);
        return reservaRepo.buscar(filtro.isEmpty(), filtro, texto, pageable)
                .map(ReservaResponseDTO::from);
    }

    public record EstadisticasReserva(long total, long activas, long checkin, long canceladas) {}

    @Transactional(readOnly = true)
    @Cacheable(value = CacheConfig.CACHE_RESERVAS_STATS, key = "'stats'")
    public EstadisticasReserva estadisticas() {
        long total = 0, confirmadas = 0, checkin = 0, canceladas = 0;
        for (Object[] fila : reservaRepo.contarPorEstado()) {
            EstadoReserva est = (EstadoReserva) fila[0];
            long cnt = ((Number) fila[1]).longValue();
            total += cnt;
            switch (est) {
                case CONFIRMADA -> confirmadas = cnt;
                case CHECKIN    -> checkin = cnt;
                case CANCELADA  -> canceladas = cnt;
                default -> {}
            }
        }
        return new EstadisticasReserva(total, confirmadas + checkin, checkin, canceladas);
    }

    private static List<EstadoReserva> parsearEstados(String estado, List<String> estados) {
        LinkedHashSet<EstadoReserva> set = new LinkedHashSet<>();
        if (estado != null && !estado.isBlank()) {
            for (String valor : estado.split(",")) {
                set.add(parseEstadoReserva(valor));
            }
        }
        if (estados != null) {
            for (String valor : estados) {
                if (valor == null || valor.isBlank()) continue;
                for (String parte : valor.split(",")) {
                    set.add(parseEstadoReserva(parte));
                }
            }
        }
        return List.copyOf(set);
    }

    private static EstadoReserva parseEstadoReserva(String valor) {
        try {
            return EstadoReserva.valueOf(valor.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(
                    "Estado inválido: '" + valor + "'. Valores permitidos: "
                            + Arrays.toString(EstadoReserva.values())
            );
        }
    }

    private static String normalizarBusqueda(String q) {
        if (q == null || q.isBlank()) return "";
        String escapado = q.trim().toLowerCase(Locale.ROOT)
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
        return "%" + escapado + "%";
    }

    private static void validarDocumento(TipoDocumento tipo, String nroDoc) {
        switch (tipo) {
            case DNI -> {
                if (!nroDoc.matches("^\\d{8}$")) {
                    throw new IllegalArgumentException(
                            "El DNI debe tener exactamente 8 dígitos numéricos."
                    );
                }
            }
            case CE -> {
                if (!nroDoc.matches("^\\d{9,12}$")) {
                    throw new IllegalArgumentException(
                            "El Carné de Extranjería (CE) debe tener entre 9 y 12 dígitos numéricos."
                    );
                }
            }
            case PASAPORTE -> {
                if (!nroDoc.matches("^[A-Z0-9]{6,12}$")) {
                    throw new IllegalArgumentException(
                            "El Pasaporte debe tener entre 6 y 12 caracteres alfanuméricos."
                    );
                }
            }
        }
    }

    @Transactional(readOnly = true)
    public List<ReservaResponseDTO> listarPorEstado(String estado) {
        EstadoReserva estadoEnum = parseEstadoReserva(estado);
        return reservaRepo.findByEstadoOrderByFechaEntradaDesc(estadoEnum)
                .stream()
                .map(ReservaResponseDTO::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public ReservaResponseDTO obtenerPorId(UUID id) {
        return reservaRepo.findById(id)
                .map(ReservaResponseDTO::from)
                .orElseThrow(() -> new ResourceNotFoundException("Reserva no encontrada: " + id));
    }

    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_RESERVAS_STATS, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public ReservaResponseDTO crearReserva(ReservaRequestDTO dto) {
        LocalDate hoy = LocalDate.now(clock);

        // 1. Validar fechas
        if (dto.fechaEntrada().isBefore(hoy)) {
            throw new IllegalArgumentException(
                    "La fecha de entrada no puede ser anterior a hoy (" + hoy + ")."
            );
        }
        if (!dto.fechaSalida().isAfter(dto.fechaEntrada())) {
            throw new IllegalArgumentException(
                    "La fecha de salida debe ser posterior a la entrada."
            );
        }

        // 2. Obtener habitación con lock pesimista para serializar concurrencia
        Habitacion hab = habitacionRepo.findWithLockById(dto.habitacionId())
                .orElseThrow(() ->
                        new ResourceNotFoundException("Habitación no encontrada")
                );

        // 2b. Validar capacidad
        if (dto.numHuespedes() > hab.getCapacidad()) {
            throw new IllegalArgumentException(
                    "El número de huéspedes excede la capacidad de la habitación ("
                            + hab.getCapacidad() + ")."
            );
        }

        // 3. Validar estado de habitación
        if (hab.getEstado() == EstadoHabitacion.MANTENIMIENTO) {
            throw new HabitacionNoDisponibleException(
                    "La habitación está en mantenimiento y no puede reservarse."
            );
        }
        if (hab.getEstado() == EstadoHabitacion.LIMPIEZA
                && !dto.fechaEntrada().isAfter(hoy)) {
            throw new HabitacionNoDisponibleException(
                    "La habitación está en limpieza. " +
                            "La fecha de entrada debe ser a partir de mañana."
            );
        }

        // 3b. Prevenir overbooking si existe una estancia CHECKIN vencida aún ocupando la habitación hoy
        if (!dto.fechaEntrada().isAfter(hoy)
                && reservaRepo.existsByHabitacionIdAndEstadoAndFechaSalidaBefore(
                        dto.habitacionId(), EstadoReserva.CHECKIN, hoy)) {
            throw new HabitacionNoDisponibleException(
                    "La habitación sigue ocupada por una estancia vencida pendiente de check-out."
            );
        }

        // 4. Verificar conflictos de fechas
        List<Reserva> conflictos = reservaRepo.findConflictos(
                dto.habitacionId(), dto.fechaEntrada(), dto.fechaSalida()
        );
        if (!conflictos.isEmpty()) {
            throw new HabitacionNoDisponibleException(
                    "La habitación ya tiene una reserva en esas fechas."
            );
        }

        // 5. Obtener o crear huésped por clave compuesta (tipo_documento, nro_documento)
        String nroDoc = dto.nroDocumento().trim().toUpperCase(Locale.ROOT);
        String nombreHuesped = dto.nombreHuesped().trim().replaceAll("\\s+", " ");
        String apellidoHuesped = dto.apellidoHuesped().trim().replaceAll("\\s+", " ");
        TipoDocumento tipoDoc = TipoDocumento.valueOf(dto.tipoDocumento().trim().toUpperCase(Locale.ROOT));
        validarDocumento(tipoDoc, nroDoc);

        Huesped huesped = resolverHuesped(tipoDoc, nroDoc, nombreHuesped, apellidoHuesped);

        // 6. Usuario autenticado que registra la reserva
        Usuario usuario = resolverUsuarioAutenticado();

        // 7. Resolver horas acordadas
        LocalTime horaEntrada = (dto.horaEntradaAcordada() != null)
                ? dto.horaEntradaAcordada()
                : LocalTime.of(15, 0);

        LocalTime horaSalida = (dto.horaSalidaAcordada() != null)
                ? dto.horaSalidaAcordada()
                : LocalTime.of(12, 0);

        String notas = dto.notas() != null && !dto.notas().isBlank() ? dto.notas().trim() : null;

        // 8. Crear y persistir reserva congelando tarifa actual
        Reserva reserva = Reserva.builder()
                .habitacion(hab)
                .huesped(huesped)
                .usuario(usuario)
                .fechaEntrada(dto.fechaEntrada())
                .fechaSalida(dto.fechaSalida())
                .horaEntradaAcordada(horaEntrada)
                .horaSalidaAcordada(horaSalida)
                .precioNocheAcordado(hab.getPrecioNoche())
                .numHuespedes(dto.numHuespedes())
                .estado(EstadoReserva.CONFIRMADA)
                .notas(notas)
                .build();

        Reserva guardada = reservaRepo.save(reserva);
        auditoriaService.registrar("CREAR_RESERVA", "Reserva", guardada.getId(),
                "Reserva creada para huésped " + huesped.getNombre() + " " + huesped.getApellido()
                        + " en habitación " + hab.getNumero());
        return ReservaResponseDTO.from(guardada);
    }

    private Huesped resolverHuesped(TipoDocumento tipoDoc, String nroDoc,
                                    String nombre, String apellido) {
        Optional<Huesped> existente = huespedRepo.findByTipoDocumentoAndNroDocumento(tipoDoc, nroDoc);
        if (existente.isPresent()) {
            return existente.get();
        }
        try {
            return huespedRepo.saveAndFlush(Huesped.builder()
                    .nombre(nombre)
                    .apellido(apellido)
                    .tipoDocumento(tipoDoc)
                    .nroDocumento(nroDoc)
                    .build());
        } catch (DataIntegrityViolationException ex) {
            return huespedRepo.findByTipoDocumentoAndNroDocumento(tipoDoc, nroDoc)
                    .orElseThrow(() -> ex);
        }
    }

    private Usuario resolverUsuarioAutenticado() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getName())) {
            throw new IllegalStateException("No se encontró un usuario autenticado para registrar la reserva.");
        }
        if (auth.getPrincipal() instanceof UserPrincipal principal) {
            return usuarioRepo.getReferenceById(principal.id());
        }
        String username = auth.getName();
        return usuarioRepo.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("Usuario no encontrado: " + username));
    }

    // ── CHECK-IN ─────────────────────────────────────────────────
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_RESERVAS_STATS, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public ReservaResponseDTO realizarCheckIn(UUID id) {
        Reserva reserva = reservaRepo.findWithLockById(id)
                .filter(r -> r.getEstado() == EstadoReserva.CONFIRMADA)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Reserva no encontrada o no está CONFIRMADA"
                ));

        LocalDate hoy = LocalDate.now(clock);
        if (reserva.getFechaEntrada().isAfter(hoy)) {
            throw new IllegalArgumentException(
                    "No se puede registrar la entrada antes de la fecha de llegada del huésped."
            );
        }
        if (reserva.getFechaSalida().isBefore(hoy)) {
            throw new IllegalArgumentException(
                    "No se puede registrar la entrada de una reserva cuya fecha de salida ya venció."
            );
        }

        EstadoHabitacion estadoHab = reserva.getHabitacion().getEstado();
        if (estadoHab == EstadoHabitacion.OCUPADA) {
            throw new IllegalArgumentException(
                    "La habitación ya está ocupada por otro huésped."
            );
        }
        if (estadoHab == EstadoHabitacion.MANTENIMIENTO) {
            throw new IllegalArgumentException(
                    "La habitación está en mantenimiento y no puede recibir huéspedes."
            );
        }
        if (estadoHab == EstadoHabitacion.LIMPIEZA) {
            throw new IllegalStateException(
                    "La habitación aún está en limpieza. Debe marcarse como libre antes de registrar la entrada."
            );
        }

        reserva.setCheckinReal(LocalDateTime.now(clock));
        reserva.setEstado(EstadoReserva.CHECKIN);
        reserva.getHabitacion().setEstado(EstadoHabitacion.OCUPADA);

        auditoriaService.registrar("CHECKIN", "Reserva", id,
                "Check-in realizado en habitación " + reserva.getHabitacion().getNumero());

        return ReservaResponseDTO.from(reserva);
    }

    // ── CHECK-OUT ────────────────────────────────────────────────
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_RESERVAS_STATS, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public ReservaResponseDTO realizarCheckOut(UUID id) {
        // Lock pesimista sobre la reserva: impide que se inserte un pedido simultáneamente.
        Reserva reserva = reservaRepo.findWithLockById(id)
                .filter(r -> r.getEstado() == EstadoReserva.CHECKIN)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Reserva no encontrada o no está en CHECKIN"
                ));

        if (pedidoRepo.existsByReservaIdAndEstado(id, Pedido.EstadoPedido.PENDIENTE)) {
            throw new IllegalStateException(
                    "No se puede realizar el check-out: existen pedidos pendientes asociados a la habitación. Entréguelos o cancélelos antes de proceder."
            );
        }

        LocalDateTime ahora = LocalDateTime.now(clock);
        reserva.calcularCargoLateCheckout(ahora);
        reserva.setEstado(EstadoReserva.CHECKOUT);
        reserva.getHabitacion().setEstado(EstadoHabitacion.LIMPIEZA);

        auditoriaService.registrar("CHECKOUT", "Reserva", id,
                "Check-out realizado en habitación " + reserva.getHabitacion().getNumero()
                        + ". Total estancia: " + reserva.calcularTotalEstancia());

        return ReservaResponseDTO.from(reserva);
    }

    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_RESERVAS_STATS, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public ReservaResponseDTO cancelarReserva(UUID id) {
        Reserva reserva = reservaRepo.findWithLockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Reserva no encontrada"));
        if (reserva.getEstado() == EstadoReserva.CHECKOUT
                || reserva.getEstado() == EstadoReserva.CANCELADA) {
            throw new IllegalArgumentException(
                    "No se puede cancelar una reserva en estado " + reserva.getEstado() + "."
            );
        }
        if (pagoRepo != null) {
            BigDecimal pagado = pagoRepo.sumarPorReservaYEstado(id, EstadoPago.PAGADO);
            if (pagado != null && pagado.signum() > 0) {
                throw new IllegalStateException(
                        "No se puede cancelar una reserva con pagos ya registrados (S/ " + pagado
                                + "); el sistema no admite reembolsos."
                );
            }
        }
        if (reserva.getEstado() == EstadoReserva.CHECKIN) {
            if (pedidoRepo.existsByReservaIdAndEstado(id, Pedido.EstadoPedido.PENDIENTE)) {
                throw new IllegalStateException(
                        "No se puede cancelar la estancia: existen pedidos pendientes en la habitación. Entréguelos o cancélelos primero."
                );
            }
            reserva.getHabitacion().setEstado(EstadoHabitacion.LIMPIEZA);
        }
        reserva.setEstado(EstadoReserva.CANCELADA);

        auditoriaService.registrar("CANCELAR", "Reserva", id,
                "Cancelación de reserva en habitación " + reserva.getHabitacion().getNumero());

        return ReservaResponseDTO.from(reserva);
    }
}
