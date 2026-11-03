import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatFecha, formatSoles, capitalizar } from '@/lib/format'
import { ESTADO_CFG } from '@/lib/estadoReserva'
import { useState, useEffect, useCallback, useMemo, memo } from 'react'
import { reservaService, type Reserva, type ReservaStats } from '@/services/reservaService'
import { getServerTime } from '@/services/api'
import { ReservaDetailPanel } from './components/ReservaDetailPanel'
import { ToolbarActions, ErrorBanner } from '@/components/ui'

type FiltroTab = 'TODAS' | 'ACTIVAS' | 'HISTORIAL'

const PAGE_SIZE = 20

const STATS_VACIAS: ReservaStats = {
    total: 0, activas: 0, checkin: 0, canceladas: 0,
}

const ESTADOS_POR_FILTRO: Record<FiltroTab, Array<Reserva['estado']> | undefined> = {
    TODAS:     undefined,
    ACTIVAS:   ['CONFIRMADA', 'CHECKIN'],
    HISTORIAL: ['CHECKOUT', 'CANCELADA'],
}

interface Props {
    onNuevaReserva: () => void
    onMensaje: (texto: string) => void
    refreshSignal?: number
}

export const ReservasPage = memo(function ReservasPage({
                                                           onNuevaReserva,
                                                           onMensaje,
                                                           refreshSignal = 0,
                                                       }: Props) {
    const [reservas,       setReservas]       = useState<Reserva[]>([])
    const [stats,          setStats]          = useState<ReservaStats>(STATS_VACIAS)
    const [cargando,       setCargando]       = useState(true)
    const [error,          setError]          = useState<string | null>(null)
    const [filtro,         setFiltro]         = useState<FiltroTab>('TODAS')
    const [busqueda,       setBusqueda]       = useState('')
    const [busquedaAplicada, setBusquedaAplicada] = useState('')
    const [page,           setPage]           = useState(0)
    const [totalPages,     setTotalPages]     = useState(0)
    const [totalElements,  setTotalElements]  = useState(0)
    const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null)
    const [procesando,     setProcesando]     = useState<string | null>(null)
    const [HOY,            setHOY]            = useState<string>(
        () => new Date().toISOString().split('T')[0]
    )

    const seleccionada = useMemo(
        () => reservas.find(r => r.id === seleccionadaId) ?? null,
        [reservas, seleccionadaId]
    )

    // Debounce de la búsqueda para no consultar en cada pulsación.
    useEffect(() => {
        const timer = window.setTimeout(() => {
            const texto = busqueda.trim()
            setBusquedaAplicada(prev => (prev === texto ? prev : texto))
            setPage(0)
        }, 300)
        return () => window.clearTimeout(timer)
    }, [busqueda])

    const cargar = useCallback(async () => {
        try {
            setCargando(true)
            setError(null)
            const [pagina, estadisticas, tiempo] = await Promise.all([
                reservaService.listarPaginado({
                    page,
                    size:    PAGE_SIZE,
                    estados: ESTADOS_POR_FILTRO[filtro],
                    q:       busquedaAplicada,
                }),
                reservaService.estadisticas(),
                getServerTime(),
            ])
            setReservas(pagina.content)
            setTotalPages(pagina.totalPages)
            setTotalElements(pagina.totalElements)
            setStats(estadisticas)
            setHOY(tiempo.fecha)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setError(e instanceof Error ? e.message : 'Error de conexión')
        } finally {
            setCargando(false)
        }
    }, [page, filtro, busquedaAplicada])

    useEffect(() => { void cargar() }, [cargar, refreshSignal])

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
            void cargar()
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

    if (cargando && reservas.length === 0) return (
        <div className="flex items-center justify-center h-64 text-gray-400 text-[13px] gap-2">
      <span className="w-4 h-4 border-2 border-gray-200 border-t-apple
                       t-spin animate-spin" />
            Cargando historial...
        </div>
    )

    if (error) return (
        <ErrorBanner onRetry={() => void cargar()}>{error}</ErrorBanner>
    )

    return (
        <div className="flex gap-5 h-full min-h-0">
        <div className="flex-1 min-w-0 flex flex-col h-full min-h-0 gap-4">
            {/* ── Stats ─────────────────────────────────────── */}
            <div className="grid grid-cols-4 gap-3 flex-shrink-0">
                {[
                    { label: 'Total',      value: stats.total,      color: 'text-ink'         },
                    { label: 'Activas',    value: stats.activas,    color: 'text-violet-600'  },
                    { label: 'En hotel',   value: stats.checkin,    color: 'text-rose-600'    },
                    { label: 'Canceladas', value: stats.canceladas, color: 'text-gray-400'    },
                ].map((s, i) => (
                    <div key={i} className="t-card p-3.5">
                        <div className="t-label mb-1">
                            {s.label}
                        </div>
                        <div className={`text-[20px] font-semibold font-mono tracking-tight ${s.color}`}>
                            {s.value}
                        </div>
                    </div>
                ))}
            </div>

            {/* ── Controles ─────────────────────────────────── */}
            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <div className="t-seg">
                    {([
                        { id: 'TODAS',     label: 'Todas'     },
                        { id: 'ACTIVAS',   label: `Activas (${stats.activas})` },
                        { id: 'HISTORIAL', label: 'Historial' },
                    ] as { id: FiltroTab; label: string }[]).map(t => (
                        <button
                            key={t.id}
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
                    placeholder="Buscar por huésped, habitación..."
                    aria-label="Buscar reservas"
                    className="t-input flex-1 min-w-40"
                />

                <ToolbarActions
                    onRefresh={() => cargar().then(() => onMensaje('Listado de reservas actualizado'))}
                    refreshAriaLabel="Actualizar listado"
                    crear={{ onClick: onNuevaReserva, label: '+ Reserva' }}
                />
            </div>

            {/* ── Tabla ─────────────────────────────────────── */}
            <div className="flex-1 min-h-0 overflow-auto t-card">
                {reservas.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <div className="text-3xl opacity-10">○</div>
                        <div className="text-[13px]">No hay registros</div>
                        {busquedaAplicada && (
                            <button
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
                                'Entrada', 'Salida', 'Noches', 'Total', 'Estado']
                                .map((col, i) => (
                                    <th key={i} className="t-th">{col}</th>
                                ))}
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                        {reservas.map((r) => {
                            const cfg = ESTADO_CFG[r.estado] ?? ESTADO_CFG.CONFIRMADA
                            const activa = seleccionadaId === r.id

                            return (
                                <tr
                                    key={r.id}
                                    onClick={() => setSeleccionadaId(prev => prev === r.id ? null : r.id)}
                                    className={`cursor-pointer transition-colors ${
                                        activa
                                            ? 'bg-brand-soft/60'
                                            : 'bg-white hover:bg-gray-50/80'
                                    }`}
                                >
                                    <td className="t-td font-mono font-semibold text-ink">
                                        {r.habitacionNumero}
                                    </td>
                                    <td className="t-td text-gray-400 capitalize">
                                        {capitalizar(r.tipoHabitacion)}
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
                                    <td className="t-td font-mono text-center text-gray-600">
                                        {r.noches}
                                    </td>
                                    <td className="t-td font-mono whitespace-nowrap text-ink font-medium">
                                        {formatSoles(r.totalEstancia)}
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

            <div className="flex items-center justify-between gap-3 flex-shrink-0
                            text-[11px] text-gray-400">
                <span>
                    {totalElements} registro{totalElements === 1 ? '' : 's'}
                    {' · '}página {totalPages === 0 ? 0 : page + 1} de {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setPage(p => Math.max(0, p - 1))}
                        disabled={page === 0 || cargando}
                        className="t-btn-ghost text-[11px] disabled:opacity-30"
                    >
                        Anterior
                    </button>
                    <button
                        type="button"
                        onClick={() => setPage(p => p + 1)}
                        disabled={page + 1 >= totalPages || cargando}
                        className="t-btn-ghost text-[11px] disabled:opacity-30"
                    >
                        Siguiente
                    </button>
                </div>
            </div>
        </div>

            {seleccionada && (
                <>
                    <div className="hidden lg:block flex-shrink-0 animate-[slideIn_0.2s_ease]">
                        <ReservaDetailPanel
                            reserva={seleccionada}
                            procesando={procesando}
                            hoy={HOY}
                            onClose={() => setSeleccionadaId(null)}
                            onCheckIn={handleCheckIn}
                            onCheckOut={handleCheckOut}
                            onCancelar={handleCancelar}
                            onMensaje={onMensaje}
                        />
                    </div>

                    <div
                        className="lg:hidden fixed inset-x-0 bottom-0 z-50
                        bg-white border-t border-gray-200/40 glass-strong rounded-t-none
                        shadow-modal max-h-[85vh] overflow-y-auto
                        animate-[slideUp_0.25s_ease]"
                        role="dialog"
                        aria-modal="true"
                        aria-label={`Detalle de la reserva en habitación ${seleccionada.habitacionNumero}`}
                    >
                        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
                            <div className="w-10 h-1 bg-gray-300 t-dot" />
                        </div>
                        <ReservaDetailPanel
                            reserva={seleccionada}
                            procesando={procesando}
                            hoy={HOY}
                            onClose={() => setSeleccionadaId(null)}
                            onCheckIn={handleCheckIn}
                            onCheckOut={handleCheckOut}
                            onCancelar={handleCancelar}
                            onMensaje={onMensaje}
                        />
                    </div>

                    <div
                        className="lg:hidden fixed inset-0 bg-black/30 backdrop-blur-sm z-40"
                        onClick={() => setSeleccionadaId(null)}
                    />
                </>
            )}
        </div>
    )
})
