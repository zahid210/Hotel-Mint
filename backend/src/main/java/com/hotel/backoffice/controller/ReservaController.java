package com.hotel.backoffice.controller;

import com.hotel.backoffice.dto.request.CambiarHabitacionDTO;
import com.hotel.backoffice.dto.request.ExtenderReservaDTO;
import com.hotel.backoffice.dto.request.ReservaRequestDTO;
import com.hotel.backoffice.dto.response.PaginaResponseDTO;
import com.hotel.backoffice.dto.response.ReservaResponseDTO;
import com.hotel.backoffice.service.IdempotenciaService;
import com.hotel.backoffice.service.ReservaService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/reservas")
@PreAuthorize("hasAnyRole('ADMIN', 'RECEPCIONISTA')")
@RequiredArgsConstructor
public class ReservaController {

    private final ReservaService service;
    private final IdempotenciaService idempotenciaService;

    @GetMapping
    public ResponseEntity<?> listar(
            @RequestParam(required = false) String estado,
            @RequestParam(required = false) List<String> estados,
            @RequestParam(required = false) String filtroFecha,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        if (page != null) {
            return ResponseEntity.ok(PaginaResponseDTO.from(
                    service.listarPaginado(estado, estados, filtroFecha, q, page, size != null ? size : 20)));
        }
        if (estado != null && !estado.isBlank()) {
            return ResponseEntity.ok(service.listarPorEstado(estado));
        }
        return ResponseEntity.ok(service.listarTodas());
    }

    @GetMapping("/stats")
    public ResponseEntity<ReservaService.EstadisticasReserva> estadisticas() {
        return ResponseEntity.ok(service.estadisticas());
    }

    @GetMapping("/activas")
    public ResponseEntity<List<ReservaResponseDTO>> listarActivas() {
        return ResponseEntity.ok(service.listarActivas());
    }

    @GetMapping("/{id}")
    public ResponseEntity<ReservaResponseDTO> obtener(@PathVariable UUID id) {
        return ResponseEntity.ok(service.obtenerPorId(id));
    }

    @PostMapping
    public ResponseEntity<ReservaResponseDTO> crear(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody ReservaRequestDTO dto) {
        return idempotenciaService.ejecutar(
                idempotencyKey,
                "Reserva",
                HttpStatus.CREATED.value(),
                ReservaResponseDTO.class,
                r -> r.id().toString(),
                () -> service.crearReserva(dto)
        );
    }

    @PatchMapping("/{id}/checkin")
    public ResponseEntity<ReservaResponseDTO> checkIn(@PathVariable UUID id) {
        return ResponseEntity.ok(service.realizarCheckIn(id));
    }

    @PatchMapping("/{id}/checkout")
    public ResponseEntity<ReservaResponseDTO> checkOut(@PathVariable UUID id) {
        return ResponseEntity.ok(service.realizarCheckOut(id));
    }

    @PatchMapping("/{id}/extender")
    public ResponseEntity<ReservaResponseDTO> extender(
            @PathVariable UUID id,
            @Valid @RequestBody ExtenderReservaDTO dto) {
        return ResponseEntity.ok(service.extenderEstancia(id, dto));
    }

    @PatchMapping("/{id}/cambiar-habitacion")
    public ResponseEntity<ReservaResponseDTO> cambiarHabitacion(
            @PathVariable UUID id,
            @Valid @RequestBody CambiarHabitacionDTO dto) {
        return ResponseEntity.ok(service.cambiarHabitacion(id, dto));
    }

    @PatchMapping("/{id}/cancelar")
    public ResponseEntity<ReservaResponseDTO> cancelar(@PathVariable UUID id) {
        return ResponseEntity.ok(service.cancelarReserva(id));
    }
}
