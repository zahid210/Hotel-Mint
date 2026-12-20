package com.hotel.backoffice.service;

import com.hotel.backoffice.dto.request.PedidoRequestDTO;
import com.hotel.backoffice.dto.response.PedidoResponseDTO;
import com.hotel.backoffice.entity.*;
import com.hotel.backoffice.entity.Pedido.EstadoPedido;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional
public class PedidoService {

    private final PedidoRepository     pedidoRepo;
    private final ReservaRepository    reservaRepo;
    private final MenuItemRepository   menuRepo;
    private final UsuarioRepository    usuarioRepo;
    private final AuditoriaService     auditoriaService;

    // ── Listar ───────────────────────────────────────────────
    @Transactional(readOnly = true)
    public List<PedidoResponseDTO> listar(String estado, UUID reservaId) {
        if (reservaId != null) {
            return pedidoRepo.findByReservaIdOrderByCreatedAtDesc(reservaId)
                    .stream().map(PedidoResponseDTO::from).toList();
        }
        if (estado != null && !estado.isBlank()) {
            return pedidoRepo.findByEstadoOrderByCreatedAtDesc(parseEstado(estado))
                    .stream().map(PedidoResponseDTO::from).toList();
        }
        return pedidoRepo.findAllByOrderByCreatedAtDesc()
                .stream().map(PedidoResponseDTO::from).toList();
    }

    @Transactional(readOnly = true)
    public Page<PedidoResponseDTO> listarPaginado(
            String estado, List<String> estados, String q, int page, int size) {
        int boundedSize = Math.min(Math.max(size, 1), 100);
        Pageable pageable = PageRequest.of(
                Math.max(page, 0), boundedSize, Sort.by("createdAt").descending());

        List<EstadoPedido> filtro = parsearEstados(estado, estados);
        String texto = normalizarBusqueda(q);
        return pedidoRepo.buscar(filtro.isEmpty(), filtro, texto, pageable)
                .map(PedidoResponseDTO::from);
    }

    public record EstadisticasPedido(long todos, long pendiente, long entregado, long cancelado) {}

    @Transactional(readOnly = true)
    public EstadisticasPedido estadisticas() {
        return new EstadisticasPedido(
                pedidoRepo.count(),
                pedidoRepo.countByEstado(EstadoPedido.PENDIENTE),
                pedidoRepo.countByEstado(EstadoPedido.ENTREGADO),
                pedidoRepo.countByEstado(EstadoPedido.CANCELADO)
        );
    }

    private List<EstadoPedido> parsearEstados(String estado, List<String> estados) {
        LinkedHashSet<EstadoPedido> set = new LinkedHashSet<>();
        if (estado != null && !estado.isBlank()) {
            for (String valor : estado.split(",")) {
                set.add(parseEstado(valor));
            }
        }
        if (estados != null) {
            for (String valor : estados) {
                if (valor == null || valor.isBlank()) continue;
                for (String parte : valor.split(",")) {
                    set.add(parseEstado(parte));
                }
            }
        }
        return List.copyOf(set);
    }

    private static String normalizarBusqueda(String q) {
        if (q == null || q.isBlank()) return "";
        String escapado = q.trim().toLowerCase(Locale.ROOT)
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
        return "%" + escapado + "%";
    }

    @Transactional(readOnly = true)
    public PedidoResponseDTO obtener(UUID id) {
        return pedidoRepo.findById(id)
                .map(PedidoResponseDTO::from)
                .orElseThrow(() -> new ResourceNotFoundException("Pedido no encontrado: " + id));
    }

