package com.hotel.backoffice.controller;

import com.hotel.backoffice.dto.request.HabitacionLoteRequestDTO;
import com.hotel.backoffice.dto.request.HabitacionRequestDTO;
import com.hotel.backoffice.dto.response.HabitacionOperacionDTO;
import com.hotel.backoffice.dto.response.HabitacionResponseDTO;
import com.hotel.backoffice.service.HabitacionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/v1/habitaciones")
@PreAuthorize("hasAnyRole('ADMIN', 'RECEPCIONISTA', 'LIMPIEZA')")
@RequiredArgsConstructor
public class HabitacionController {

    private final HabitacionService service;

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'RECEPCIONISTA')")
    public ResponseEntity<List<HabitacionResponseDTO>> listar() {
        return ResponseEntity.ok(service.listarTodas());
    }

    @GetMapping("/operacion")
    public ResponseEntity<List<HabitacionOperacionDTO>> listarOperacion() {
        return ResponseEntity.ok(service.listarOperacion());
    }

    @GetMapping("/libres")
    @PreAuthorize("hasAnyRole('ADMIN', 'RECEPCIONISTA')")
    public ResponseEntity<List<HabitacionResponseDTO>> listarLibres() {
        return ResponseEntity.ok(service.listarLibres());
    }

    @PatchMapping("/{id}/estado")
    public ResponseEntity<HabitacionResponseDTO> cambiarEstado(
            @PathVariable Integer id,
            @RequestParam String estado,
            @RequestParam(required = false) String motivo) {
        return ResponseEntity.ok(service.cambiarEstado(id, estado, motivo));
    }

    // ── Gestión de inventario: solo ADMIN ────────────────────
    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public HabitacionResponseDTO crear(@Valid @RequestBody HabitacionRequestDTO dto) {
        return service.crear(dto);
    }

    @PostMapping("/lote")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public List<HabitacionResponseDTO> crearEnLote(@Valid @RequestBody HabitacionLoteRequestDTO dto) {
        return service.crearEnLote(dto);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public HabitacionResponseDTO actualizar(
            @PathVariable Integer id,
            @Valid @RequestBody HabitacionRequestDTO dto) {
        return service.actualizar(id, dto);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable Integer id) {
        service.eliminar(id);
    }
}
