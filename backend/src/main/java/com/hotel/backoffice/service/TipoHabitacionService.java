package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.request.TipoHabitacionRequestDTO;
import com.hotel.backoffice.dto.response.TipoHabitacionResponseDTO;
import com.hotel.backoffice.entity.TipoHabitacion;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.realtime.RealtimeEventService;
import com.hotel.backoffice.repository.HabitacionRepository;
import com.hotel.backoffice.repository.ReservaRepository;
import com.hotel.backoffice.repository.TipoHabitacionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.RoundingMode;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Transactional
public class TipoHabitacionService {

    private final TipoHabitacionRepository tipoRepo;
    private final HabitacionRepository     habitacionRepo;
    private final ReservaRepository        reservaRepo;
    private final AuditoriaService         auditoriaService;
    private final RealtimeEventService     realtimeEvents;

    @Transactional(readOnly = true)
    @Cacheable(value = CacheConfig.CACHE_TIPOS_HABITACION, key = "'todos'")
    public List<TipoHabitacionResponseDTO> listarTodos() {
        Map<Integer, Long> conteo = new HashMap<>();
        for (Object[] fila : habitacionRepo.countPorTipoId()) {
            conteo.put((Integer) fila[0], ((Number) fila[1]).longValue());
        }
        return tipoRepo.findAllByOrderByPrecioBaseAscNombreAsc().stream()
                .map(t -> TipoHabitacionResponseDTO.from(t, conteo.getOrDefault(t.getId(), 0L)))
                .toList();
    }

    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_TIPOS_HABITACION, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES_TIPO, allEntries = true)
    })
    public TipoHabitacionResponseDTO crear(TipoHabitacionRequestDTO dto) {
        String nombre = normalizarNombre(dto.nombre());
        if (tipoRepo.existsByNombreIgnoreCase(nombre)) {
            throw new IllegalArgumentException(
                    "Ya existe un tipo de habitación llamado '" + nombre + "'."
            );
        }

        TipoHabitacion creado = tipoRepo.save(TipoHabitacion.builder()
                .nombre(nombre)
                .capacidad(dto.capacidad())
                .precioBase(dto.precioBase().setScale(2, RoundingMode.HALF_UP))
                .descripcion(limpiarOpcional(dto.descripcion()))
                .build());

        auditoriaService.registrar("CREAR_TIPO_HABITACION", "TipoHabitacion", creado.getId(),
                "Tipo '" + creado.getNombre() + "' creado (cap. " + creado.getCapacidad()
                        + ", S/ " + creado.getPrecioBase() + ")");
        realtimeEvents.publicar("habitaciones", "auditorias");
        return TipoHabitacionResponseDTO.from(creado, 0L);
    }

    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_TIPOS_HABITACION, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES_TIPO, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    })
    public TipoHabitacionResponseDTO actualizar(Integer id, TipoHabitacionRequestDTO dto) {
        TipoHabitacion tipo = tipoRepo.findWithLockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Tipo de habitación no encontrado: " + id));

        String nombre = normalizarNombre(dto.nombre());
        if (tipoRepo.existsByNombreIgnoreCaseAndIdNot(nombre, id)) {
            throw new IllegalArgumentException(
                    "Ya existe un tipo de habitación llamado '" + nombre + "'."
            );
        }

        // Protección operativa: no permitir reducir capacidad por debajo de huéspedes en CHECKIN
        if (dto.capacidad() < tipo.getCapacidad()) {
            int maxEnEstancia = reservaRepo.maxHuespedesEnCheckInPorTipo(id);
            if (maxEnEstancia > dto.capacidad()) {
                throw new IllegalStateException(
                        "No se puede reducir la capacidad a " + dto.capacidad()
                                + ": hay una estancia activa con " + maxEnEstancia
                                + " huéspedes en una habitación de tipo " + tipo.getNombre() + "."
                );
            }
        }

        tipo.setNombre(nombre);
        tipo.setCapacidad(dto.capacidad());
        tipo.setPrecioBase(dto.precioBase().setScale(2, RoundingMode.HALF_UP));
        tipo.setDescripcion(limpiarOpcional(dto.descripcion()));

        TipoHabitacion guardado = tipoRepo.save(tipo);
        long totalHabs = habitacionRepo.countByTipoHabitacionId(id);

        auditoriaService.registrar("ACTUALIZAR_TIPO_HABITACION", "TipoHabitacion", guardado.getId(),
                "Tipo '" + guardado.getNombre() + "' actualizado (cap. " + guardado.getCapacidad()
                        + ", S/ " + guardado.getPrecioBase() + ", " + totalHabs + " habitaciones)");
        realtimeEvents.publicar("habitaciones", "reportes", "auditorias");
        return TipoHabitacionResponseDTO.from(guardado, totalHabs);
    }

    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_TIPOS_HABITACION, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_HABITACIONES_TIPO, allEntries = true)
    })
    public void eliminar(Integer id) {
        TipoHabitacion tipo = tipoRepo.findWithLockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Tipo de habitación no encontrado: " + id));

        long asignadas = habitacionRepo.countByTipoHabitacionId(id);
        if (asignadas > 0) {
            throw new IllegalStateException(
                    "No se puede eliminar el tipo '" + tipo.getNombre() + "' porque tiene "
                            + asignadas + (asignadas == 1 ? " habitación asignada." : " habitaciones asignadas.")
                            + " Reasígnalas primero."
            );
        }

        tipoRepo.delete(tipo);
        auditoriaService.registrar("ELIMINAR_TIPO_HABITACION", "TipoHabitacion", id,
                "Tipo de habitación '" + tipo.getNombre() + "' eliminado");
        realtimeEvents.publicar("habitaciones", "auditorias");
    }

    private static String normalizarNombre(String raw) {
        return raw == null ? "" : raw.trim().replaceAll("\\s+", " ");
    }

    private static String limpiarOpcional(String raw) {
        return raw != null && !raw.isBlank() ? raw.trim() : null;
    }
}
