package com.hotel.backoffice.controller;

import com.hotel.backoffice.dto.request.PagoRequestDTO;
import com.hotel.backoffice.dto.response.CuentaReservaDTO;
import com.hotel.backoffice.dto.response.PagoResponseDTO;
import com.hotel.backoffice.service.IdempotenciaService;
import com.hotel.backoffice.service.PagoService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@PreAuthorize("hasAnyRole('ADMIN', 'RECEPCIONISTA')")
@RequiredArgsConstructor
public class PagoController {

    private final PagoService pagoService;
    private final IdempotenciaService idempotenciaService;

    @PostMapping("/reservas/{id}/pagos")
    public ResponseEntity<PagoResponseDTO> registrarPago(
            @PathVariable UUID id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody PagoRequestDTO dto) {
        return idempotenciaService.ejecutar(
                idempotencyKey,
                "Pago",
                HttpStatus.CREATED.value(),
                PagoResponseDTO.class,
                p -> p.id().toString(),
                () -> pagoService.registrarPago(id, dto)
        );
    }

    @GetMapping("/reservas/{id}/pagos")
    public ResponseEntity<List<PagoResponseDTO>> listarPagos(@PathVariable UUID id) {
        return ResponseEntity.ok(pagoService.listarPorReserva(id));
    }

    @GetMapping("/reservas/{id}/cuenta")
    public ResponseEntity<CuentaReservaDTO> obtenerEstadoCuenta(@PathVariable UUID id) {
        return ResponseEntity.ok(pagoService.obtenerEstadoCuenta(id));
    }

    @PatchMapping("/pagos/{id}/reembolsar")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<PagoResponseDTO> reembolsarPago(@PathVariable UUID id) {
        return ResponseEntity.ok(pagoService.reembolsarPago(id));
    }
}
