import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatFecha, formatSoles } from '@/lib/format'
import { useIsDesktop } from '@/lib/useIsDesktop'
import { ESTADO_CFG } from '@/lib/estadoReserva'
import { useState, useEffect, useCallback, useMemo, useRef, memo } from 'react'
import {
    reservaService,
    type Reserva,
    type ReservaStats,
    type FiltroFechaReserva,
    type ExtenderReservaPayload,
    type CambiarHabitacionPayload,
} from '@/services/reservaService'
import { getServerTime } from '@/services/api'
import { ReservaDetailPanel } from './components/ReservaDetailPanel'
import { BottomSheet } from '@/components/BottomSheet'
import { ToolbarActions, ErrorBanner } from '@/components/ui'
import { IconCalendar } from '@/components/Icons'

type FiltroTab = 'TODAS' | 'ACTIVAS' | 'ENTRADAS_HOY' | 'SALIDAS_HOY' | 'HISTORIAL'

const PAGE_SIZE = 20

const STATS_VACIAS: ReservaStats = {
    total: 0, activas: 0, checkin: 0, canceladas: 0,
}

const ESTADOS_POR_FILTRO: Record<FiltroTab, Array<Reserva['estado']> | undefined> = {
    TODAS:        undefined,
    ACTIVAS:      ['CONFIRMADA', 'CHECKIN'],
    ENTRADAS_HOY: ['CONFIRMADA'],
    SALIDAS_HOY:  ['CHECKIN'],
    HISTORIAL:    ['CHECKOUT', 'CANCELADA'],
}

const FECHA_POR_FILTRO: Partial<Record<FiltroTab, FiltroFechaReserva>> = {
    ENTRADAS_HOY: 'ENTRADAS_HOY',
    SALIDAS_HOY:  'SALIDAS_HOY',
}

interface Props {
    onNuevaReserva: () => void
    onNuevoPedido?: (reserva: Reserva) => void
    onMensaje: (texto: string) => void
    refreshSignal?: number
    activa?: boolean
}

