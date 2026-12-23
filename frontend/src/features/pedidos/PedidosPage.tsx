import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, formatFechaHora } from '@/lib/format'
import { useState, useEffect, useCallback, useRef } from 'react'
import { RowAction, ConfirmModal, ErrorBanner, ToolbarActions } from '@/components/ui'
import { IconBell } from '@/components/Icons'
import { pedidoService, type Pedido, type PedidoStats, LABEL_ESTADO } from '@/services/pedidoService'
import { NuevoPedidoModal } from './components/NuevoPedidoModal'

type Filtro = 'TODOS' | 'PENDIENTE' | 'ENTREGADO' | 'CANCELADO'

const PAGE_SIZE = 20

const STATS_VACIAS: PedidoStats = {
    todos: 0, pendiente: 0, entregado: 0, cancelado: 0,
}

const CONST_ESTADO = {
    PENDIENTE: { label: 'Pendiente', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    ENTREGADO: { label: 'Entregado', cls: 'bg-green-50 text-green-700 border-green-200' },
    CANCELADO: { label: 'Cancelado', cls: 'bg-gray-100 text-gray-500 border-gray-200' },
} as const

interface Props {
    onMensaje: (texto: string) => void
    onCambio?: () => void
    refreshSignal?: number
    activa?: boolean
}

export function PedidosPage({ onMensaje, onCambio, refreshSignal = 0, activa = true }: Props) {
    const [pedidos,          setPedidos]          = useState<Pedido[]>([])
    const [stats,            setStats]            = useState<PedidoStats>(STATS_VACIAS)
    const [cargadoInicial,   setCargadoInicial]   = useState(false)
    const [refrescando,      setRefrescando]      = useState(false)
    const [error,            setError]            = useState<string | null>(null)
    const [filtro,           setFiltro]           = useState<Filtro>('TODOS')
    const [busqueda,         setBusqueda]         = useState('')
    const [busquedaAplicada, setBusquedaAplicada] = useState('')
    const [page,             setPage]             = useState(0)
    const [totalPages,       setTotalPages]       = useState(0)
    const [totalElements,    setTotalElements]    = useState(0)
    const [accionId,         setAccionId]         = useState<string | null>(null)
    const [pedidoACancelar,  setPedidoACancelar]  = useState<Pedido | null>(null)
    const [modalAbierto,     setModalAbierto]     = useState(false)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)
    const prevSignalRef = useRef(refreshSignal)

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

    const cargarStats = useCallback(async () => {
        try {
            const estadisticas = await pedidoService.estadisticas()
            setStats(estadisticas)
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
                pedidoService.listarPaginado({
                    page,
                    size:   PAGE_SIZE,
                    estado: filtro === 'TODOS' ? undefined : filtro,
                    q:      busquedaAplicada,
                }),
                incluirStats ? cargarStats() : Promise.resolve(),
            ])
            if (id !== secuencia.current) return false
            setPedidos(pagina.content)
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
    }, [page, filtro, busquedaAplicada, cargarStats])

    useEffect(() => { void cargarStats() }, [cargarStats])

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

    const cambiarFiltro = (nuevo: Filtro) => {
        setFiltro(nuevo)
        setPage(0)
    }

    const sincronizarDesdeInicio = useCallback(() => {
        if (page === 0) {
            void cargar(false, true)
        } else {
            void cargarStats()
            setPage(0)
        }
    }, [page, cargar, cargarStats])

    const handlePedidoCreado = (creado: Pedido) => {
        setModalAbierto(false)
        const entregado = creado.estado === 'ENTREGADO'
        setStats(prev => ({
            ...prev,
            todos: prev.todos + 1,
            pendiente: entregado ? prev.pendiente : prev.pendiente + 1,
            entregado: entregado ? prev.entregado + 1 : prev.entregado,
        }))
        if (page === 0 && !busquedaAplicada && (filtro === 'TODOS' || filtro === creado.estado)) {
            setPedidos(prev => [creado, ...prev].slice(0, PAGE_SIZE))
            setTotalElements(prev => prev + 1)
        }
        onMensaje(
            entregado
                ? `Pedido entregado en hab. ${creado.habitacionNumero} — sumado al consumo`
                : 'Pedido registrado — pendiente de entrega'
        )
        if (entregado) onCambio?.()
        sincronizarDesdeInicio()
    }

    const cambiarEstado = async (pedido: Pedido, nuevo: Pedido['estado']) => {
        setAccionId(pedido.id)
        try {
            const actualizado = await pedidoService.cambiarEstado(pedido.id, nuevo)
            setPedidoACancelar(null)
            setPedidos(prev => {
                if (filtro !== 'TODOS' && actualizado.estado !== filtro) {
                    return prev.filter(p => p.id !== pedido.id)
                }
                return prev.map(p => p.id === pedido.id ? actualizado : p)
            })
            onMensaje(
                nuevo === 'ENTREGADO'
                    ? 'Pedido entregado — se sumó al consumo de la reserva'
                    : 'Pedido cancelado' + (pedido.estado === 'ENTREGADO'
                        ? ' — se quitó del consumo'
                        : '')
            )
            onCambio?.()
            void cargar(false, true)
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setPedidoACancelar(null)
                onMensaje(e instanceof Error ? e.message : 'Error al cambiar estado')
            }
        } finally {
            setAccionId(null)
        }
    }

    return (
        <div className="flex flex-col lg:h-full lg:min-h-0 gap-4">

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 flex-shrink-0">
                {[
                    { label: 'Total',      value: stats.todos,     color: 'text-ink'         },
                    { label: 'Pendiente',  value: stats.pendiente, color: 'text-amber-600'   },
                    { label: 'Entregados', value: stats.entregado, color: 'text-emerald-600' },
                    { label: 'Cancelados', value: stats.cancelado, color: 'text-gray-400'    },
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
                        { id: 'TODOS',     label: 'Todos' },
                        { id: 'PENDIENTE', label: `Pendientes (${stats.pendiente})` },
                        { id: 'ENTREGADO', label: 'Entregados' },
                        { id: 'CANCELADO', label: 'Cancelados' },
                    ] as { id: Filtro; label: string }[]).map(t => (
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
                    placeholder="Buscar por habitación o huésped..."
                    aria-label="Buscar pedidos"
                    className="t-input flex-1 min-w-40"
                />

                <ToolbarActions
                    onRefresh={() => cargar(true, true).then(ok => { if (ok) onMensaje('Pedidos actualizados') })}
                    cargando={refrescando}
                    refreshAriaLabel="Actualizar pedidos"
                    crear={{ onClick: () => setModalAbierto(true), label: '+ Pedido' }}
                />
            </div>

            {error && (
                <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
            )}

            <div className="overflow-x-auto lg:flex-1 lg:min-h-0 lg:overflow-auto t-card">
                {!cargadoInicial ? (
                    <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                        <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                        Cargando pedidos...
                    </div>
                ) : pedidos.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <IconBell className="w-7 h-7 opacity-25" />
                        <div className="text-[13px]">No hay pedidos</div>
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
                                {['Fecha / Hora', 'Hab.', 'Huésped', 'Detalle', 'Total', 'Registró', 'Estado', '']
                                    .map((col, i) => (
                                        <th key={i} className="t-th">{col}</th>
                                    ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                            {pedidos.map(p => (
                                <tr key={p.id} className="bg-white hover:bg-gray-50/80 transition-colors">
                                    <td className="t-td font-mono text-gray-400">
                                        {formatFechaHora(p.createdAt)}
                                    </td>
                                    <td className="t-td font-mono font-semibold text-ink">
                                        {p.habitacionNumero}
                                    </td>
                                    <td className="t-td font-medium whitespace-nowrap text-ink">
                                        {p.nombreHuesped}
                                    </td>
                                    <td className="t-td text-gray-500 max-w-56 whitespace-normal">
                                        {p.items.map(i => `${i.cantidad}× ${i.nombre}`).join(' · ')}
                                        {p.notas && (
                                            <span className="text-gray-300"> — “{p.notas}”</span>
                                        )}
                                    </td>
                                    <td className="t-td font-mono font-medium whitespace-nowrap">
                                        {formatSoles(p.total)}
                                    </td>
                                    <td className="t-td text-gray-400">
                                        {p.creadoPor}
                                    </td>
                                    <td className="t-td">
                                        <span className={`t-badge ${CONST_ESTADO[p.estado].cls}`}>
                                            {LABEL_ESTADO[p.estado]}
                                        </span>
                                    </td>
                                    <td className="t-td text-right">
                                        {p.estado === 'PENDIENTE' && (
                                            <>
                                                <RowAction
                                                    color="verde"
                                                    onClick={() => void cambiarEstado(p, 'ENTREGADO')}
                                                    disabled={accionId === p.id}
                                                >
                                                    Entregar
                                                </RowAction>
                                                <RowAction
                                                    color="gris"
                                                    onClick={() => setPedidoACancelar(p)}
                                                    disabled={accionId === p.id}
                                                >
                                                    Cancelar
                                                </RowAction>
                                            </>
                                        )}
                                        {p.estado === 'ENTREGADO' && (!p.estadoReserva || p.estadoReserva === 'CHECKIN') && (
                                            <RowAction
                                                color="gris"
                                                onClick={() => setPedidoACancelar(p)}
                                                disabled={accionId === p.id}
                                            >
                                                Cancelar
                                            </RowAction>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap flex-shrink-0 text-[11px] text-gray-400">
                <span>
                    {totalElements} pedido{totalElements === 1 ? '' : 's'}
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

            <NuevoPedidoModal
                abierto={modalAbierto}
                onCerrar={() => setModalAbierto(false)}
                onCreado={handlePedidoCreado}
            />

            <ConfirmModal
                abierto={pedidoACancelar !== null}
                titulo="Cancelar pedido"
                mensaje={pedidoACancelar?.estado === 'ENTREGADO'
                    ? `¿Cancelar el pedido entregado de la hab. ${pedidoACancelar.habitacionNumero} (${formatSoles(pedidoACancelar.total)})? Se descontará del consumo de la reserva.`
                    : `¿Cancelar este pedido pendiente de la hab. ${pedidoACancelar?.habitacionNumero ?? ''}?`}
                textoConfirmar="Sí, cancelar"
                peligro
                procesando={accionId !== null}
                onConfirmar={() => {
                    if (pedidoACancelar) return cambiarEstado(pedidoACancelar, 'CANCELADO')
                }}
                onCancelar={() => setPedidoACancelar(null)}
            />
        </div>
    )
}
