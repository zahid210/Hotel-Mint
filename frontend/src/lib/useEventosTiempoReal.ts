import { useEffect, useRef } from 'react'

export type TemaTiempoReal =
    | 'habitaciones'
    | 'reservas'
    | 'pagos'
    | 'pedidos'
    | 'menu'
    | 'usuarios'
    | 'reportes'
    | 'auditorias'

interface PayloadCambio {
    temas?: string[]
}

const DEBOUNCE_MS = 200

function construirUrlStream(): string {
    const base = (import.meta.env.VITE_API_URL ?? '/api/v1').replace(/\/+$/, '')
    return `${base}/eventos/stream`
}

/**
 * Mantiene una suscripción SSE autenticada al backend para reflejar
 * cambios realizados desde otros roles o dispositivos en tiempo real.
 */
export function useEventosTiempoReal(
    activo: boolean,
    onTemas: (temas: TemaTiempoReal[]) => void,
) {
    const onTemasRef = useRef(onTemas)
    useEffect(() => {
        onTemasRef.current = onTemas
    }, [onTemas])

    useEffect(() => {
        if (!activo || typeof window === 'undefined' || typeof EventSource === 'undefined') {
            return
        }

        let fuente: EventSource | null = null
        let timerDebounce: number | undefined
        const pendientes = new Set<TemaTiempoReal>()
        let desmontado = false

        const despachar = () => {
            timerDebounce = undefined
            if (desmontado || pendientes.size === 0) return
            const lote = Array.from(pendientes)
            pendientes.clear()
            onTemasRef.current(lote)
        }

        const manejarCambio = (ev: Event) => {
            const msg = ev as MessageEvent<string>
            if (!msg.data) return
            try {
                const parsed = JSON.parse(msg.data) as PayloadCambio
                if (!Array.isArray(parsed.temas) || parsed.temas.length === 0) return
                for (const t of parsed.temas) {
                    pendientes.add(t as TemaTiempoReal)
                }
                if (timerDebounce !== undefined) window.clearTimeout(timerDebounce)
                timerDebounce = window.setTimeout(despachar, DEBOUNCE_MS)
            } catch {
                // Ignorar payloads malformados sin interrumpir el stream
            }
        }

        const conectar = () => {
            if (desmontado) return
            if (fuente) {
                fuente.removeEventListener('cambio', manejarCambio)
                fuente.close()
                fuente = null
            }
            const es = new EventSource(construirUrlStream(), { withCredentials: true })
            es.addEventListener('cambio', manejarCambio)
            fuente = es
        }

        conectar()

        // Reconectar si el dispositivo móvil volvió de suspensión o recuperó red
        const onReconectar = () => {
            if (document.visibilityState === 'hidden') return
            if (!fuente || fuente.readyState === EventSource.CLOSED) {
                conectar()
            }
        }
        window.addEventListener('online', onReconectar)
        document.addEventListener('visibilitychange', onReconectar)

        return () => {
            desmontado = true
            window.removeEventListener('online', onReconectar)
            document.removeEventListener('visibilitychange', onReconectar)
            if (timerDebounce !== undefined) window.clearTimeout(timerDebounce)
            if (fuente) {
                fuente.removeEventListener('cambio', manejarCambio)
                fuente.close()
                fuente = null
            }
        }
    }, [activo])
}
