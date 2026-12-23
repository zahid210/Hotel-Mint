import { useState, useMemo, useCallback, memo } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { normalizarTexto } from '@/lib/format'
import { useIsDesktop } from '@/lib/useIsDesktop'
import { useAuthStore } from '@/store/useAuthStore'
import { useDashboard } from './hooks/useDashboard'
import { RoomCard } from './components/RoomCard'
import { ReservaDetailPanel } from '@/features/reservas/components/ReservaDetailPanel'
import { BottomSheet } from '@/components/BottomSheet'
import { ToolbarActions, ErrorBanner } from '@/components/ui'
import { IconBed } from '@/components/Icons'
import type { ExtenderReservaPayload, CambiarHabitacionPayload, Reserva } from '@/services/reservaService'

type Filtro =
    | 'TODAS'
    | 'LIBRE'
    | 'OCUPADA'
    | 'LIMPIEZA'
    | 'MANTENIMIENTO'
    | 'EXCEDIDAS'
    | 'ENTRADAS_HOY'
    | 'SALIDAS_HOY'

interface Props {
    onNuevaReserva: (habitacionId?: number, walkIn?: boolean) => void
    onNuevoPedido?: (reserva: Reserva) => void
    onMensaje: (msg: string) => void
    refreshSignal?: number
    activa?: boolean
}

