import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, formatFechaHora, normalizarTexto } from '@/lib/format'
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { Modal } from '@/components/Modal'
import { RowAction, FormActions, ConfirmModal, ErrorBanner, ToolbarActions } from '@/components/ui'
import { IconBell } from '@/components/Icons'
import { pedidoService, type Pedido, type PedidoStats, LABEL_ESTADO, type ItemPedido } from '@/services/pedidoService'
import { menuService, type MenuItem } from '@/services/menuService'
import { reservaService, type Reserva } from '@/services/reservaService'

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

const nuevaClavePedido = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`

interface Props {
    onMensaje: (texto: string) => void
    activa?: boolean
}

export function PedidosPage({ onMensaje, activa = true }: Props) {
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
    const [reservas,         setReservas]         = useState<Reserva[]>([])
    const [menu,             setMenu]             = useState<MenuItem[]>([])
    const [reservaSel,       setReservaSel]       = useState<string>('')
    const [cantidades,       setCantidades]       = useState<Record<number, number>>({})
    const [notas,            setNotas]            = useState('')
    const [guardando,        setGuardando]        = useState(false)
    const [errorForm,        setErrorForm]        = useState<string | null>(null)
    const [busquedaProducto, setBusquedaProducto] = useState('')

    const [cargandoModal, setCargandoModal] = useState(false)
    const secuencia = useRef(0)
    const secuenciaModal = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)
    const idempotencyKeyRef = useRef<string>(nuevaClavePedido())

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

    const abrirNuevo = async () => {
        const seq = ++secuenciaModal.current
        idempotencyKeyRef.current = nuevaClavePedido()
        setModalAbierto(true)
        setCargandoModal(true)
        setReservaSel('')
        setCantidades({})
        setNotas('')
        setErrorForm(null)
        setBusquedaProducto('')
        try {
            const [todas, productos] = await Promise.all([
                reservaService.listarActivas(),
                menuService.listar(true),
            ])
            if (seq !== secuenciaModal.current) return
            setReservas(todas.filter(r => r.estado === 'CHECKIN'))
            setMenu(productos)
        } catch (e: unknown) {
            if (seq !== secuenciaModal.current) return
            if (!esSesionExpirada(e)) {
                setErrorForm(e instanceof Error ? e.message : 'Error al cargar datos')
            }
        } finally {
            if (seq === secuenciaModal.current) setCargandoModal(false)
        }
    }

    const agregar = (menuItemId: number, delta: number, maxStock?: number | null) => {
        idempotencyKeyRef.current = nuevaClavePedido()
        const tope = maxStock != null ? Math.min(100, maxStock) : 100
        setCantidades(prev => {
            const actual = prev[menuItemId] ?? 0
            const nuevo = Math.min(tope, actual + delta)
            if (nuevo <= 0) {
                const copia = { ...prev }
                delete copia[menuItemId]
                return copia
            }
            if (actual === 0 && Object.keys(prev).length >= 50) {
                setErrorForm('Máximo 50 productos distintos por pedido')
                return prev
            }
            return { ...prev, [menuItemId]: nuevo }
        })
    }

    const totalEstimado = useMemo(() => {
        return menu.reduce((acc, m) => acc + (cantidades[m.id] ?? 0) * m.precio, 0)
    }, [menu, cantidades])

    const crear = async (e: React.FormEvent) => {
        e.preventDefault()
        if (guardando) return
        if (!reservaSel) return setErrorForm('Selecciona la reserva del huésped')
        const items: ItemPedido[] = Object.entries(cantidades)
            .map(([id, cantidad]) => ({ menuItemId: Number(id), cantidad }))
        if (items.length === 0) return setErrorForm('Agrega al menos un producto')

        setGuardando(true)
        setErrorForm(null)
        try {
            const creado = await pedidoService.crear(
                {
                    reservaId: reservaSel,
                    items,
                    notas: notas.trim() || '',
                },
                idempotencyKeyRef.current
            )
            idempotencyKeyRef.current = nuevaClavePedido()
            setModalAbierto(false)
            setStats(prev => ({
                ...prev,
                todos: prev.todos + 1,
                pendiente: prev.pendiente + 1,
            }))
            if (page === 0 && !busquedaAplicada && (filtro === 'TODOS' || filtro === 'PENDIENTE')) {
                setPedidos(prev => [creado, ...prev].slice(0, PAGE_SIZE))
                setTotalElements(prev => prev + 1)
            }
            onMensaje('Pedido registrado — pendiente de entrega')
            sincronizarDesdeInicio()
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            setErrorForm(err instanceof Error ? err.message : 'Error al registrar pedido')
        } finally {
            setGuardando(false)
        }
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

    const menuFiltrado = useMemo(() => {
        const q = normalizarTexto(busquedaProducto).trim()
        if (!q) return menu
        return menu.filter(m =>
            normalizarTexto(m.nombre).includes(q) ||
            normalizarTexto(m.descripcion).includes(q)
        )
    }, [menu, busquedaProducto])

    return (
        <div className="flex flex-col h-full min-h-0 gap-4">

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-shrink-0">
                {[
                    { label: 'Total',      value: stats.todos,     color: 'text-ink'         },
                    { label: 'Pendiente',  value: stats.pendiente, color: 'text-amber-600'   },
                    { label: 'Entregados', value: stats.entregado, color: 'text-emerald-600' },
                    { label: 'Cancelados', value: stats.cancelado, color: 'text-gray-400'    },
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
                    crear={{ onClick: () => void abrirNuevo(), label: '+ Pedido' }}
                />
            </div>

            {error && (
                <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
            )}

            <div className="flex-1 min-h-0 overflow-auto t-card">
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
                                <tr key={p.id}
                                    className="bg-white hover:bg-gray-50/80 transition-colors">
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
                                        {p.items.map(i =>
                                            `${i.cantidad}× ${i.nombre}`
                                        ).join(' · ')}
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

            <div className="flex items-center justify-between gap-3 flex-shrink-0 text-[11px] text-gray-400">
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

            <Modal
                abierto={modalAbierto}
                titulo="Nuevo pedido"
                onCerrar={() => { if (!guardando) setModalAbierto(false) }}
            >
                <form noValidate onSubmit={e => void crear(e)} className="space-y-4">
                    <div>
                        <label className="t-label" htmlFor="ped-reserva">
                            Huésped (reserva con entrada) *
                        </label>
                        <select
                            id="ped-reserva"
                            value={reservaSel}
                            onChange={e => {
                                idempotencyKeyRef.current = nuevaClavePedido()
                                setReservaSel(e.target.value)
                            }}
                            className="t-input"
                        >
                            <option value="">Selecciona...</option>
                            {reservas.map(r => (
                                <option key={r.id} value={r.id}>
                                    Hab. {r.habitacionNumero} — {r.nombreHuesped} {r.apellidoHuesped}
                                </option>
                            ))}
                        </select>
                        {!cargandoModal && reservas.length === 0 && (
                            <div className="text-[12px] text-amber-600 mt-1.5">
                                No hay reservas con entrada registrada para registrar consumo.
                            </div>
                        )}
                    </div>

                    <div>
                        <div className="t-label mb-1">Productos *</div>
                        <input
                            type="text"
                            value={busquedaProducto}
                            onChange={e => setBusquedaProducto(e.target.value)}
                            placeholder="Buscar producto..."
                            aria-label="Buscar producto"
                            className="t-input mb-2.5"
                        />
                        <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-200/60 divide-y divide-gray-100/80">
                            {cargandoModal ? (
                                <div className="p-4 text-[12px] text-gray-400 text-center">
                                    Cargando productos...
                                </div>
                            ) : menuFiltrado.length === 0 ? (
                                <div className="p-4 text-[12px] text-gray-400 text-center">
                                    Sin productos disponibles
                                </div>
                            ) : menuFiltrado.map(m => {
                                const cant = cantidades[m.id] ?? 0
                                const tope = m.stock != null ? Math.min(100, m.stock) : 100
                                return (
                                    <div key={m.id}
                                         className="flex items-center justify-between px-3.5 py-2.5 glass">
                                        <div className="min-w-0">
                                            <div className="text-[13px] font-medium truncate text-ink">
                                                {m.nombre}
                                            </div>
                                            <div className="flex items-center gap-2 text-[11px] text-gray-400 font-mono">
                                                <span>{formatSoles(m.precio)}</span>
                                                {m.stock != null && (
                                                    <span className={m.stock <= 5 ? 'text-amber-600' : 'text-gray-400'}>
                                                        · Stock: {m.stock}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 flex-shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => agregar(m.id, -1, m.stock)}
                                                disabled={cant === 0}
                                                aria-label={`Quitar ${m.nombre}`}
                                                className="w-7 h-7 t-dot border border-gray-200
                                     text-gray-500 hover:bg-gray-50 disabled:opacity-30
                                     text-[14px] leading-none transition-colors"
                                            >−</button>
                                            <span className="w-5 text-center text-[12px] font-mono">
                                                {cant || ''}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => agregar(m.id, 1, m.stock)}
                                                disabled={cant >= tope}
                                                aria-label={`Agregar ${m.nombre}`}
                                                className="w-7 h-7 t-dot border border-gray-200
                                     text-gray-500 hover:bg-gray-50 disabled:opacity-30 text-[14px] leading-none
                                     transition-colors"
                                            >+</button>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                        <div className="flex justify-between items-center mt-2.5 text-[12px]">
                            <span className="text-gray-400">Total estimado</span>
                            <span className="font-mono font-semibold text-ink">
                                {formatSoles(totalEstimado)}
                            </span>
                        </div>
                    </div>

                    <div>
                        <label className="t-label" htmlFor="ped-notas">
                            Notas
                        </label>
                        <input
                            id="ped-notas"
                            maxLength={255}
                            value={notas}
                            onChange={e => {
                                idempotencyKeyRef.current = nuevaClavePedido()
                                setNotas(e.target.value)
                            }}
                            placeholder="Ej. sin sal, habitación 203..."
                            className="t-input"
                        />
                    </div>

                    {errorForm && (
                        <ErrorBanner variante="sm">{errorForm}</ErrorBanner>
                    )}

                    <FormActions
                        onCancelar={() => setModalAbierto(false)}
                        guardando={guardando}
                        texto="Registrar pedido"
                        textoGuardando="Registrando..."
                        submit
                    />
                </form>
            </Modal>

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
