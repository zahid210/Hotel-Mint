import { create } from 'zustand'

interface AuthState {
    username: string | null
    nombre:   string | null
    rol:      string | null
    isAuth:   boolean

    setAuth: (username: string, nombre: string, rol: string) => void
    logout:  () => void
}

/**
 * Estado de sesión en memoria. El JWT vive exclusivamente en cookies
 * HttpOnly del backend; nunca se persiste en localStorage ni se expone a JS.
 * Al recargar la página, PrivateRoute restaura la sesión con /auth/refresh.
 */
export const useAuthStore = create<AuthState>()((set) => ({
    username: null,
    nombre:   null,
    rol:      null,
    isAuth:   false,

    setAuth: (username, nombre, rol) =>
        set({ username, nombre, rol, isAuth: true }),

    logout: () =>
        set({ username: null, nombre: null, rol: null, isAuth: false }),
}))
