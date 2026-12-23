import { esSesionExpirada } from '@/lib/esErrorSesion'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { habitacionService, Habitacion } from '@/services/habitacionService'
import {
    reservaService,
    type Reserva,
    type ExtenderReservaPayload,
    type CambiarHabitacionPayload,
} from '@/services/reservaService'
import { getServerTime } from '@/services/api'
import { useAuthStore } from '@/store/useAuthStore'

export interface HabitacionConReserva extends Habitacion {
    reservaActiva: Reserva | null
    excedida:      boolean
}

const RESERVA_A_HAB: Partial<Record<string, Habitacion['estado']>> = {
    CHECKIN:  'OCUPADA',
    CHECKOUT: 'LIMPIEZA',
}

export function useDashboard(refreshSignal = 0, activa = true) {
    const [habitaciones,   setHabitaciones]   = useState<Habitacion[]>([])
    const [reservas,       setReservas]       = useState<Reserva[]>([])
    const [cargadoInicial, setCargadoInicial] = useState(false)
    const [refrescando,    setRefrescando]    = useState(false)
    const [error,          setError]          = useState<string | null>(null)
    const [procesando,     setProcesando]     = useState<string | null>(null)

    const [HOY, setHOY] = useState<string>(
        () => new Date().toISOString().split('T')[0]
    )

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)
    const prevSignalRef = useRef(refreshSignal)
    const dirtyRef = useRef(false)

    const cargar = useCallback(async (manual = false) => {
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const puedeVerReservas = useAuthStore.getState().rol !== 'LIMPIEZA'
            const [habs, revs, tiempo] = await Promise.all([
                habitacionService.listarTodas(),
                puedeVerReservas ? reservaService.listarActivas() : Promise.resolve([] as Reserva[]),
                getServerTime(),
            ])
            if (id !== secuencia.current) return
            setHabitaciones(habs)
            setReservas(revs)
            setHOY(tiempo.fecha)
            yaCargoRef.current = true
            setCargadoInicial(true)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            if (id !== secuencia.current) return
            setError(e instanceof Error ? e.message : 'Error de conexión')
            yaCargoRef.current = true
            setCargadoInicial(true)
        } finally {
            if (id === secuencia.current && manual) setRefrescando(false)
        }
    }, [])

    useEffect(() => { void cargar(false) }, [cargar])

    useEffect(() => {
        if (refreshSignal === prevSignalRef.current) return
        prevSignalRef.current = refreshSignal
        if (activa) {
            void cargar(false)
        } else {
            dirtyRef.current = true
        }
    }, [refreshSignal, activa, cargar])

    useEffect(() => {
        if (activa && !prevActivaRef.current && yaCargoRef.current) {
            dirtyRef.current = false
            void cargar(false)
        }
        prevActivaRef.current = activa
    }, [activa, cargar])

    // Refresco silencioso cuando el recepcionista vuelve a la pestaña del navegador
    useEffect(() => {
        if (!activa) return
        const onVisibility = () => {
            if (document.visibilityState === 'visible' && yaCargoRef.current) {
                void cargar(false)
            }
        }
        document.addEventListener('visibilitychange', onVisibility)
        return () => document.removeEventListener('visibilitychange', onVisibility)
    }, [activa, cargar])

    const refrescar = useCallback(() => cargar(true), [cargar])

    const habitacionesConReserva = useMemo<HabitacionConReserva[]>(() =>
        habitaciones.map(hab => {
            const deEstaHab = reservas.filter(r =>
                r.habitacionId === hab.id &&
                (r.estado === 'CHECKIN' || r.estado === 'CONFIRMADA')
            )

            const enCheckIn = deEstaHab.find(r => r.estado === 'CHECKIN')
            const siguienteConfirmada = deEstaHab
                .filter(r => r.estado === 'CONFIRMADA')
                .sort((a, b) => a.fechaEntrada.localeCompare(b.fechaEntrada))[0]

            const reservaActiva = enCheckIn ?? siguienteConfirmada ?? null
            const excedida =
                reservaActiva?.estado === 'CHECKIN' &&
                !!reservaActiva.fechaSalida &&
                reservaActiva.fechaSalida < HOY

            return { ...hab, reservaActiva, excedida }
        })
    , [habitaciones, reservas, HOY])

    const stats = useMemo(() => ({
        libre:         habitaciones.filter(h => h.estado === 'LIBRE').length,
        ocupada:       habitaciones.filter(h => h.estado === 'OCUPADA').length,
        limpieza:      habitaciones.filter(h => h.estado === 'LIMPIEZA').length,
        mantenimiento: habitaciones.filter(h => h.estado === 'MANTENIMIENTO').length,
        entradasHoy:   reservas.filter(r =>
            r.estado === 'CONFIRMADA' && r.fechaEntrada === HOY
        ).length,
        salidasHoy:    reservas.filter(r =>
            r.estado === 'CHECKIN' && r.fechaSalida === HOY
        ).length,
        ocupacion: habitaciones.length
            ? Math.round(
                habitaciones.filter(h => h.estado === 'OCUPADA').length
                / habitaciones.length * 100
            )
            : 0,
        excedidas: habitacionesConReserva.filter(h => h.excedida).length,
    }), [habitaciones, reservas, HOY, habitacionesConReserva])

    const ejecutar = useCallback(async (
        reservaId: string,
        accion: () => Promise<Reserva>
    ): Promise<Reserva> => {
        setProcesando(reservaId)
        try {
            const actualizada = await accion()
            setReservas(prev =>
                prev.map(r => r.id === reservaId ? actualizada : r)
            )

            if (actualizada.habitacionEstado) {
                setHabitaciones(prev =>
                    prev.map(h =>
                        h.id === actualizada.habitacionId
                            ? { ...h, estado: actualizada.habitacionEstado! }
                            : h
                    )
                )
            } else {
                const nuevoEstado = RESERVA_A_HAB[actualizada.estado]
                if (nuevoEstado) {
                    setHabitaciones(prev =>
                        prev.map(h =>
                            h.id === actualizada.habitacionId
                                ? { ...h, estado: nuevoEstado }
                                : h
                        )
                    )
                }
            }
            void cargar(false)
            return actualizada
        } finally {
            setProcesando(null)
        }
    }, [cargar])

    const checkIn = useCallback(
        (id: string) => ejecutar(id, () => reservaService.checkIn(id)),
        [ejecutar]
    )
    const checkOut = useCallback(
        (id: string) => ejecutar(id, () => reservaService.checkOut(id)),
        [ejecutar]
    )
    const cancelar = useCallback(
        (id: string) => ejecutar(id, () => reservaService.cancelar(id)),
        [ejecutar]
    )
    const extender = useCallback(
        (id: string, payload: ExtenderReservaPayload) =>
            ejecutar(id, () => reservaService.extender(id, payload)),
        [ejecutar]
    )
    const cambiarHabitacion = useCallback(
        (id: string, payload: CambiarHabitacionPayload) =>
            ejecutar(id, () => reservaService.cambiarHabitacion(id, payload)),
        [ejecutar]
    )

    const marcarLista = useCallback(async (habitacionId: number): Promise<void> => {
        setProcesando(String(habitacionId))
        try {
            const actualizada = await habitacionService.cambiarEstado(habitacionId, 'LIBRE')
            setHabitaciones(prev =>
                prev.map(h => h.id === habitacionId ? actualizada : h)
            )
        } finally {
            setProcesando(null)
        }
    }, [])

    const onReservaCreada = useCallback(async () => {
        await cargar(false)
    }, [cargar])

    return {
        habitacionesConReserva,
        stats,
        HOY,
        cargadoInicial, refrescando, error, procesando,
        cargar,
        refrescar,
        checkIn, checkOut, cancelar, extender, cambiarHabitacion,
        marcarLista,
        onReservaCreada,
    }
}
