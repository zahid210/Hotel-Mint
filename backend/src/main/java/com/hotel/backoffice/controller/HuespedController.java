package com.hotel.backoffice.controller;

import com.hotel.backoffice.dto.response.HuespedResponseDTO;
import com.hotel.backoffice.entity.Huesped.TipoDocumento;
import com.hotel.backoffice.repository.HuespedRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Locale;

/**
 * Consulta liviana de huéspedes recurrentes por documento legal (DNI, CE o Pasaporte)
 * para autocompletar datos al registrar nuevas reservas.
 */
@RestController
@RequestMapping("/api/v1/huespedes")
@PreAuthorize("hasAnyRole('ADMIN', 'RECEPCIONISTA')")
@RequiredArgsConstructor
public class HuespedController {

    private final HuespedRepository huespedRepo;

    @GetMapping("/buscar")
    @Transactional(readOnly = true)
    public ResponseEntity<HuespedResponseDTO> buscarPorDocumento(
            @RequestParam String tipoDocumento,
            @RequestParam String nroDocumento) {
        TipoDocumento tipo;
        try {
            tipo = TipoDocumento.valueOf(tipoDocumento.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Tipo de documento inválido: debe ser DNI, PASAPORTE o CE.");
        }
        String nro = nroDocumento == null ? "" : nroDocumento.trim().toUpperCase(Locale.ROOT);
        if (nro.isBlank()) {
            return ResponseEntity.noContent().build();
        }
        return huespedRepo.findByTipoDocumentoAndNroDocumento(tipo, nro)
                .map(HuespedResponseDTO::from)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }
}
