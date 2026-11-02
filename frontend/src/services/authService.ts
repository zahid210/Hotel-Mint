import { api, refrescarSesion, type SesionUsuario } from './api'

export interface LoginForm {
    email:    string
    password: string
}

export type AuthResponse = SesionUsuario

export const authService = {
    login: (data: LoginForm) =>
        api.post<AuthResponse>('/auth/login', data).then(r => r.data),

    // Reutiliza la renovación deduplicada del interceptor de Axios.
    refresh: () => refrescarSesion(),

    logout: () =>
        api.post('/auth/logout').then(() => undefined),

    me: () =>
        api.get<AuthResponse>('/auth/me').then(r => r.data),
}