export const ReservasPage = memo(function ReservasPage({
    onNuevaReserva,
    onNuevoPedido,
    onMensaje,
    refreshSignal = 0,
    activa = true,
}: Props) {
    const esDesktop = useIsDesktop()

    const [reservas,         setReservas]         = useState<Reserva[]>([])
    const [stats,            setStats]            = useState<ReservaStats>(STATS_VACIAS)
    const [cargadoInicial,   setCargadoInicial]   = useState(false)
    const [refrescando,      setRefrescando]      = useState(false)
    const [error,            setError]            = useState<string | null>(null)
    const [filtro,           setFiltro]           = useState<FiltroTab>('TODAS')
    const [busqueda,         setBusqueda]         = useState('')
    const [busquedaAplicada, setBusquedaAplicada] = useState('')
    const [page,             setPage]             = useState(0)
    const [totalPages,       setTotalPages]       = useState(0)
    const [totalElements,    setTotalElements]    = useState(0)
    const [seleccionadaId,   setSeleccionadaId]   = useState<string | null>(null)
    const [procesando,       setProcesando]       = useState<string | null>(null)
    const [HOY,              setHOY]              = useState<string>(
        () => new Date().toISOString().split('T')[0]
    )

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)
    const prevSignalRef = useRef(refreshSignal)

    const seleccionada = useMemo(
        () => reservas.find(r => r.id === seleccionadaId) ?? null,
        [reservas, seleccionadaId]
    )

    useEffect(() => {
        const timer = window.setTimeout(() => {
            const texto = busqueda.trim()
            setBusquedaAplicada(prev => {
                if (prev !== texto) setPage(0)
                return texto
            })
        }, 250)
        return () => window.clearTimeout(timer)
    }, [busqueda])

    const cargarStatsYTiempo = useCallback(async () => {
        try {
            const [estadisticas, tiempo] = await Promise.all([
                reservaService.estadisticas(),
                getServerTime(),
            ])
            setStats(estadisticas)
            setHOY(tiempo.fecha)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
        }
    }, [])

    const cargar = useCallback(async (manual = false, incluirStats = false): Promise<boolean> => {
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const [pagina] = await Promise.all([
                reservaService.listarPaginado({
                    page,
                    size:        PAGE_SIZE,
                    estados:     ESTADOS_POR_FILTRO[filtro],
                    filtroFecha: FECHA_POR_FILTRO[filtro],
                    q:           busquedaAplicada,
                }),
                incluirStats ? cargarStatsYTiempo() : Promise.resolve(),
            ])
            if (id !== secuencia.current) return false
            setReservas(pagina.content)
            setTotalPages(pagina.totalPages)
            setTotalElements(pagina.totalElements)
            yaCargoRef.current = true
            setCargadoInicial(true)
            return true
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return false
            if (id !== secuencia.current) return false
            setError(e instanceof Error ? e.message : 'Error de conexión')
            yaCargoRef.current = true
            setCargadoInicial(true)
            return false
        } finally {
            if (id === secuencia.current && manual) setRefrescando(false)
        }
    }, [page, filtro, busquedaAplicada, cargarStatsYTiempo])

    useEffect(() => { void cargarStatsYTiempo() }, [cargarStatsYTiempo])

    useEffect(() => { void cargar(false, false) }, [cargar])

    useEffect(() => {
        if (refreshSignal === prevSignalRef.current) return
        prevSignalRef.current = refreshSignal
        if (activa) void cargar(false, true)
    }, [refreshSignal, activa, cargar])

    useEffect(() => {
        if (activa && !prevActivaRef.current && yaCargoRef.current) {
            void cargar(false, true)
        }
        prevActivaRef.current = activa
    }, [activa, cargar])

    const cambiarFiltro = (nuevo: FiltroTab) => {
        setFiltro(nuevo)
        setPage(0)
    }

    const ejecutarAccion = useCallback(async (
        id: string,
        accion: () => Promise<Reserva>
    ): Promise<Reserva> => {
        setProcesando(id)
        try {
            const actualizada = await accion()
            setReservas(prev => prev.map(r => r.id === id ? actualizada : r))
            void cargar(false, true)
            return actualizada
        } finally {
            setProcesando(null)
        }
    }, [cargar])

    const handleCheckIn = useCallback(
        (id: string) => ejecutarAccion(id, () => reservaService.checkIn(id)),
        [ejecutarAccion]
    )

    const handleCheckOut = useCallback(async (id: string) => {
        const actualizada = await ejecutarAccion(id, () => reservaService.checkOut(id))
        onMensaje(`Salida · Hab. ${actualizada.habitacionNumero} → Limpieza`)
        return actualizada
    }, [ejecutarAccion, onMensaje])

    const handleCancelar = useCallback(async (id: string) => {
        const actualizada = await ejecutarAccion(id, () => reservaService.cancelar(id))
        onMensaje(`Reserva cancelada · Hab. ${actualizada.habitacionNumero}`)
        return actualizada
    }, [ejecutarAccion, onMensaje])

    const handleExtender = useCallback(async (id: string, payload: ExtenderReservaPayload) => {
        const actualizada = await ejecutarAccion(id, () => reservaService.extender(id, payload))
        onMensaje(`Estancia extendida · Hab. ${actualizada.habitacionNumero}`)
        return actualizada
    }, [ejecutarAccion, onMensaje])

    const handleCambiarHabitacion = useCallback(async (id: string, payload: CambiarHabitacionPayload) => {
        const actualizada = await ejecutarAccion(id, () => reservaService.cambiarHabitacion(id, payload))
        onMensaje(`Huésped trasladado a Hab. ${actualizada.habitacionNumero}`)
        return actualizada
    }, [ejecutarAccion, onMensaje])

    return (
        <div className="flex gap-5 lg:h-full lg:min-h-0">
            <div className="flex-1 min-w-0 flex flex-col lg:h-full lg:min-h-0 gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 flex-shrink-0">
                    {[
                        { label: 'Total',      value: stats.total,      color: 'text-ink'        },
                        { label: 'Activas',    value: stats.activas,    color: 'text-violet-600' },
                        { label: 'En hotel',   value: stats.checkin,    color: 'text-rose-600'   },
                        { label: 'Canceladas', value: stats.canceladas, color: 'text-gray-400'   },
                    ].map((s, i) => (
                        <div key={i} className="t-card p-2.5 sm:p-3.5">
                            <div className="t-label mb-1">{s.label}</div>
                            <div className={`text-[18px] sm:text-[20px] font-semibold font-mono tracking-tight ${s.color}`}>
                                {s.value}
                            </div>
                        </div>
                    ))}
                </div>

                <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                    <div className="t-seg">
                        {([
                            { id: 'TODAS',        label: 'Todas'        },
                            { id: 'ACTIVAS',      label: `Activas (${stats.activas})` },
                            { id: 'ENTRADAS_HOY', label: 'Entradas hoy' },
                            { id: 'SALIDAS_HOY',  label: 'Salidas hoy'  },
                            { id: 'HISTORIAL',    label: 'Historial'    },
                        ] as { id: FiltroTab; label: string }[]).map(t => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => cambiarFiltro(t.id)}
                                className={`t-seg-btn ${filtro === t.id ? 't-seg-btn--active' : ''}`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>

                    <input
                        type="text"
                        value={busqueda}
                        onChange={e => setBusqueda(e.target.value)}
                        placeholder="Buscar por huésped, documento, teléfono o hab..."
                        aria-label="Buscar reservas"
                        className="t-input flex-1 min-w-44"
                    />

                    <ToolbarActions
                        onRefresh={() => cargar(true, true).then(ok => { if (ok) onMensaje('Listado de reservas actualizado') })}
                        cargando={refrescando}
                        refreshAriaLabel="Actualizar listado"
                        crear={{ onClick: onNuevaReserva, label: '+ Reserva' }}
                    />
                </div>

                {error && (
                    <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
                )}

                <div className="overflow-x-auto lg:flex-1 lg:min-h-0 lg:overflow-auto t-card">
                    {!cargadoInicial ? (
                        <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                            <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                            Cargando historial...
                        </div>
                    ) : reservas.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                            <IconCalendar className="w-7 h-7 opacity-25" />
                            <div className="text-[13px]">No hay registros</div>
                            {busquedaAplicada && (
                                <button
                                    type="button"
                                    onClick={() => setBusqueda('')}
                                    className="text-apple text-[12px] font-medium hover:underline"
                                >
                                    Limpiar búsqueda
                                </button>
                            )}
                        </div>
                    ) : (
                        <table className="w-full border-collapse text-[13px]">
                            <thead className="sticky top-0 z-10">
                                <tr className="bg-fog/80 backdrop-blur-sm border-b border-gray-200/60">
                                    {['Hab.', 'Tipo', 'Huésped', 'Documento',
                                        'Entrada', 'Salida', 'Total', 'Saldo', 'Estado']
                                        .map((col, i) => (
                                            <th key={i} className="t-th">{col}</th>
                                        ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100/80">
                                {reservas.map((r) => {
                                    const cfg = ESTADO_CFG[r.estado] ?? ESTADO_CFG.CONFIRMADA
                                    const esActiva = seleccionadaId === r.id
                                    const saldo = Number(r.saldoPendiente ?? 0)

                                    return (
                                        <tr
                                            key={r.id}
                                            tabIndex={0}
                                            aria-selected={esActiva}
                                            onClick={() => setSeleccionadaId(prev => prev === r.id ? null : r.id)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault()
                                                    setSeleccionadaId(prev => prev === r.id ? null : r.id)
                                                }
                                            }}
                                            className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand ${
                                                esActiva
                                                    ? 'bg-brand-soft/60'
                                                    : 'bg-white hover:bg-gray-50/80'
                                            }`}
                                        >
                                            <td className="t-td font-mono font-semibold text-ink">
                                                {r.habitacionNumero}
                                            </td>
                                            <td className="t-td text-gray-400">
                                                {r.tipoHabitacion}
                                            </td>
                                            <td className="t-td font-medium whitespace-nowrap text-ink">
                                                {r.nombreHuesped} {r.apellidoHuesped}
                                            </td>
                                            <td className="t-td font-mono text-gray-400">
                                                {r.nroDocumento}
                                            </td>
                                            <td className="t-td whitespace-nowrap text-gray-600">
                                                {formatFecha(r.fechaEntrada)}
                                            </td>
                                            <td className="t-td whitespace-nowrap text-gray-600">
                                                {formatFecha(r.fechaSalida)}
                                            </td>
                                            <td className="t-td font-mono whitespace-nowrap text-ink font-medium">
                                                {formatSoles(r.totalEstancia)}
                                            </td>
                                            <td className="t-td font-mono whitespace-nowrap">
                                                {r.estado === 'CANCELADA' ? (
                                                    <span className="text-gray-300">—</span>
                                                ) : saldo > 0 ? (
                                                    <span className="text-amber-600 font-semibold">
                                                        {formatSoles(saldo)}
                                                    </span>
                                                ) : (
                                                    <span className="text-[11px] font-sans font-medium text-emerald-600">
                                                        Pagado
                                                    </span>
                                                )}
                                            </td>
                                            <td className="t-td">
                                                <span className={`t-badge ${cfg.cls}`}>
                                                    {cfg.label}
                                                </span>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    )}
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap flex-shrink-0 text-[11px] text-gray-400">
                    <span>
                        {totalElements} registro{totalElements === 1 ? '' : 's'}
                        {' · '}página {totalPages === 0 ? 0 : page + 1} de {totalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setPage(p => Math.max(0, p - 1))}
                            disabled={page === 0}
                            className="t-btn-ghost text-[11px] disabled:opacity-30"
                        >
                            Anterior
                        </button>
                        <button
                            type="button"
                            onClick={() => setPage(p => p + 1)}
                            disabled={page + 1 >= totalPages}
                            className="t-btn-ghost text-[11px] disabled:opacity-30"
                        >
                            Siguiente
                        </button>
                    </div>
                </div>
            </div>

            {seleccionada && (
                esDesktop ? (
                    <div className="flex-shrink-0 animate-slideIn">
                        <ReservaDetailPanel
                            reserva={seleccionada}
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
                        ariaLabel={`Detalle de la reserva en habitación ${seleccionada.habitacionNumero}`}
                        onCerrar={() => setSeleccionadaId(null)}
                    >
                        <ReservaDetailPanel
                            reserva={seleccionada}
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
