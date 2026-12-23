package com.hotel.backoffice.controller;

import com.hotel.backoffice.dto.request.TipoHabitacionRequestDTO;
import com.hotel.backoffice.dto.response.TipoHabitacionResponseDTO;
import com.hotel.backoffice.service.TipoHabitacionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/tipos-habitacion")
@RequiredArgsConstructor
public class TipoHabitacionController {

    private final TipoHabitacionService service;

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'RECEPCIONISTA')")
    public List<TipoHabitacionResponseDTO> listar() {
        return service.listarTodos();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public TipoHabitacionResponseDTO crear(@Valid @RequestBody TipoHabitacionRequestDTO dto) {
        return service.crear(dto);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public TipoHabitacionResponseDTO actualizar(
            @PathVariable Integer id,
            @Valid @RequestBody TipoHabitacionRequestDTO dto) {
        return service.actualizar(id, dto);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable Integer id) {
        service.eliminar(id);
    }
}
