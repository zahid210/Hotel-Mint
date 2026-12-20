package com.hotel.backoffice.repository;

import com.hotel.backoffice.entity.Usuario;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;
import java.util.UUID;

public interface UsuarioRepository extends JpaRepository<Usuario, UUID> {
    Optional<Usuario> findByUsername(String username);
    long countByRolAndActivoTrue(Usuario.Rol rol);
}