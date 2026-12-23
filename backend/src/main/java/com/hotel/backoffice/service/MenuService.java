package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.request.MenuItemRequestDTO;
import com.hotel.backoffice.dto.response.MenuItemResponseDTO;
import com.hotel.backoffice.entity.MenuItem;
import com.hotel.backoffice.entity.Pedido.EstadoPedido;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.realtime.RealtimeEventService;
import com.hotel.backoffice.repository.MenuItemRepository;
import com.hotel.backoffice.repository.PedidoItemRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Transactional
public class MenuService {

    private static final int MAX_STOCK = 99_999;

    private final MenuItemRepository    menuRepo;
    private final PedidoItemRepository  pedidoItemRepo;
    private final AuditoriaService      auditoriaService;
    private final RealtimeEventService  realtimeEvents;

    private record VentasProducto(long unidades, BigDecimal ingresos) {}

    @Transactional(readOnly = true)
    @Cacheable(value = CacheConfig.CACHE_MENU, key = "#soloDisponibles")
    public List<MenuItemResponseDTO> listar(boolean soloDisponibles) {
        if (soloDisponibles) {
            return menuRepo.findByDisponibleTrueOrderByNombreAsc().stream()
                    .filter(m -> m.getStock() == null || m.getStock() > 0)
                    .map(MenuItemResponseDTO::from)
                    .toList();
        }

        Map<Integer, VentasProducto> ventasPorProducto = cargarResumenVentas();
        return menuRepo.findAllByOrderByNombreAsc().stream()
                .map(m -> {
                    VentasProducto v = ventasPorProducto.get(m.getId());
                    return v != null
                            ? MenuItemResponseDTO.from(m, v.unidades(), v.ingresos())
                            : MenuItemResponseDTO.from(m);
                })
                .toList();
    }

    @CacheEvict(value = CacheConfig.CACHE_MENU, allEntries = true)
    public MenuItemResponseDTO crear(MenuItemRequestDTO dto) {
        validar(dto);
        String nombre = dto.nombre().trim();
        if (menuRepo.existsByNombreIgnoreCase(nombre)) {
            throw new IllegalArgumentException("Ya existe un producto con el nombre '" + nombre + "'.");
        }
        Integer stock = dto.stock();
        boolean disponible = (stock != null && stock == 0)
                ? false
                : (dto.disponible() != null ? dto.disponible() : true);

        MenuItem item = menuRepo.save(MenuItem.builder()
                .nombre(nombre)
                .descripcion(dto.descripcion() != null && !dto.descripcion().isBlank()
                        ? dto.descripcion().trim() : null)
                .precio(dto.precio())
                .disponible(disponible)
                .stock(stock)
                .build());
        auditoriaService.registrar("CREAR_MENU_ITEM", "MenuItem", item.getId(),
                "Producto '" + item.getNombre() + "' agregado (S/ " + item.getPrecio()
                        + (stock != null ? ", stock=" + stock : ", stock=ilimitado") + ")");
        realtimeEvents.publicar("menu", "auditorias");
        return MenuItemResponseDTO.from(item);
    }

    @CacheEvict(value = CacheConfig.CACHE_MENU, allEntries = true)
    public MenuItemResponseDTO actualizar(Integer id, MenuItemRequestDTO dto) {
        validar(dto);
        MenuItem item = menuRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Producto no encontrado en la tienda: " + id));
        String nombre = dto.nombre().trim();
        if (menuRepo.existsByNombreIgnoreCaseAndIdNot(nombre, id)) {
            throw new IllegalArgumentException("Ya existe un producto con el nombre '" + nombre + "'.");
        }
        Integer stock = dto.stock();
        item.setNombre(nombre);
        item.setDescripcion(dto.descripcion() != null && !dto.descripcion().isBlank()
                ? dto.descripcion().trim() : null);
        item.setPrecio(dto.precio());
        item.setStock(stock);
        if (stock != null && stock == 0) {
            item.setDisponible(false);
        } else if (dto.disponible() != null) {
            item.setDisponible(dto.disponible());
        }
        MenuItem guardado = menuRepo.save(item);
        auditoriaService.registrar("ACTUALIZAR_MENU_ITEM", "MenuItem", guardado.getId(),
                "Producto '" + guardado.getNombre() + "' actualizado (S/ " + guardado.getPrecio()
                        + ", disponible=" + guardado.getDisponible()
                        + ", stock=" + (guardado.getStock() != null ? guardado.getStock() : "ilimitado") + ")");
        realtimeEvents.publicar("menu", "auditorias");
        return construirConVentas(guardado);
    }

