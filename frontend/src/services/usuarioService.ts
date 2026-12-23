import { api } from './api'

// ── Tipos espejo de UsuarioResponseDTO ────────────────────────
export interface Usuario {
    id:              string
    nombre:          string
    username:        string
    rol:             'ADMIN' | 'RECEPCIONISTA' | 'LIMPIEZA'
    activo:          boolean
    createdAt:       string
    ultimoAcceso:    string | null
    sesionesActivas: number
}

export interface UsuarioForm {
    nombre:   string
    username: string
    password: string
    rol:      Usuario['rol']
}

export interface UsuarioUpdate {
    nombre:   string
    username: string
    rol:      Usuario['rol']
    activo:   boolean
}

export const LABEL_ROL: Record<Usuario['rol'], string> = {
    ADMIN:         'Administrador',
    RECEPCIONISTA: 'Recepcionista',
    LIMPIEZA:      'Limpieza',
}

// ── Servicio ─────────────────────────────────────────────────
export const usuarioService = {
    listar: () =>
        api.get<Usuario[]>('/usuarios').then(r => r.data),

    crear: (data: UsuarioForm) =>
        api.post<Usuario>('/usuarios', data).then(r => r.data),

    actualizar: (id: string, data: UsuarioUpdate) =>
        api.put<Usuario>(`/usuarios/${id}`, data).then(r => r.data),

    resetPassword: (id: string, password: string) =>
        api.patch<Usuario>(`/usuarios/${id}/password`, { password })
            .then(r => r.data),

    cerrarSesiones: (id: string) =>
        api.post<{ revocadas: number }>(`/usuarios/${id}/cerrar-sesiones`)
            .then(r => r.data),
}
