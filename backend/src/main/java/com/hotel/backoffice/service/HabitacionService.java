package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.request.HabitacionRequestDTO;
import com.hotel.backoffice.dto.response.HabitacionOperacionDTO;
import com.hotel.backoffice.dto.response.HabitacionResponseDTO;
import com.hotel.backoffice.entity.Habitacion;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.Habitacion.TipoHabitacion;
import com.hotel.backoffice.entity.Reserva;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.ReservaRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class HabitacionService {

    private final HabitacionRepository repo;
    private final ReservaRepository reservaRepo;
    private final AuditoriaService auditoriaService;
    private final Clock clock;

    @Autowired
    public HabitacionService(
            HabitacionRepository repo,
            ReservaRepository reservaRepo,
            AuditoriaService auditoriaService,
            Clock clock
    ) {
        this.repo = repo;
        this.reservaRepo = reservaRepo;
        this.auditoriaService = auditoriaService;
        this.clock = clock;
    }

    public HabitacionService(
            HabitacionRepository repo,
            ReservaRepository reservaRepo,
            AuditoriaService auditoriaService
    ) {
        this(repo, reservaRepo, auditoriaService, Clock.systemDefaultZone());
    }

    @Transactional(readOnly = true)
    @Cacheable(value = CacheConfig.CACHE_HABITACIONES, key = "'todas'")
    public List<HabitacionResponseDTO> listarTodas() {
        return repo.findAllByOrderByNumeroAsc()
                .stream().map(HabitacionResponseDTO::from).toList();
    }

    @Transactional(readOnly = true)
    @Cacheable(value = CacheConfig.CACHE_HABITACIONES, key = "'libres'")
    public List<HabitacionResponseDTO> listarLibres() {
        return repo.findByEstadoOrderByNumeroAsc(EstadoHabitacion.LIBRE)
                .stream().map(HabitacionResponseDTO::from).toList();
    }

    @Transactional(readOnly = true)
    @Cacheable(value = CacheConfig.CACHE_HABITACIONES_TIPO, key = "'all'")
    public Map<String, Long> contarPorTipo() {
        return repo.countPorTipo().stream()
                .collect(Collectors.toMap(
                        fila -> ((Enum<?>) fila[0]).name(),
                        fila -> (Long) fila[1]
                ));
    }

    @Transactional(readOnly = true)
    public List<HabitacionOperacionDTO> listarOperacion() {
        LocalDate hoy = LocalDate.now(clock);
        List<Habitacion> habitaciones = repo.findAllByOrderByNumeroAsc();
        List<Reserva> activas = reservaRepo.findActivasParaDashboard(hoy);

        Map<Integer, List<Reserva>> porHabitacion = activas.stream()
                .filter(r -> r.getHabitacion() != null)
                .collect(Collectors.groupingBy(r -> r.getHabitacion().getId()));

        return habitaciones.stream().map(h -> {
            List<Reserva> reservasHab = porHabitacion.getOrDefault(h.getId(), List.of());

            Reserva enCheckIn = reservasHab.stream()
                    .filter(r -> r.getEstado() == EstadoReserva.CHECKIN)
                    .findFirst()
                    .orElse(null);

            Reserva siguienteConfirmada = reservasHab.stream()
                    .filter(r -> r.getEstado() == EstadoReserva.CONFIRMADA)
                    .min(Comparator.comparing(Reserva::getFechaEntrada))
                    .orElse(null);

            LocalDate proximaEntrada = siguienteConfirmada != null ? siguienteConfirmada.getFechaEntrada() : null;
            LocalTime horaProximaEntrada = siguienteConfirmada != null ? siguienteConfirmada.getHoraEntradaAcordada() : null;
            boolean entradaHoy = proximaEntrada != null && !proximaEntrada.isAfter(hoy);

            boolean salidaHoy = enCheckIn != null
                    && enCheckIn.getFechaSalida() != null
                    && !enCheckIn.getFechaSalida().isAfter(hoy);
            boolean excedida = enCheckIn != null
                    && enCheckIn.getFechaSalida() != null
                    && enCheckIn.getFechaSalida().isBefore(hoy);
            LocalTime horaSalidaPrevista = enCheckIn != null ? enCheckIn.getHoraSalidaAcordada() : null;

            String prioridad = "NINGUNA";
            if (h.getEstado() == EstadoHabitacion.LIMPIEZA) {
                if (entradaHoy) {
                    prioridad = "URGENTE";
                } else if (proximaEntrada != null && proximaEntrada.equals(hoy.plusDays(1))) {
                    prioridad = "ALTA";
                } else {
                    prioridad = "NORMAL";
                }
            }

            return HabitacionOperacionDTO.of(
                    h,
                    proximaEntrada,
                    horaProximaEntrada,
                    entradaHoy,
                    salidaHoy,
                    excedida,
                    horaSalidaPrevista,
                    prioridad
            );
        }).toList();
    }

    @Transactional
    @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true)
    public HabitacionResponseDTO cambiarEstado(Integer id, String nuevoEstado) {
        Habitacion h = repo.findWithLockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Habitación no encontrada: " + id));

        EstadoHabitacion destino;
        try {
            destino = EstadoHabitacion.valueOf(nuevoEstado.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(
                    "Estado inválido: '" + nuevoEstado + "'. Valores permitidos: "
                            + java.util.Arrays.toString(EstadoHabitacion.values())
            );
        }

        EstadoHabitacion actual = h.getEstado();
        if (actual == destino) {
            return HabitacionResponseDTO.from(h);
        }

        // Ningún operador puede marcar manualmente una habitación como OCUPADA.
        // La ocupación solo ocurre mediante el registro formal de Check-In.
        if (destino == EstadoHabitacion.OCUPADA) {
            throw new IllegalArgumentException(
                    "El estado OCUPADA solo puede asignarse automáticamente mediante el registro de Check-In."
            );
        }

        // Validación de permisos por rol
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean esLimpieza = auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_LIMPIEZA"));
        boolean esAdmin = auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));

        // Limpieza solo puede actuar sobre habitaciones en LIMPIEZA (para liberarlas o reportar mantenimiento)
        if (esLimpieza && !esAdmin) {
            boolean destinoPermitido = (destino == EstadoHabitacion.LIBRE || destino == EstadoHabitacion.MANTENIMIENTO);
            if (actual != EstadoHabitacion.LIMPIEZA || !destinoPermitido) {
                throw new org.springframework.security.access.AccessDeniedException(
                        "El personal de limpieza solo puede pasar habitaciones de LIMPIEZA a LIBRE o MANTENIMIENTO."
                );
            }
        }

        // Si la habitación está actualmente OCUPADA:
        // No se puede liberar ni cambiar estado si existe un check-in activo
        if (actual == EstadoHabitacion.OCUPADA) {
            boolean tieneCheckInActivo = reservaRepo.existsByHabitacionIdAndEstado(id, EstadoReserva.CHECKIN);
            if (tieneCheckInActivo) {
                throw new IllegalStateException(
                        "No se puede cambiar el estado de una habitación ocupada con un huésped activo. Realice el Check-Out o cancele la reserva primero."
                );
            }
        }

        // Máquina de estados: validar transiciones lógicas entre estados físicos
        boolean transicionValida = switch (actual) {
            case LIBRE -> (destino == EstadoHabitacion.MANTENIMIENTO || destino == EstadoHabitacion.LIMPIEZA);
            case LIMPIEZA -> (destino == EstadoHabitacion.LIBRE || destino == EstadoHabitacion.MANTENIMIENTO);
            case MANTENIMIENTO -> (destino == EstadoHabitacion.LIMPIEZA || destino == EstadoHabitacion.LIBRE);
            case OCUPADA -> (destino == EstadoHabitacion.LIMPIEZA || destino == EstadoHabitacion.LIBRE || destino == EstadoHabitacion.MANTENIMIENTO);
        };

        if (!transicionValida) {
            throw new IllegalStateException(
                    "Transición de estado no permitida: de " + actual + " a " + destino + "."
            );
        }

        h.setEstado(destino);
        repo.save(h);
        auditoriaService.registrar("CAMBIO_ESTADO", "Habitacion", h.getId(),
                "Habitación " + h.getNumero() + " cambió de estado " + actual + " a " + destino);
        return HabitacionResponseDTO.from(h);
    }

    @Transactional
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES_TIPO, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public HabitacionResponseDTO crear(HabitacionRequestDTO dto) {
        String numero = dto.numero().trim().toUpperCase(Locale.ROOT);
        if (repo.findByNumeroIgnoreCase(numero).isPresent()) {
            throw new IllegalArgumentException(
                    "Ya existe una habitación con el número '" + numero + "'."
            );
        }

        TipoHabitacion tipo = parseTipo(dto.tipo());
        String descripcion = dto.descripcion() != null && !dto.descripcion().isBlank()
                ? dto.descripcion().trim() : null;

        Habitacion nueva = repo.save(Habitacion.builder()
                .numero(numero)
                .piso(dto.piso())
                .tipo(tipo)
                .capacidad(dto.capacidad())
                .precioNoche(dto.precioNoche())
                .estado(EstadoHabitacion.LIBRE)
                .descripcion(descripcion)
                .build());

        auditoriaService.registrar("CREAR_HABITACION", "Habitacion", nueva.getId(),
                "Habitación " + nueva.getNumero() + " creada (" + nueva.getTipo()
                        + ", piso " + nueva.getPiso() + ", S/ " + nueva.getPrecioNoche() + ")");
        return HabitacionResponseDTO.from(nueva);
    }

    @Transactional
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES_TIPO, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public HabitacionResponseDTO actualizar(Integer id, HabitacionRequestDTO dto) {
        Habitacion h = repo.findWithLockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Habitación no encontrada: " + id));

        String numero = dto.numero().trim().toUpperCase(Locale.ROOT);
        if (!numero.equalsIgnoreCase(h.getNumero()) && repo.findByNumeroIgnoreCase(numero).isPresent()) {
            throw new IllegalArgumentException(
                    "Ya existe una habitación con el número '" + numero + "'."
            );
        }

        TipoHabitacion tipo = parseTipo(dto.tipo());
        String descripcion = dto.descripcion() != null && !dto.descripcion().isBlank()
                ? dto.descripcion().trim() : null;

        h.setNumero(numero);
        h.setPiso(dto.piso());
        h.setTipo(tipo);
        h.setCapacidad(dto.capacidad());
        h.setPrecioNoche(dto.precioNoche());
        h.setDescripcion(descripcion);

        Habitacion guardada = repo.save(h);
        auditoriaService.registrar("ACTUALIZAR_HABITACION", "Habitacion", guardada.getId(),
                "Habitación " + guardada.getNumero() + " actualizada (" + guardada.getTipo()
                        + ", cap. " + guardada.getCapacidad() + ", S/ " + guardada.getPrecioNoche() + ")");
        return HabitacionResponseDTO.from(guardada);
    }

    @Transactional
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES_TIPO, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public void eliminar(Integer id) {
        Habitacion h = repo.findWithLockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Habitación no encontrada: " + id));

        if (h.getEstado() == EstadoHabitacion.OCUPADA || reservaRepo.existsByHabitacionId(id)) {
            throw new IllegalStateException(
                    "No se puede eliminar la habitación " + h.getNumero()
                            + " porque tiene reservas asociadas. Puedes cambiarla a mantenimiento."
            );
        }

        repo.delete(h);
        auditoriaService.registrar("ELIMINAR_HABITACION", "Habitacion", id,
                "Habitación " + h.getNumero() + " eliminada del inventario");
    }

    private static TipoHabitacion parseTipo(String valor) {
        try {
            return TipoHabitacion.valueOf(valor.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(
                    "Tipo de habitación inválido: debe ser SIMPLE, DOBLE, SUITE o FAMILIAR."
            );
        }
    }
}