export const DashboardPage = memo(function DashboardPage({
    onNuevaReserva,
    onNuevoPedido,
    onMensaje,
    refreshSignal = 0,
    activa = true,
}: Props) {
    const {
        habitacionesConReserva,
        stats, HOY, cargadoInicial, refrescando, error, procesando,
        cargar, refrescar, checkIn, checkOut, cancelar, extender, cambiarHabitacion,
        marcarLista,
    } = useDashboard(refreshSignal, activa)

    const esDesktop = useIsDesktop()

    const rol        = useAuthStore(s => s.rol)
    const esLimpieza = rol === 'LIMPIEZA'

    const [filtro,         setFiltro]         = useState<Filtro>(
        esLimpieza ? 'LIMPIEZA' : 'TODAS'
    )
    const [busqueda,       setBusqueda]       = useState('')
    const [seleccionadaId, setSeleccionadaId] = useState<number | null>(null)

    const seleccionada = useMemo(
        () => habitacionesConReserva.find(h => h.id === seleccionadaId) ?? null,
        [habitacionesConReserva, seleccionadaId]
    )

    const filtradas = useMemo(() => {
        const q = normalizarTexto(busqueda).trim()
        return habitacionesConReserva.filter(h => {
            if (filtro === 'EXCEDIDAS' && !h.excedida) return false
            if (filtro === 'ENTRADAS_HOY' && !(h.reservaActiva?.estado === 'CONFIRMADA' && h.reservaActiva.fechaEntrada === HOY)) return false
            if (filtro === 'SALIDAS_HOY' && !(h.reservaActiva?.estado === 'CHECKIN' && h.reservaActiva.fechaSalida === HOY)) return false
            if ((filtro === 'LIBRE' || filtro === 'OCUPADA' || filtro === 'LIMPIEZA' || filtro === 'MANTENIMIENTO') && h.estado !== filtro) {
                return false
            }
            if (!q) return true
            const huesped = h.reservaActiva
                ? `${h.reservaActiva.nombreHuesped} ${h.reservaActiva.apellidoHuesped} ${h.reservaActiva.nroDocumento}`
                : ''
            return (
                normalizarTexto(h.numero).includes(q) ||
                normalizarTexto(h.tipo).includes(q) ||
                normalizarTexto(`piso ${h.piso}`).includes(q) ||
                normalizarTexto(huesped).includes(q)
            )
        })
    }, [habitacionesConReserva, filtro, busqueda, HOY])

    const pisosConHabitaciones = useMemo(() =>
        Array.from(new Set(filtradas.map(h => h.piso))).sort((a, b) => a - b),
    [filtradas])

    const handleClickCard = useCallback((id: number) => {
        if (esLimpieza) return
        const hab = habitacionesConReserva.find(h => h.id === id)
        if (!hab) return
        if (hab.reservaActiva) {
            setSeleccionadaId(prev => prev === id ? null : id)
            return
        }
        if (hab.estado === 'LIBRE') {
            setSeleccionadaId(null)
            onNuevaReserva(hab.id, true)
        }
    }, [habitacionesConReserva, esLimpieza, onNuevaReserva])

    const handleMarcarLista = useCallback(async (habitacionId: number) => {
        try {
            await marcarLista(habitacionId)
            const hab = habitacionesConReserva.find(h => h.id === habitacionId)
            onMensaje(`Hab. ${hab?.numero ?? habitacionId} lista y disponible`)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            onMensaje(e instanceof Error ? e.message : 'Error al liberar la habitación')
        }
    }, [marcarLista, habitacionesConReserva, onMensaje])

    const handleCheckIn = useCallback(async (reservaId: string) => {
        return await checkIn(reservaId)
    }, [checkIn])

    const handleCheckOut = useCallback(async (reservaId: string) => {
        const actualizada = await checkOut(reservaId)
        onMensaje(`Salida · Hab. ${actualizada.habitacionNumero} → Limpieza`)
        setSeleccionadaId(null)
        return actualizada
    }, [checkOut, onMensaje])

    const handleCancelar = useCallback(async (reservaId: string) => {
        const actualizada = await cancelar(reservaId)
        onMensaje(`Reserva cancelada · Hab. ${actualizada.habitacionNumero}`)
        setSeleccionadaId(null)
        return actualizada
    }, [cancelar, onMensaje])

    const handleExtender = useCallback(async (reservaId: string, payload: ExtenderReservaPayload) => {
        const actualizada = await extender(reservaId, payload)
        onMensaje(`Estancia extendida · Hab. ${actualizada.habitacionNumero}`)
        return actualizada
    }, [extender, onMensaje])

    const handleCambiarHabitacion = useCallback(async (reservaId: string, payload: CambiarHabitacionPayload) => {
        const actualizada = await cambiarHabitacion(reservaId, payload)
        setSeleccionadaId(actualizada.habitacionId)
        onMensaje(`Huésped trasladado a Hab. ${actualizada.habitacionNumero}`)
        return actualizada
    }, [cambiarHabitacion, onMensaje])

    return (
        <div className="flex gap-5 lg:h-full lg:min-h-0">

            <div className="flex-1 min-w-0 flex flex-col gap-4 lg:min-h-0">

                {/* ── Stats clickeables ──────────────────────────────── */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3 flex-shrink-0">
                    {([
                        { label: 'Libres',       value: stats.libre,          color: 'text-emerald-600', filtro: 'LIBRE'        },
                        { label: 'Ocupadas',     value: stats.ocupada,        color: 'text-rose-600',    filtro: 'OCUPADA'      },
                        { label: 'Limpieza',     value: stats.limpieza,       color: 'text-blue-600',    filtro: 'LIMPIEZA'     },
                        { label: 'Excedidas',    value: stats.excedidas,      color: 'text-amber-600',   filtro: 'EXCEDIDAS'    },
                        { label: 'Ocupación',    value: `${stats.ocupacion}%`, color: 'text-ink',        filtro: null           },
                        { label: 'Entradas hoy', value: stats.entradasHoy,    color: 'text-violet-600',  filtro: 'ENTRADAS_HOY' },
                        { label: 'Salidas hoy',  value: stats.salidasHoy,     color: 'text-orange-600',  filtro: 'SALIDAS_HOY'  },
                    ] as { label: string; value: string | number; color: string; filtro: Filtro | null }[]).map((s, i) => {
                        const activo = !!s.filtro && filtro === s.filtro
                        return (
                            <div
                                key={i}
                                role={s.filtro ? 'button' : undefined}
                                aria-pressed={s.filtro ? activo : undefined}
                                tabIndex={s.filtro ? 0 : undefined}
                                onClick={() => s.filtro && setFiltro(
                                    filtro === s.filtro ? 'TODAS' : s.filtro
                                )}
                                onKeyDown={s.filtro
                                    ? (e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault()
                                            setFiltro(filtro === s.filtro ? 'TODAS' : s.filtro!)
                                        }
                                    }
                                    : undefined}
                                className={[
                                    't-card p-2.5 sm:p-3.5 flex flex-col justify-center',
                                    s.filtro ? 't-card-hover cursor-pointer' : '',
                                    s.filtro ? 'focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none' : '',
                                    activo ? 'ring-2 ring-brand' : '',
                                ].join(' ')}
                            >
                                <div className="t-label mb-1">
                                    {s.label}
                                </div>
                                <div className={`text-[18px] sm:text-[20px] font-semibold leading-none font-mono tracking-tight
                                    ${activo ? 'text-brand' : s.color}`}>
                                    {s.value}
                                </div>
                            </div>
                        )
                    })}
                </div>

                {/* ── Controles y búsqueda rápida ────────────────────── */}
                <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                    <div className="t-seg">
                        {([
                            { id: 'TODAS',         label: 'Todas'       },
                            { id: 'LIBRE',         label: 'Libres'      },
                            { id: 'OCUPADA',       label: 'Ocupadas'    },
                            { id: 'LIMPIEZA',      label: 'Limpieza'    },
                            { id: 'MANTENIMIENTO', label: stats.mantenimiento > 0 ? `Mant. (${stats.mantenimiento})` : 'Mant.' },
                            { id: 'EXCEDIDAS',     label: 'Excedidas'   },
                        ] as { id: Filtro; label: string }[]).map(f => (
                            <button
                                key={f.id}
                                type="button"
                                onClick={() => setFiltro(f.id)}
                                className={`t-seg-btn ${filtro === f.id ? 't-seg-btn--active' : ''}`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>

                    <input
                        type="text"
                        value={busqueda}
                        onChange={e => setBusqueda(e.target.value)}
                        placeholder="Buscar habitación, tipo o huésped..."
                        aria-label="Buscar habitaciones en tablero"
                        className="t-input flex-1 min-w-44"
                    />

                    <div className="ml-auto flex gap-2">
                        <ToolbarActions
                            onRefresh={refrescar}
                            cargando={refrescando}
                            refreshAriaLabel="Actualizar todo"
                            refreshTitulo="Actualizar todo"
                            crear={!esLimpieza
                                ? { onClick: () => onNuevaReserva(), label: '+ Nueva reserva' }
                                : undefined}
                        />
                    </div>
                </div>

                {error && (
                    <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
                )}

                {/* ── Grid por pisos ────────────────────────────────── */}
                <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto space-y-6 px-0.5 sm:px-1">
                    {!cargadoInicial ? (
                        <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                            <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                            Cargando habitaciones...
                        </div>
                    ) : pisosConHabitaciones.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                            <IconBed className="w-7 h-7 opacity-25" />
                            <div className="text-[13px]">
                                {habitacionesConReserva.length === 0
                                    ? 'Aún no hay habitaciones configuradas en el hotel'
                                    : 'No hay habitaciones que coincidan con este filtro'}
                            </div>
                            {(filtro !== 'TODAS' || busqueda) && (
                                <button
                                    type="button"
                                    onClick={() => { setFiltro('TODAS'); setBusqueda('') }}
                                    className="text-apple text-[12px] font-medium hover:underline mt-1"
                                >
                                    Ver todas
                                </button>
                            )}
                        </div>
                    ) : (
                        pisosConHabitaciones.map(piso => {
                            const delPiso = filtradas.filter(h => h.piso === piso)
                            return (
                                <div key={piso}>
                                    <div className="flex items-center gap-2 mb-3">
                                        <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                                            Piso {piso}
                                        </span>
                                        <span className="text-[11px] text-gray-300">
                                            ({delPiso.length})
                                        </span>
                                        <div className="flex-1 h-px bg-gray-200/60" />
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(145px,1fr))] gap-2.5">
                                        {delPiso.map(hab => (
                                            <RoomCard
                                                key={hab.id}
                                                habitacion={hab}
                                                seleccionada={seleccionadaId === hab.id}
                                                hoy={HOY}
                                                onClick={handleClickCard}
                                                onMarcarLista={handleMarcarLista}
                                                puedeReservarLibre={!esLimpieza}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )
                        })
                    )}

                    {pisosConHabitaciones.length > 0 && (
                        <p className="text-[11px] text-gray-300 text-center pb-2">
                            {esLimpieza
                                ? 'Botón "Lista" = habitación limpiada y disponible'
                                : 'Clic en libre para reservar rápido · Clic en ocupada/entrada para gestionar · "Lista" para liberar limpieza'}
                        </p>
                    )}
                </div>
            </div>

            {seleccionada?.reservaActiva && (
                esDesktop ? (
                    <div className="flex-shrink-0 animate-slideIn">
                        <ReservaDetailPanel
                            reserva={seleccionada.reservaActiva}
                            procesando={procesando}
                            hoy={HOY}
                            onClose={() => setSeleccionadaId(null)}
                            onCheckIn={handleCheckIn}
                            onCheckOut={handleCheckOut}
                            onCancelar={handleCancelar}
                            onExtender={handleExtender}
                            onCambiarHabitacion={handleCambiarHabitacion}
                            onNuevoPedido={onNuevoPedido}
                            onMensaje={onMensaje}
                            refreshSignal={refreshSignal}
                        />
                    </div>
                ) : (
                    <BottomSheet
                        ariaLabel={`Detalle de la reserva en habitación ${seleccionada.reservaActiva.habitacionNumero}`}
                        onCerrar={() => setSeleccionadaId(null)}
                    >
                        <ReservaDetailPanel
                            reserva={seleccionada.reservaActiva}
                            procesando={procesando}
                            hoy={HOY}
                            onClose={() => setSeleccionadaId(null)}
                            onCheckIn={handleCheckIn}
                            onCheckOut={handleCheckOut}
                            onCancelar={handleCancelar}
                            onExtender={handleExtender}
                            onCambiarHabitacion={handleCambiarHabitacion}
                            onNuevoPedido={onNuevoPedido}
                            onMensaje={onMensaje}
                            refreshSignal={refreshSignal}
                        />
                    </BottomSheet>
                )
            )}
        </div>
    )
})