    @CacheEvict(value = CacheConfig.CACHE_MENU, allEntries = true)
    public MenuItemResponseDTO cambiarDisponibilidad(Integer id, boolean disponible) {
        MenuItem item = menuRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Producto no encontrado en la tienda: " + id));
        if (disponible && item.getStock() != null && item.getStock() == 0) {
            throw new IllegalArgumentException(
                    "No puedes habilitar '" + item.getNombre()
                            + "' porque su stock está en 0. Repón stock primero.");
        }
        item.setDisponible(disponible);
        MenuItem guardado = menuRepo.save(item);
        auditoriaService.registrar("ACTUALIZAR_MENU_ITEM", "MenuItem", guardado.getId(),
                "Producto '" + guardado.getNombre() + "' marcado como "
                        + (disponible ? "disponible" : "agotado"));
        realtimeEvents.publicar("menu", "auditorias");
        return construirConVentas(guardado);
    }

    // Si el producto ya se usó en algún pedido se desactiva (disponible=false)
    // para preservar el histórico; si no tiene pedidos asociados se elimina.
    @CacheEvict(value = CacheConfig.CACHE_MENU, allEntries = true)
    public void eliminar(Integer id) {
        MenuItem item = menuRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Producto no encontrado en la tienda: " + id));
        if (pedidoItemRepo.existsByMenuItemId(id)) {
            item.setDisponible(false);
            menuRepo.save(item);
            auditoriaService.registrar("DESACTIVAR_MENU_ITEM", "MenuItem", item.getId(),
                    "Producto '" + item.getNombre() + "' desactivado por tener pedidos históricos");
        } else {
            menuRepo.delete(item);
            auditoriaService.registrar("ELIMINAR_MENU_ITEM", "MenuItem", id,
                    "Producto '" + item.getNombre() + "' eliminado del catálogo");
        }
        realtimeEvents.publicar("menu", "auditorias");
    }

    private Map<Integer, VentasProducto> cargarResumenVentas() {
        Map<Integer, VentasProducto> mapa = new HashMap<>();
        for (Object[] fila : pedidoItemRepo.resumenVentasPorProducto(EstadoPedido.ENTREGADO)) {
            Integer menuItemId = ((Number) fila[0]).intValue();
            long unidades = fila[1] == null ? 0L : ((Number) fila[1]).longValue();
            BigDecimal ingresos = fila[2] instanceof BigDecimal bd ? bd : BigDecimal.ZERO;
            mapa.put(menuItemId, new VentasProducto(unidades, ingresos));
        }
        return mapa;
    }

    private MenuItemResponseDTO construirConVentas(MenuItem item) {
        VentasProducto v = cargarResumenVentas().get(item.getId());
        return v != null
                ? MenuItemResponseDTO.from(item, v.unidades(), v.ingresos())
                : MenuItemResponseDTO.from(item);
    }

    private void validar(MenuItemRequestDTO dto) {
        if (dto.nombre() == null || dto.nombre().isBlank()) {
            throw new IllegalArgumentException("El nombre del producto es obligatorio.");
        }
        if (dto.precio() == null || dto.precio().signum() <= 0) {
            throw new IllegalArgumentException("El precio debe ser mayor que cero.");
        }
        if (dto.stock() != null && (dto.stock() < 0 || dto.stock() > MAX_STOCK)) {
            throw new IllegalArgumentException("El stock debe estar entre 0 y " + MAX_STOCK + " unidades.");
        }
    }
}
