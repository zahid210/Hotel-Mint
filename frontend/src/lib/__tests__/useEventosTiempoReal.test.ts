import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useEventosTiempoReal, type TemaTiempoReal } from '../useEventosTiempoReal'

class FakeEventSource {
    static instances: FakeEventSource[] = []
    static CLOSED = 2
    readyState = 1
    url: string
    options?: EventSourceInit
    private listeners = new Map<string, Set<EventListener>>()
    closed = false

    constructor(url: string, options?: EventSourceInit) {
        this.url = url
        this.options = options
        FakeEventSource.instances.push(this)
    }

    addEventListener(type: string, listener: EventListener) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set())
        this.listeners.get(type)!.add(listener)
    }

    removeEventListener(type: string, listener: EventListener) {
        this.listeners.get(type)?.delete(listener)
    }

    emit(type: string, data: string) {
        const ev = new MessageEvent(type, { data })
        this.listeners.get(type)?.forEach(fn => fn(ev))
    }

    close() {
        this.closed = true
        this.readyState = FakeEventSource.CLOSED
    }
}

describe('useEventosTiempoReal', () => {
    const originalEventSource = globalThis.EventSource

    beforeEach(() => {
        vi.useFakeTimers()
        FakeEventSource.instances = []
        vi.stubGlobal('EventSource', FakeEventSource)
    })

    afterEach(() => {
        vi.useRealTimers()
        if (originalEventSource) {
            vi.stubGlobal('EventSource', originalEventSource)
        } else {
            vi.unstubAllGlobals()
        }
    })

    it('no abre EventSource cuando activo es false', () => {
        const onTemas = vi.fn()
        renderHook(() => useEventosTiempoReal(false, onTemas))
        expect(FakeEventSource.instances).toHaveLength(0)
    })

    it('agrupa y aplica debounce a los temas recibidos y cierra la conexión al desmontar', () => {
        const recibidos: TemaTiempoReal[][] = []
        const { unmount } = renderHook(() =>
            useEventosTiempoReal(true, (temas) => recibidos.push(temas))
        )

        expect(FakeEventSource.instances).toHaveLength(1)
        const es = FakeEventSource.instances[0]
        expect(es.url).toMatch(/\/eventos\/stream$/)
        expect(es.options?.withCredentials).toBe(true)

        act(() => {
            es.emit('cambio', JSON.stringify({ temas: ['habitaciones', 'reservas'] }))
            es.emit('cambio', JSON.stringify({ temas: ['reservas', 'pagos'] }))
            es.emit('cambio', '{json-roto')
        })

        // Antes del debounce de 200ms no dispara
        expect(recibidos).toHaveLength(0)

        act(() => {
            vi.advanceTimersByTime(250)
        })

        expect(recibidos).toHaveLength(1)
        expect(recibidos[0].sort()).toEqual(['habitaciones', 'pagos', 'reservas'])

        unmount()
        expect(es.closed).toBe(true)
    })
})
