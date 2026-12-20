package com.hotel.backoffice.controller;

import com.hotel.backoffice.dto.response.ReporteDTO.ReporteCompleto;
import com.hotel.backoffice.service.ReporteService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;

@RestController
@RequestMapping("/api/v1/reportes")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class ReporteController {

    private final ReporteService service;
    private final Clock clock;

    // ── Reporte por rango de fechas ───────────────────────────
    // GET /api/v1/reportes?inicio=2026-03-01&fin=2026-03-31
    @GetMapping
    public ResponseEntity<ReporteCompleto> reporte(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
            LocalDate inicio,

            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
            LocalDate fin) {
        return ResponseEntity.ok(service.generarReporte(inicio, fin));
    }

    // ── Atajos de períodos comunes ────────────────────────────
    @GetMapping("/hoy")
    public ResponseEntity<ReporteCompleto> hoy() {
        LocalDate hoy = LocalDate.now(clock);
        return ResponseEntity.ok(service.generarReporte(hoy, hoy));
    }

    @GetMapping("/semana")
    public ResponseEntity<ReporteCompleto> semanaActual() {
        LocalDate hoy = LocalDate.now(clock);
        LocalDate inicio = hoy.with(DayOfWeek.MONDAY);
        return ResponseEntity.ok(service.generarReporte(inicio, hoy));
    }

    @GetMapping("/mes")
    public ResponseEntity<ReporteCompleto> mesActual() {
        LocalDate hoy = LocalDate.now(clock);
        LocalDate inicio = hoy.withDayOfMonth(1);
        return ResponseEntity.ok(service.generarReporte(inicio, hoy));
    }
}
