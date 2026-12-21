import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'
import { useAuthStore } from '@/store/useAuthStore'

// ── Error sentinel para sesión expirada ───────────────────────
export class SesionExpiradaError extends Error {
    constructor() {
        super('Sesión expirada')
        this.name = 'SesionExpiradaError'
    }
}

export class ApiError extends Error {
    status?: number
    codigo?: string
    constructor(mensaje: string, status?: number, codigo?: string) {
        super(mensaje)
        this.name = 'ApiError'
        this.status = status
        this.codigo = codigo
    }
}

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL ?? '/api/v1',
    timeout: 10000,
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

/** Obtiene o renueva la cookie CSRF antes de una petición mutante. */
async function asegurarCsrf(forzar = false): Promise<void> {
    if (!forzar && leerCookie('XSRF-TOKEN')) return
    if (!csrfPromise) {
        csrfPromise = api.get('/auth/csrf')
            .then(() => undefined)
            .finally(() => { csrfPromise = null })
    }
    await csrfPromise
}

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

type Reintentable = InternalAxiosRequestConfig & { _retry?: boolean; _csrfRetry?: boolean }

function extraerMensajeError(error: AxiosError): { mensaje: string; codigo?: string } {
    if (error.code === 'ECONNABORTED') {
        return { mensaje: 'La solicitud tardó demasiado. Intenta nuevamente.', codigo: 'TIMEOUT' }
    }
    const data = error.response?.data as
        | string
        | { codigo?: string; mensaje?: string; message?: string; detail?: string; error?: string }
        | undefined

    if (typeof data === 'string') {
        const limpio = data.trim()
        // Evita mostrar HTML crudo de proxies (502/504) o cadenas vacías
        if (!limpio || limpio.startsWith('<')) {
            return { mensaje: 'El servidor no respondió correctamente. Intenta nuevamente.' }
        }
        return { mensaje: limpio.slice(0, 240) }
    }

    const msg = data?.mensaje ?? data?.message ?? data?.detail ?? data?.error
    if (msg && msg.trim()) {
        return { mensaje: msg.trim(), codigo: data?.codigo }
    }
    return { mensaje: 'Error de conexión con el servidor', codigo: data?.codigo }
}

// ── Manejo global de errores, CSRF y refresh transparente ─────
api.interceptors.response.use(
    (res) => res,
    async (error: AxiosError) => {
        if (axios.isCancel(error)) {
            return Promise.reject(error)
        }
        const config = error.config as Reintentable | undefined
        const url    = config?.url ?? ''
        const status = error.response?.status

        const esAuth = url.includes('/auth/login')
            || url.includes('/auth/refresh')
            || url.includes('/auth/logout')
            || url.includes('/auth/csrf')

        // Recuperación automática ante token CSRF vencido o desincronizado
        const bodyCodigo = typeof error.response?.data === 'object' && error.response?.data !== null
            ? (error.response.data as { codigo?: string }).codigo
            : undefined
        if (status === 403 && bodyCodigo === 'CSRF_INVALIDO' && config && !config._csrfRetry) {
            config._csrfRetry = true
            try {
                await asegurarCsrf(true)
                const nuevoCsrf = leerCookie('XSRF-TOKEN')
                if (nuevoCsrf) config.headers['X-XSRF-TOKEN'] = nuevoCsrf
                return api(config)
            } catch {
                // Cae al manejo estándar de error
            }
        }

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

        if (status === 401 && !esAuth) {
            useAuthStore.getState().logout()
            return Promise.reject(new SesionExpiradaError())
        }

        const { mensaje, codigo } = extraerMensajeError(error)
        return Promise.reject(new ApiError(mensaje, status, codigo))
    }
)

// ── Tiempo del servidor (cacheado 5 min con deduplicación) ────
export interface ServerTime {
    fecha:     string
    fechaHora: string
    hora:      number
    minuto:    number
    zona:      string
}

const SERVER_TIME_TTL_MS = 5 * 60 * 1000
let serverTimeCache: { data: ServerTime; fetchedAt: number } | null = null
let serverTimeInFlight: Promise<ServerTime> | null = null

export const getServerTime = (forzar = false): Promise<ServerTime> => {
    const ahora = Date.now()
    if (!forzar && serverTimeCache && ahora - serverTimeCache.fetchedAt < SERVER_TIME_TTL_MS) {
        return Promise.resolve(serverTimeCache.data)
    }
    if (!serverTimeInFlight) {
        serverTimeInFlight = api.get<ServerTime>('/server/time')
            .then(r => {
                serverTimeCache = { data: r.data, fetchedAt: Date.now() }
                return r.data
            })
            .finally(() => { serverTimeInFlight = null })
    }
    return serverTimeInFlight
}
