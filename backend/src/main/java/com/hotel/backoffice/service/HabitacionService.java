package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.request.HabitacionLoteRequestDTO;
import com.hotel.backoffice.dto.request.HabitacionRequestDTO;
import com.hotel.backoffice.dto.response.HabitacionOperacionDTO;
import com.hotel.backoffice.dto.response.HabitacionResponseDTO;
import com.hotel.backoffice.entity.Habitacion;
import com.hotel.backoffice.entity.Habitacion.EstadoHabitacion;
import com.hotel.backoffice.entity.Reserva;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.entity.TipoHabitacion;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.realtime.RealtimeEventService;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.ReservaRepository;
import com.hotel.backoffice.repository.TipoHabitacionRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class HabitacionService {

    private final HabitacionRepository     repo;
    private final TipoHabitacionRepository tipoRepo;
    private final ReservaRepository        reservaRepo;
    private final AuditoriaService         auditoriaService;
    private final RealtimeEventService     realtimeEvents;
    private final Clock                    clock;

    @Autowired
    public HabitacionService(
            HabitacionRepository repo,
            TipoHabitacionRepository tipoRepo,
            ReservaRepository reservaRepo,
            AuditoriaService auditoriaService,
            RealtimeEventService realtimeEvents,
            Clock clock
    ) {
        this.repo = repo;
        this.tipoRepo = tipoRepo;
        this.reservaRepo = reservaRepo;
        this.auditoriaService = auditoriaService;
        this.realtimeEvents = realtimeEvents;
        this.clock = clock;
    }

    public HabitacionService(
            HabitacionRepository repo,
            ReservaRepository reservaRepo,
            AuditoriaService auditoriaService
    ) {
        this(repo, null, reservaRepo, auditoriaService, null, Clock.systemDefaultZone());
    }

    private void emitir(String... temas) {
        if (realtimeEvents != null) realtimeEvents.publicar(temas);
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
                        fila -> String.valueOf(fila[0]),
                        fila -> ((Number) fila[1]).longValue()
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
            Short huespedesProximaEntrada = siguienteConfirmada != null ? siguienteConfirmada.getNumHuespedes() : null;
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
                    huespedesProximaEntrada,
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
        return cambiarEstado(id, nuevoEstado, null);
    }

    @Transactional
    @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true)
    public HabitacionResponseDTO cambiarEstado(Integer id, String nuevoEstado, String motivo) {
        Habitacion h = repo.findWithLockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Habitación no encontrada: " + id));

        EstadoHabitacion destino;
        try {
            destino = EstadoHabitacion.valueOf(nuevoEstado.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(
                    "Estado inválido: '" + nuevoEstado + "'. Valores permitidos: "
                            + Arrays.toString(EstadoHabitacion.values())
            );
        }

        EstadoHabitacion actual = h.getEstado();
        if (actual == destino) {
            return HabitacionResponseDTO.from(h);
        }

        if (destino == EstadoHabitacion.OCUPADA) {
            throw new IllegalArgumentException(
                    "El estado OCUPADA solo puede asignarse automáticamente mediante el registro de Check-In."
            );
        }

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean esLimpieza = auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_LIMPIEZA"));
        boolean esAdmin = auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));

        if (esLimpieza && !esAdmin) {
            boolean destinoPermitido = (destino == EstadoHabitacion.LIBRE || destino == EstadoHabitacion.MANTENIMIENTO);
            if (actual != EstadoHabitacion.LIMPIEZA || !destinoPermitido) {
                throw new org.springframework.security.access.AccessDeniedException(
                        "El personal de limpieza solo puede pasar habitaciones de LIMPIEZA a LIBRE o MANTENIMIENTO."
                );
            }
        }

        if (actual == EstadoHabitacion.OCUPADA) {
            boolean tieneCheckInActivo = reservaRepo.existsByHabitacionIdAndEstado(id, EstadoReserva.CHECKIN);
            if (tieneCheckInActivo) {
                throw new IllegalStateException(
                        "No se puede cambiar el estado de una habitación ocupada con un huésped activo. Realice el Check-Out o cancele la reserva primero."
                );
            }
        }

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
        String nota = null;
        if (destino == EstadoHabitacion.MANTENIMIENTO) {
            if (motivo != null && !motivo.isBlank()) {
                String limpio = motivo.trim();
                nota = limpio.length() <= 255 ? limpio : limpio.substring(0, 255);
            }
            h.setNotaMantenimiento(nota);
        } else {
            h.setNotaMantenimiento(null);
        }
        repo.save(h);
        auditoriaService.registrar("CAMBIO_ESTADO", "Habitacion", h.getId(),
                "Habitación " + h.getNumero() + " cambió de estado " + actual + " a " + destino
                        + (nota != null ? " — Motivo: " + nota : ""));
        emitir("habitaciones", "reportes", "auditorias");
        return HabitacionResponseDTO.from(h);
    }

    @Transactional
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_TIPOS_HABITACION, allEntries = true),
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

        TipoHabitacion tipo = resolverTipo(dto.tipoHabitacionId());
        BigDecimal precioPersonalizado = normalizarPrecioOverride(dto.precioPersonalizado(), tipo);
        String descripcion = dto.descripcion() != null && !dto.descripcion().isBlank()
                ? dto.descripcion().trim() : null;

        Habitacion nueva = repo.save(Habitacion.builder()
                .numero(numero)
                .piso(dto.piso())
                .tipoHabitacion(tipo)
                .precioPersonalizado(precioPersonalizado)
                .estado(EstadoHabitacion.LIBRE)
                .descripcion(descripcion)
                .build());

        auditoriaService.registrar("CREAR_HABITACION", "Habitacion", nueva.getId(),
                "Habitación " + nueva.getNumero() + " creada (" + tipo.getNombre()
                        + ", piso " + nueva.getPiso() + ", S/ " + nueva.getPrecioNoche() + ")");
        emitir("habitaciones", "reportes", "auditorias");
        return HabitacionResponseDTO.from(nueva);
    }

    /**
     * Crea un bloque consecutivo de habitaciones en un mismo piso en una sola
     * transacción atómica (p. ej. 601..608 de tipo Matrimonial en Piso 6).
     */
    @Transactional
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_TIPOS_HABITACION, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES_TIPO, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public List<HabitacionResponseDTO> crearEnLote(HabitacionLoteRequestDTO dto) {
        TipoHabitacion tipo = resolverTipo(dto.tipoHabitacionId());
        BigDecimal precioPersonalizado = normalizarPrecioOverride(dto.precioPersonalizado(), tipo);
        String prefijo = dto.prefijo() != null ? dto.prefijo().trim().toUpperCase(Locale.ROOT) : "";
        String descripcion = dto.descripcion() != null && !dto.descripcion().isBlank()
                ? dto.descripcion().trim() : null;

        List<String> numeros = new ArrayList<>(dto.cantidad());
        for (int i = 0; i < dto.cantidad(); i++) {
            String num = prefijo + (dto.numeroInicial() + i);
            if (num.length() > 10) {
                throw new IllegalArgumentException(
                        "El número generado '" + num + "' excede el máximo de 10 caracteres."
                );
            }
            numeros.add(num);
        }

        List<Habitacion> existentes = repo.findByNumeroInIgnoreCase(numeros);
        if (!existentes.isEmpty()) {
            String duplicados = existentes.stream()
                    .map(Habitacion::getNumero)
                    .sorted()
                    .collect(Collectors.joining(", "));
            throw new IllegalArgumentException(
                    "Ya existen habitaciones con los números: " + duplicados + "."
            );
        }

        List<Habitacion> porGuardar = numeros.stream()
                .map(num -> Habitacion.builder()
                        .numero(num)
                        .piso(dto.piso())
                        .tipoHabitacion(tipo)
                        .precioPersonalizado(precioPersonalizado)
                        .estado(EstadoHabitacion.LIBRE)
                        .descripcion(descripcion)
                        .build())
                .toList();

        List<Habitacion> guardadas = repo.saveAll(porGuardar);
        auditoriaService.registrar("CREAR_HABITACIONES_LOTE", "Habitacion", dto.piso(),
                guardadas.size() + " habitaciones creadas en piso " + dto.piso()
                        + " (" + numeros.getFirst() + "–" + numeros.getLast()
                        + ", tipo " + tipo.getNombre() + ")");
        emitir("habitaciones", "reportes", "auditorias");
        return guardadas.stream().map(HabitacionResponseDTO::from).toList();
    }

    @Transactional
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_TIPOS_HABITACION, allEntries = true),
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

        TipoHabitacion nuevoTipo = resolverTipo(dto.tipoHabitacionId());
        boolean ocupada = h.getEstado() == EstadoHabitacion.OCUPADA
                || reservaRepo.existsByHabitacionIdAndEstado(id, EstadoReserva.CHECKIN);

        // Protecciones operativas sobre habitaciones con estancia en curso
        if (ocupada) {
            if (!Objects.equals(dto.piso(), h.getPiso())) {
                throw new IllegalStateException(
                        "No se puede cambiar de piso la habitación " + h.getNumero()
                                + " mientras tenga una estancia activa."
                );
            }
            int huespedesActivos = reservaRepo.maxHuespedesEnCheckInPorHabitacion(id);
            if (huespedesActivos > nuevoTipo.getCapacidad()) {
                throw new IllegalStateException(
                        "No se puede cambiar al tipo '" + nuevoTipo.getNombre()
                                + "' (cap. " + nuevoTipo.getCapacidad()
                                + "): la estancia actual tiene " + huespedesActivos + " huéspedes."
                );
            }
        }

        BigDecimal precioPersonalizado = normalizarPrecioOverride(dto.precioPersonalizado(), nuevoTipo);
        String descripcion = dto.descripcion() != null && !dto.descripcion().isBlank()
                ? dto.descripcion().trim() : null;

        h.setNumero(numero);
        h.setPiso(dto.piso());
        h.setTipoHabitacion(nuevoTipo);
        h.setPrecioPersonalizado(precioPersonalizado);
        h.setDescripcion(descripcion);

        Habitacion guardada = repo.save(h);
        auditoriaService.registrar("ACTUALIZAR_HABITACION", "Habitacion", guardada.getId(),
                "Habitación " + guardada.getNumero() + " actualizada (" + nuevoTipo.getNombre()
                        + ", piso " + guardada.getPiso() + ", S/ " + guardada.getPrecioNoche() + ")");
        emitir("habitaciones", "reportes", "auditorias");
        return HabitacionResponseDTO.from(guardada);
    }

    @Transactional
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_TIPOS_HABITACION, allEntries = true),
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
        emitir("habitaciones", "reportes", "auditorias");
    }

    private TipoHabitacion resolverTipo(Integer tipoId) {
        return tipoRepo.findById(tipoId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Tipo de habitación no encontrado: " + tipoId));
    }

    /**
     * Si el precio personalizado es nulo o coincide exactamente con el precio base del tipo,
     * se guarda como NULL para que la habitación herede futuros ajustes de tarifa del tipo.
     */
    private static BigDecimal normalizarPrecioOverride(BigDecimal raw, TipoHabitacion tipo) {
        if (raw == null) return null;
        BigDecimal escalado = raw.setScale(2, RoundingMode.HALF_UP);
        if (tipo.getPrecioBase() != null && escalado.compareTo(tipo.getPrecioBase()) == 0) {
            return null;
        }
        return escalado;
    }
}
