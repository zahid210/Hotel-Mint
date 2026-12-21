package com.hotel.backoffice.service;

import com.hotel.backoffice.config.CacheConfig;
import com.hotel.backoffice.dto.request.MenuItemRequestDTO;
import com.hotel.backoffice.dto.response.MenuItemResponseDTO;
import com.hotel.backoffice.entity.MenuItem;
import com.hotel.backoffice.exception.ResourceNotFoundException;
import com.hotel.backoffice.repository.MenuItemRepository;
import com.hotel.backoffice.repository.PedidoItemRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
@Transactional
public class MenuService {

    private final MenuItemRepository    menuRepo;
    private final PedidoItemRepository  pedidoItemRepo;
    private final AuditoriaService      auditoriaService;

    @Transactional(readOnly = true)
    @Cacheable(value = CacheConfig.CACHE_MENU, key = "#soloDisponibles")
    public List<MenuItemResponseDTO> listar(boolean soloDisponibles) {
        List<MenuItem> items = soloDisponibles
                ? menuRepo.findByDisponibleTrueOrderByNombreAsc()
                : menuRepo.findAllByOrderByNombreAsc();
        return items.stream().map(MenuItemResponseDTO::from).toList();
    }

    @CacheEvict(value = CacheConfig.CACHE_MENU, allEntries = true)
    public MenuItemResponseDTO crear(MenuItemRequestDTO dto) {
        validar(dto);
        String nombre = dto.nombre().trim();
        if (menuRepo.existsByNombreIgnoreCase(nombre)) {
            throw new IllegalArgumentException("Ya existe un producto con el nombre '" + nombre + "'.");
        }
        MenuItem item = menuRepo.save(MenuItem.builder()
                .nombre(nombre)
                .descripcion(dto.descripcion() != null && !dto.descripcion().isBlank()
                        ? dto.descripcion().trim() : null)
                .precio(dto.precio())
                .disponible(dto.disponible() != null ? dto.disponible() : true)
                .build());
        auditoriaService.registrar("CREAR_MENU_ITEM", "MenuItem", item.getId(),
                "Producto '" + item.getNombre() + "' agregado (S/ " + item.getPrecio() + ")");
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
        item.setNombre(nombre);
        item.setDescripcion(dto.descripcion() != null && !dto.descripcion().isBlank()
                ? dto.descripcion().trim() : null);
        item.setPrecio(dto.precio());
        if (dto.disponible() != null) {
            item.setDisponible(dto.disponible());
        }
        MenuItem guardado = menuRepo.save(item);
        auditoriaService.registrar("ACTUALIZAR_MENU_ITEM", "MenuItem", guardado.getId(),
                "Producto '" + guardado.getNombre() + "' actualizado (S/ " + guardado.getPrecio()
                        + ", disponible=" + guardado.getDisponible() + ")");
        return MenuItemResponseDTO.from(guardado);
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
    }

    private void validar(MenuItemRequestDTO dto) {
        if (dto.nombre() == null || dto.nombre().isBlank()) {
            throw new IllegalArgumentException("El nombre del producto es obligatorio.");
        }
        if (dto.precio() == null || dto.precio().signum() <= 0) {
            throw new IllegalArgumentException("El precio debe ser mayor que cero.");
        }
    }
}
