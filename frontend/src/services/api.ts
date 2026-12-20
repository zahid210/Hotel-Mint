import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'
import { useAuthStore } from '@/store/useAuthStore'

// ── Error sentinel para sesión expirada ───────────────────────
// Los componentes lo identifican y no muestran UI de error.
// PrivateRoute toma el control cuando isAuth cambia a false.
export class SesionExpiradaError extends Error {
    constructor() {
        super('Sesión expirada')
        this.name = 'SesionExpiradaError'
    }
}

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL ?? '/api/v1',
    timeout: 10000,
    // La sesión viaja en cookies HttpOnly; Axios debe incluirlas.
    withCredentials: true,
    xsrfCookieName: 'XSRF-TOKEN',
    xsrfHeaderName: 'X-XSRF-TOKEN',
    headers: { 'Content-Type': 'application/json' },
})

const METODOS_MUTANTES = new Set(['post', 'put', 'patch', 'delete'])

function leerCookie(nombre: string): string | null {
    if (typeof document === 'undefined') return null
    const prefijo = `${nombre}=`
    const cookie = document.cookie.split(';').map(c => c.trim()).find(c => c.startsWith(prefijo))
    return cookie ? decodeURIComponent(cookie.substring(prefijo.length)) : null
}

let csrfPromise: Promise<void> | null = null

/** Obtiene la cookie CSRF antes de la primera petición mutante. */
async function asegurarCsrf(): Promise<void> {
    if (leerCookie('XSRF-TOKEN')) return
    if (!csrfPromise) {
        csrfPromise = api.get('/auth/csrf')
            .then(() => undefined)
            .finally(() => { csrfPromise = null })
    }
    await csrfPromise
}

// ── CSRF para peticiones que modifican estado ─────────────────
api.interceptors.request.use(async (config) => {
    const metodo = (config.method ?? 'get').toLowerCase()
    if (METODOS_MUTANTES.has(metodo) && !leerCookie('XSRF-TOKEN')) {
        await asegurarCsrf()
    }
    const csrf = leerCookie('XSRF-TOKEN')
    if (csrf) config.headers['X-XSRF-TOKEN'] = csrf
    return config
})

export interface SesionUsuario {
    username: string
    nombre:   string
    rol:      string
}

/** Forma estándar de una página de Spring Data. */
export interface Pagina<T> {
    content:       T[]
    totalElements: number
    totalPages:    number
    number:        number
    size:          number
    first:         boolean
    last:          boolean
}

let refreshPromise: Promise<SesionUsuario> | null = null

/**
 * Renueva el access token usando el refresh token HttpOnly.
 * Deduplica llamadas concurrentes (React StrictMode, 401 simultáneos):
 * dos rotaciones en paralelo invalidarían el refresh token recién emitido.
 */
export function refrescarSesion(): Promise<SesionUsuario> {
    if (!refreshPromise) {
        refreshPromise = api.post<SesionUsuario>('/auth/refresh')
            .then(({ data }) => {
                useAuthStore.getState().setAuth(data.username, data.nombre, data.rol)
                return data
            })
            .finally(() => { refreshPromise = null })
    }
    return refreshPromise
}

type Reintentable = InternalAxiosRequestConfig & { _retry?: boolean }

// ── Manejo global de errores y refresh transparente ───────────
api.interceptors.response.use(
    (res) => res,
    async (error: AxiosError) => {
        const config = error.config as Reintentable | undefined
        const url    = config?.url ?? ''
        const status = error.response?.status

        const esAuth = url.includes('/auth/login')
            || url.includes('/auth/refresh')
            || url.includes('/auth/csrf')

        if (status === 401 && config && !esAuth && !config._retry) {
            config._retry = true
            try {
                await refrescarSesion()
                return api(config)
            } catch {
                useAuthStore.getState().logout()
                return Promise.reject(new SesionExpiradaError())
            }
        }

        // 401 sin posibilidad de refresh → cerrar sesión.
        // Un 403 (SIN_PERMISOS) NO invalida la sesión.
        if (status === 401 && !esAuth) {
            useAuthStore.getState().logout()
            return Promise.reject(new SesionExpiradaError())
        }

        const data = error.response?.data as
            | string
            | { mensaje?: string; message?: string; detail?: string; error?: string }
            | undefined
        const mensaje = (typeof data === 'string'
            ? data
            : (data?.mensaje ?? data?.message ?? data?.detail ?? data?.error)) ?? 'Error de conexión'
        return Promise.reject(new Error(mensaje))
    }
)

// ── Tiempo del servidor ───────────────────────────────────────
export interface ServerTime {
    fecha:     string
    fechaHora: string
    hora:      number
    minuto:    number
    zona:      string
}

export const getServerTime = (): Promise<ServerTime> =>
    api.get<ServerTime>('/server/time').then(r => r.data)
