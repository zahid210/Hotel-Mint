package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.request.PedidoRequestDTO;
import com.hotel.backoffice.dto.response.PedidoResponseDTO;
import com.hotel.backoffice.entity.*;
import com.hotel.backoffice.entity.Pago.EstadoPago;
import com.hotel.backoffice.entity.Pedido.EstadoPedido;
import com.hotel.backoffice.entity.Reserva.EstadoReserva;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.realtime.RealtimeEventService;
import com.hotel.backoffice.repository.*;
import com.hotel.backoffice.security.UserPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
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

    private static final int MAX_CANTIDAD_POR_PRODUCTO = 100;

    private final PedidoRepository   pedidoRepo;
    private final ReservaRepository  reservaRepo;
    private final MenuItemRepository menuRepo;
    private final UsuarioRepository  usuarioRepo;
    private final PagoRepository     pagoRepo;
    private final AuditoriaService   auditoriaService;
    private final RealtimeEventService realtimeEvents;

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
    @Cacheable(value = CacheConfig.CACHE_PEDIDOS_STATS, key = "'stats'")
    public EstadisticasPedido estadisticas() {
        long pendiente = 0, entregado = 0, cancelado = 0;
        for (Object[] fila : pedidoRepo.contarPorEstado()) {
            EstadoPedido est = (EstadoPedido) fila[0];
            long cnt = ((Number) fila[1]).longValue();
            switch (est) {
                case PENDIENTE -> pendiente = cnt;
                case ENTREGADO -> entregado = cnt;
                case CANCELADO -> cancelado = cnt;
            }
        }
        return new EstadisticasPedido(pendiente + entregado + cancelado, pendiente, entregado, cancelado);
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
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_PEDIDOS_STATS, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_MENU, allEntries = true)
    })
    public PedidoResponseDTO crear(PedidoRequestDTO dto) {
        // Lock pesimista sobre la reserva: impide carrera con check-out o cancelación simultáneos.
        Reserva reserva = reservaRepo.findWithLockById(dto.reservaId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Reserva no encontrada: " + dto.reservaId()));

        if (reserva.getEstado() != EstadoReserva.CHECKIN) {
            throw new IllegalArgumentException(
                    "Solo se pueden registrar pedidos de tienda para huéspedes con entrada registrada."
            );
        }

        if (dto.items() == null || dto.items().isEmpty()) {
            throw new IllegalArgumentException("Selecciona al menos un producto de la tienda.");
        }

        // 1. Validar cada ítem y agrupar cantidades por producto (controlando máximo acumulado)
        Map<Integer, PedidoRequestDTO.ItemPedido> porProducto = new LinkedHashMap<>();
        for (PedidoRequestDTO.ItemPedido item : dto.items()) {
            if (item == null || item.menuItemId() == null) {
                throw new IllegalArgumentException("Cada ítem del pedido debe indicar un producto válido.");
            }
            if (item.cantidad() == null || item.cantidad() <= 0) {
                throw new IllegalArgumentException("La cantidad de cada ítem debe ser al menos 1.");
            }
            porProducto.merge(item.menuItemId(), item,
                    (a, b) -> new PedidoRequestDTO.ItemPedido(
                            a.menuItemId(), a.cantidad() + b.cantidad()));
        }
        for (PedidoRequestDTO.ItemPedido item : porProducto.values()) {
            if (item.cantidad() > MAX_CANTIDAD_POR_PRODUCTO) {
                throw new IllegalArgumentException(
                        "La cantidad máxima por producto es " + MAX_CANTIDAD_POR_PRODUCTO + ".");
            }
        }

        boolean entregarAhora = Boolean.TRUE.equals(dto.entregarInmediatamente());

        // 2. Cargar todos los productos en una sola consulta SQL (con lock pesimista si se descuenta stock ahora)
        List<MenuItem> listaProductos = entregarAhora
                ? menuRepo.findWithLockByIdIn(porProducto.keySet())
                : menuRepo.findAllById(porProducto.keySet());
        Map<Integer, MenuItem> productos = listaProductos.stream()
                .collect(Collectors.toMap(MenuItem::getId, Function.identity()));

        Pedido nuevo = Pedido.builder()
                .reserva(reserva)
                .usuario(usuarioActual())
                .estado(entregarAhora ? EstadoPedido.ENTREGADO : EstadoPedido.PENDIENTE)
                .notas(dto.notas() != null && !dto.notas().isBlank() ? dto.notas().trim() : null)
                .build();

        BigDecimal total = BigDecimal.ZERO;
        List<MenuItem> modificados = new ArrayList<>();
        for (PedidoRequestDTO.ItemPedido item : porProducto.values()) {
            MenuItem producto = productos.get(item.menuItemId());
            if (producto == null) {
                throw new ResourceNotFoundException(
                        "Producto no encontrado en la tienda: " + item.menuItemId());
            }
            if (!Boolean.TRUE.equals(producto.getDisponible())) {
                throw new IllegalArgumentException(
                        "El producto '" + producto.getNombre() + "' no está disponible.");
            }
            if (producto.getStock() != null && producto.getStock() < item.cantidad()) {
                throw new IllegalArgumentException(
                        "Stock insuficiente para '" + producto.getNombre()
                                + "' (disponible: " + producto.getStock() + ").");
            }

            if (entregarAhora && producto.getStock() != null) {
                int nuevoStock = producto.getStock() - item.cantidad();
                producto.setStock(nuevoStock);
                if (nuevoStock == 0) {
                    producto.setDisponible(false);
                }
                modificados.add(producto);
            }

            PedidoItem pi = PedidoItem.builder()
                    .pedido(nuevo)
                    .menuItem(producto)
                    .nombreItem(producto.getNombre())
                    .cantidad(item.cantidad())
                    .precioUnitario(producto.getPrecio())
                    .build();
            pi.setSubtotal(pi.calcularSubtotal());
            total = total.add(pi.getSubtotal());
            nuevo.getItems().add(pi);
        }
        nuevo.setTotal(total.setScale(2, RoundingMode.HALF_UP));

        if (!modificados.isEmpty()) {
            menuRepo.saveAll(modificados);
        }
        if (entregarAhora) {
            BigDecimal actualCon = reserva.getTotalConsumo() != null
                    ? reserva.getTotalConsumo() : BigDecimal.ZERO;
            reserva.setTotalConsumo(actualCon.add(nuevo.getTotal()).setScale(2, RoundingMode.HALF_UP));
        }

        Pedido guardado = pedidoRepo.save(nuevo);
        auditoriaService.registrar("CREAR_PEDIDO", "Pedido", guardado.getId(),
                "Pedido registrado" + (entregarAhora ? " y entregado" : "")
                        + " para hab. " + reserva.getHabitacion().getNumero()
                        + " por S/ " + guardado.getTotal());
        realtimeEvents.publicar("pedidos", "reservas", "menu", "reportes", "auditorias");
        return PedidoResponseDTO.from(guardado);
    }

    // ── Cambiar estado ───────────────────────────────────────
    @Caching(evict = {
            @CacheEvict(value = CacheConfig.CACHE_PEDIDOS_STATS, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_REPORTES, allEntries = true),
            @CacheEvict(value = CacheConfig.CACHE_MENU, allEntries = true)
    })
    public PedidoResponseDTO cambiarEstado(UUID id, String estado) {
        Pedido ref = pedidoRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Pedido no encontrado: " + id));

        // Orden consistente de locks: Reserva -> Pedido (evita deadlocks con crear/checkout/pagos).
        Reserva reserva = reservaRepo.findWithLockById(ref.getReserva().getId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Reserva no encontrada: " + ref.getReserva().getId()));
        Pedido pedido = pedidoRepo.findWithLockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Pedido no encontrado: " + id));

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

        BigDecimal actualCon = reserva.getTotalConsumo() != null
                ? reserva.getTotalConsumo() : BigDecimal.ZERO;

        if (nuevo == EstadoPedido.ENTREGADO) {
            descontarStockPedido(pedido);
            reserva.setTotalConsumo(actualCon.add(pedido.getTotal())
                    .setScale(2, RoundingMode.HALF_UP));
        } else if (actual == EstadoPedido.ENTREGADO && nuevo == EstadoPedido.CANCELADO) {
            BigDecimal nuevoCon = actualCon.subtract(pedido.getTotal())
                    .max(BigDecimal.ZERO)
                    .setScale(2, RoundingMode.HALF_UP);
            BigDecimal nuevoTotalEstancia = reserva.calcularTotalEstancia()
                    .subtract(actualCon)
                    .add(nuevoCon)
                    .setScale(2, RoundingMode.HALF_UP);
            BigDecimal totalPagado = pagoRepo.sumarPorReservaYEstado(reserva.getId(), EstadoPago.PAGADO);
            if (totalPagado != null && totalPagado.compareTo(nuevoTotalEstancia) > 0) {
                throw new IllegalStateException(
                        "No se puede cancelar este pedido entregado porque su monto ya fue cubierto "
                                + "por pagos registrados (no se admiten reembolsos)."
                );
            }
            reponerStockPedido(pedido);
            reserva.setTotalConsumo(nuevoCon);
        }

        pedido.setEstado(nuevo);
        Pedido guardado = pedidoRepo.save(pedido);
        auditoriaService.registrar("CAMBIO_ESTADO_PEDIDO", "Pedido", guardado.getId(),
                "Pedido hab. " + reserva.getHabitacion().getNumero()
                        + " cambió de " + actual + " a " + nuevo + " (S/ " + guardado.getTotal() + ")");
        realtimeEvents.publicar("pedidos", "reservas", "menu", "reportes", "auditorias");
        return PedidoResponseDTO.from(guardado);
    }

    private void descontarStockPedido(Pedido pedido) {
        Map<Integer, Integer> cantidadesPorItem = cantidadesPorMenuItem(pedido);
        if (cantidadesPorItem.isEmpty()) return;

        List<MenuItem> itemsBloqueados = menuRepo.findWithLockByIdIn(cantidadesPorItem.keySet());
        for (MenuItem m : itemsBloqueados) {
            if (m.getStock() == null) continue;
            int requerido = cantidadesPorItem.getOrDefault(m.getId(), 0);
            if (m.getStock() < requerido) {
                throw new IllegalStateException(
                        "Stock insuficiente para entregar '" + m.getNombre()
                                + "' (disponible: " + m.getStock() + ", pedido: " + requerido + ").");
            }
        }
        List<MenuItem> actualizados = new ArrayList<>();
        for (MenuItem m : itemsBloqueados) {
            if (m.getStock() == null) continue;
            int nuevoStock = m.getStock() - cantidadesPorItem.getOrDefault(m.getId(), 0);
            m.setStock(nuevoStock);
            if (nuevoStock == 0) {
                m.setDisponible(false);
            }
            actualizados.add(m);
        }
        if (!actualizados.isEmpty()) {
            menuRepo.saveAll(actualizados);
        }
    }

    private void reponerStockPedido(Pedido pedido) {
        Map<Integer, Integer> cantidadesPorItem = cantidadesPorMenuItem(pedido);
        if (cantidadesPorItem.isEmpty()) return;

        List<MenuItem> itemsBloqueados = menuRepo.findWithLockByIdIn(cantidadesPorItem.keySet());
        List<MenuItem> actualizados = new ArrayList<>();
        for (MenuItem m : itemsBloqueados) {
            if (m.getStock() == null) continue;
            int anterior = m.getStock();
            int devuelto = cantidadesPorItem.getOrDefault(m.getId(), 0);
            m.setStock(anterior + devuelto);
            if (anterior == 0 && !Boolean.TRUE.equals(m.getDisponible())) {
                m.setDisponible(true);
            }
            actualizados.add(m);
        }
        if (!actualizados.isEmpty()) {
            menuRepo.saveAll(actualizados);
        }
    }

    private Map<Integer, Integer> cantidadesPorMenuItem(Pedido pedido) {
        Map<Integer, Integer> mapa = new LinkedHashMap<>();
        for (PedidoItem pi : pedido.getItems()) {
            if (pi.getMenuItem() == null || pi.getMenuItem().getId() == null) continue;
            mapa.merge(pi.getMenuItem().getId(), pi.getCantidad(), Integer::sum);
        }
        return mapa;
    }

    private Usuario usuarioActual() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getName())) {
            throw new IllegalArgumentException("Sesión no válida.");
        }
        if (auth.getPrincipal() instanceof UserPrincipal principal) {
            return usuarioRepo.getReferenceById(principal.id());
        }
        String username = auth.getName();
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