    // ── Crear pedido ─────────────────────────────────────────
    public PedidoResponseDTO crear(PedidoRequestDTO dto) {
        Reserva reserva = reservaRepo.findById(dto.reservaId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Reserva no encontrada: " + dto.reservaId()));

        // Un pedido solo tiene sentido si el huésped está en la habitación
        if (reserva.getEstado() != EstadoReserva.CHECKIN) {
            throw new IllegalArgumentException(
                    "Solo se pueden pedir viandas a huéspedes con entrada registrada."
            );
        }

        if (dto.items() == null || dto.items().isEmpty()) {
            throw new IllegalArgumentException("Selecciona al menos un plato del menú.");
        }

        // 1. Validar estrictamente cada ítem y agrupar cantidades por plato
        Map<Integer, PedidoRequestDTO.ItemPedido> porPlato = new LinkedHashMap<>();
        for (PedidoRequestDTO.ItemPedido item : dto.items()) {
            if (item == null || item.menuItemId() == null) {
                throw new IllegalArgumentException("Cada ítem del pedido debe indicar un plato válido.");
            }
            if (item.cantidad() == null || item.cantidad() <= 0) {
                throw new IllegalArgumentException("La cantidad de cada ítem debe ser al menos 1.");
            }
            porPlato.merge(item.menuItemId(), item,
                    (a, b) -> new PedidoRequestDTO.ItemPedido(
                            a.menuItemId(), a.cantidad() + b.cantidad()));
        }

        // 2. Cargar todos los platos en una sola consulta SQL (sin N+1)
        Map<Integer, MenuItem> platos = menuRepo.findAllById(porPlato.keySet()).stream()
                .collect(Collectors.toMap(MenuItem::getId, Function.identity()));

        Pedido nuevo = Pedido.builder()
                .reserva(reserva)
                .habitacion(reserva.getHabitacion())
                .usuario(usuarioActual())
                .estado(EstadoPedido.PENDIENTE)
                .notas(dto.notas() != null && !dto.notas().isBlank() ? dto.notas().trim() : null)
                .build();

        BigDecimal total = BigDecimal.ZERO;
        for (PedidoRequestDTO.ItemPedido item : porPlato.values()) {
            MenuItem plato = platos.get(item.menuItemId());
            if (plato == null) {
                throw new ResourceNotFoundException(
                        "Plato no encontrado en el menú: " + item.menuItemId());
            }
            if (!Boolean.TRUE.equals(plato.getDisponible())) {
                throw new IllegalArgumentException(
                        "El plato '" + plato.getNombre() + "' no está disponible.");
            }

            PedidoItem pi = PedidoItem.builder()
                    .pedido(nuevo)
                    .menuItem(plato)
                    .cantidad(item.cantidad())
                    .precioUnitario(plato.getPrecio())
                    .build();
            pi.setSubtotal(pi.calcularSubtotal());
            total = total.add(pi.getSubtotal());
            nuevo.getItems().add(pi);
        }
        nuevo.setTotal(total.setScale(2, RoundingMode.HALF_UP));

        Pedido guardado = pedidoRepo.save(nuevo);
        auditoriaService.registrar("CREAR_PEDIDO", "Pedido", guardado.getId(),
                "Pedido registrado para hab. " + reserva.getHabitacion().getNumero()
                        + " por S/ " + guardado.getTotal());
        return PedidoResponseDTO.from(guardado);
    }

    // ── Cambiar estado ───────────────────────────────────────
    //  PENDIENTE → ENTREGADO: se suma el total al consumo de la reserva
    //  PENDIENTE → CANCELADO: sin efecto
    //  ENTREGADO → CANCELADO: solo si la reserva sigue en CHECKIN (evita alterar cuentas cerradas)
    public PedidoResponseDTO cambiarEstado(UUID id, String estado) {
        Pedido pedido = pedidoRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Pedido no encontrado: " + id));
        EstadoPedido nuevo = parseEstado(estado);
        EstadoPedido actual = pedido.getEstado();

        if (nuevo == EstadoPedido.PENDIENTE) {
            throw new IllegalArgumentException("No se puede volver a poner un pedido como pendiente.");
        }
        if (nuevo == actual && actual != EstadoPedido.ENTREGADO) {
            throw new IllegalArgumentException("El pedido ya está " + actual.name() + ".");
        }
        if (actual == EstadoPedido.ENTREGADO && nuevo == EstadoPedido.ENTREGADO) {
            throw new IllegalArgumentException("El pedido ya fue entregado.");
        }
        if (actual == EstadoPedido.CANCELADO) {
            throw new IllegalArgumentException("Un pedido cancelado no se puede modificar.");
        }

        Reserva reserva = reservaRepo.findWithLockById(pedido.getReserva().getId())
                .orElse(pedido.getReserva());

        // Solo se permite entregar o revertir consumo mientras el huésped sigue en hotel.
        if (nuevo == EstadoPedido.ENTREGADO
                && reserva.getEstado() != EstadoReserva.CHECKIN) {
            throw new IllegalArgumentException(
                    "No se puede entregar el pedido: el huésped ya no está en la habitación."
            );
        }
        if (actual == EstadoPedido.ENTREGADO && nuevo == EstadoPedido.CANCELADO
                && reserva.getEstado() != EstadoReserva.CHECKIN) {
            throw new IllegalStateException(
                    "No se puede cancelar un pedido entregado de una reserva ya cerrada ("
                            + reserva.getEstado() + ")."
            );
        }

        pedido.setEstado(nuevo);

        // Actualizar consumo acumulado de la reserva
        BigDecimal actualCon = reserva.getTotalConsumo() != null
                ? reserva.getTotalConsumo() : BigDecimal.ZERO;

        if (nuevo == EstadoPedido.ENTREGADO) {
            reserva.setTotalConsumo(actualCon.add(pedido.getTotal())
                    .setScale(2, RoundingMode.HALF_UP));
        } else if (actual == EstadoPedido.ENTREGADO && nuevo == EstadoPedido.CANCELADO) {
            BigDecimal nuevoCon = actualCon.subtract(pedido.getTotal())
                    .max(BigDecimal.ZERO);
            reserva.setTotalConsumo(nuevoCon.setScale(2, RoundingMode.HALF_UP));
        }

        Pedido guardado = pedidoRepo.save(pedido);
        auditoriaService.registrar("CAMBIO_ESTADO_PEDIDO", "Pedido", guardado.getId(),
                "Pedido hab. " + reserva.getHabitacion().getNumero()
                        + " cambió de " + actual + " a " + nuevo + " (S/ " + guardado.getTotal() + ")");
        return PedidoResponseDTO.from(guardado);
    }

    private Usuario usuarioActual() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        String username = (auth != null) ? auth.getName() : null;
        if (username == null) {
            throw new IllegalArgumentException("Sesión no válida.");
        }
        return usuarioRepo.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Usuario no encontrado: " + username));
    }

    private EstadoPedido parseEstado(String estado) {
        try {
            return EstadoPedido.valueOf(estado.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(
                    "Estado inválido: debe ser PENDIENTE, ENTREGADO o CANCELADO.");
        }
    }
}
