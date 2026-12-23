package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.request.PagoRequestDTO;
import com.hotel.backoffice.dto.response.CuentaReservaDTO;
import com.hotel.backoffice.dto.response.PagoResponseDTO;
import com.hotel.backoffice.entity.Pago;
import com.hotel.backoffice.entity.Pago.EstadoPago;
import com.hotel.backoffice.entity.Pago.MetodoPago;
import com.hotel.backoffice.entity.Reserva;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.entity.Usuario;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.realtime.RealtimeEventService;
import com.hotel.backoffice.repository.PagoRepository;
import com.hotel.backoffice.repository.ReservaRepository;
import com.hotel.backoffice.repository.UsuarioRepository;
import com.hotel.backoffice.security.UserPrincipal;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional
public class PagoService {

    private final PagoRepository    pagoRepo;
    private final ReservaRepository reservaRepo;
    private final UsuarioRepository usuarioRepo;
    private final AuditoriaService     auditoriaService;
    private final RealtimeEventService realtimeEvents;
    private final Clock                clock;

    // ── Registrar un pago para una reserva ────────────────────
    @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true)
    public PagoResponseDTO registrarPago(UUID reservaId, PagoRequestDTO dto) {
        // Lock pesimista sobre la reserva para serializar pagos concurrentes
        // y garantizar que no se exceda el saldo pendiente.
        Reserva reserva = reservaRepo.findWithLockById(reservaId)
                .orElseThrow(() -> new ResourceNotFoundException("Reserva no encontrada: " + reservaId));

        if (reserva.getEstado() == EstadoReserva.CANCELADA) {
            throw new IllegalStateException("No se pueden registrar pagos en una reserva cancelada.");
        }

        BigDecimal monto = dto.monto().setScale(2, RoundingMode.HALF_UP);
        BigDecimal totalEstancia = reserva.calcularTotalEstancia();
        BigDecimal totalPagado = pagoRepo.sumarPorReservaYEstado(reservaId, EstadoPago.PAGADO);
        BigDecimal saldoPendiente = totalEstancia.subtract(totalPagado).max(BigDecimal.ZERO)
                .setScale(2, RoundingMode.HALF_UP);

        if (saldoPendiente.compareTo(BigDecimal.ZERO) == 0) {
            throw new IllegalStateException("La reserva ya se encuentra pagada completamente.");
        }
        if (monto.compareTo(saldoPendiente) > 0) {
            throw new IllegalArgumentException(
                    "El monto (S/ " + monto + ") excede el saldo pendiente de S/ " + saldoPendiente + "."
            );
        }

        MetodoPago metodo = (dto.metodoPago() == null || dto.metodoPago().isBlank())
                ? MetodoPago.EFECTIVO
                : MetodoPago.valueOf(dto.metodoPago().trim().toUpperCase(Locale.ROOT));

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        Usuario usuario = null;
        if (auth != null && auth.isAuthenticated() && !"anonymousUser".equals(auth.getName())) {
            if (auth.getPrincipal() instanceof UserPrincipal principal) {
                usuario = usuarioRepo.getReferenceById(principal.id());
            } else {
                usuario = usuarioRepo.findByUsername(auth.getName()).orElse(null);
            }
        }

        String referencia = dto.referencia() != null && !dto.referencia().isBlank()
                ? dto.referencia().trim() : null;

        Pago pago = Pago.builder()
                .reserva(reserva)
                .monto(monto)
                .metodoPago(metodo)
                .estadoPago(EstadoPago.PAGADO)
                .referencia(referencia)
                .fechaPago(LocalDateTime.now(clock))
                .usuario(usuario)
                .build();

        Pago guardado = pagoRepo.save(pago);

        auditoriaService.registrar("REGISTRO_PAGO", "Pago", guardado.getId(),
                "Pago de S/ " + guardado.getMonto() + " registrado para reserva en hab. "
                        + reserva.getHabitacion().getNumero());

        realtimeEvents.publicar("reservas", "pagos", "reportes", "auditorias");

        return PagoResponseDTO.from(guardado);
    }

    // ── Listar pagos de una reserva ──────────────────────────
    @Transactional(readOnly = true)
    public List<PagoResponseDTO> listarPorReserva(UUID reservaId) {
        return pagoRepo.findByReservaIdOrderByFechaPagoDesc(reservaId)
                .stream()
                .map(PagoResponseDTO::from)
                .toList();
    }

    // ── Obtener estado de cuenta consolidado ─────────────────
    @Transactional(readOnly = true)
    public CuentaReservaDTO obtenerEstadoCuenta(UUID reservaId) {
        Reserva reserva = reservaRepo.findById(reservaId)
                .orElseThrow(() -> new ResourceNotFoundException("Reserva no encontrada: " + reservaId));

        BigDecimal totalEstancia = reserva.calcularTotalEstancia().setScale(2, RoundingMode.HALF_UP);
        BigDecimal totalConsumo = (reserva.getTotalConsumo() != null ? reserva.getTotalConsumo() : BigDecimal.ZERO)
                .setScale(2, RoundingMode.HALF_UP);

        List<Pago> listaPagos = pagoRepo.findByReservaIdOrderByFechaPagoDesc(reservaId);
        BigDecimal totalPagado = listaPagos.stream()
                .filter(p -> p.getEstadoPago() == EstadoPago.PAGADO)
                .map(Pago::getMonto)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);

        BigDecimal saldoPendiente = totalEstancia.subtract(totalPagado)
                .max(BigDecimal.ZERO)
                .setScale(2, RoundingMode.HALF_UP);

        boolean pagadoCompletamente = totalPagado.compareTo(totalEstancia) >= 0;

        List<PagoResponseDTO> pagos = listaPagos.stream()
                .map(PagoResponseDTO::from)
                .toList();

        return new CuentaReservaDTO(
                reserva.getId(),
                reserva.getHabitacion().getNumero(),
                reserva.getHuesped().getNombre() + " " + reserva.getHuesped().getApellido(),
                reserva.getEstado().name(),
                totalEstancia,
                totalConsumo,
                totalPagado,
                saldoPendiente,
                pagadoCompletamente,
                pagos
        );
    }
}
