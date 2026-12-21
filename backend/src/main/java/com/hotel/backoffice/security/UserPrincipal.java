package com.hotel.backoffice.security;

import com.hotel.backoffice.entity.Usuario.Rol;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * Principal autenticado liviano para el SecurityContext.
 * Evita retener el hash BCrypt en memoria y elimina consultas duplicadas
 * a {@code usuarios} dentro de controladores y servicios.
 */
public record UserPrincipal(
        UUID   id,
        String username,
        String nombre,
        Rol    rol,
        UUID   sessionId
) implements UserDetails {

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + rol.name()));
    }

    @Override
    public String getPassword() {
        return "";
    }

    @Override
    public String getUsername() {
        return username;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return true;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return true;
    }
}
