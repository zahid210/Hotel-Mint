import { useState, useEffect, useMemo, useRef } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, normalizarTexto } from '@/lib/format'
import { Modal } from '@/components/Modal'
import { FormActions, ErrorBanner } from '@/components/ui'
import { pedidoService, type Pedido, type ItemPedido } from '@/services/pedidoService'
import { menuService, type MenuItem } from '@/services/menuService'
import { reservaService, type Reserva } from '@/services/reservaService'

const nuevaClavePedido = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`

interface Props {
    abierto: boolean
    reservaInicial?: Reserva | null
    onCerrar: () => void
    onCreado: (pedido: Pedido) => void
}

export function NuevoPedidoModal({ abierto, reservaInicial = null, onCerrar, onCreado }: Props) {
    const [reservas,         setReservas]         = useState<Reserva[]>([])
    const [menu,             setMenu]             = useState<MenuItem[]>([])
    const [reservaSel,       setReservaSel]       = useState<string>('')
    const [cantidades,       setCantidades]       = useState<Record<number, number>>({})
    const [notas,            setNotas]            = useState('')
    const [entregarAhora,    setEntregarAhora]    = useState(true)
    const [cargandoModal,    setCargandoModal]    = useState(false)
    const [guardando,        setGuardando]        = useState(false)
    const [errorForm,        setErrorForm]        = useState<string | null>(null)
    const [busquedaProducto, setBusquedaProducto] = useState('')

    const secuenciaModal = useRef(0)
    const idempotencyKeyRef = useRef<string>(nuevaClavePedido())

    useEffect(() => {
        if (!abierto) return
        const seq = ++secuenciaModal.current
        idempotencyKeyRef.current = nuevaClavePedido()
        setCargandoModal(true)
        setReservaSel(reservaInicial?.id ?? '')
        setCantidades({})
        setNotas('')
        setEntregarAhora(true)
        setErrorForm(null)
        setBusquedaProducto('')

        Promise.all([
            reservaInicial ? Promise.resolve([reservaInicial]) : reservaService.listarActivas(),
            menuService.listar(true),
        ])
            .then(([todas, productos]) => {
                if (seq !== secuenciaModal.current) return
                const ordenadas = todas
                    .filter(r => r.estado === 'CHECKIN')
                    .sort((a, b) => a.habitacionNumero.localeCompare(b.habitacionNumero, 'es', { numeric: true }))
                setReservas(ordenadas)
                setMenu(productos)
            })
            .catch((e: unknown) => {
                if (seq !== secuenciaModal.current) return
                if (!esSesionExpirada(e)) {
                    setErrorForm(e instanceof Error ? e.message : 'Error al cargar datos')
                }
            })
            .finally(() => {
                if (seq === secuenciaModal.current) setCargandoModal(false)
            })
    }, [abierto, reservaInicial])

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

    const totalEstimado = useMemo(
        () => menu.reduce((acc, m) => acc + (cantidades[m.id] ?? 0) * m.precio, 0),
        [menu, cantidades]
    )

    const menuFiltrado = useMemo(() => {
        const q = normalizarTexto(busquedaProducto).trim()
        if (!q) return menu
        return menu.filter(m =>
            normalizarTexto(m.nombre).includes(q) ||
            normalizarTexto(m.descripcion).includes(q)
        )
    }, [menu, busquedaProducto])

    const handleSubmit = async (e: React.FormEvent) => {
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
                    entregarInmediatamente: entregarAhora,
                },
                idempotencyKeyRef.current
            )
            idempotencyKeyRef.current = nuevaClavePedido()
            onCreado(creado)
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            setErrorForm(err instanceof Error ? err.message : 'Error al registrar pedido')
        } finally {
            setGuardando(false)
        }
    }

    return (
        <Modal
            abierto={abierto}
            titulo={reservaInicial ? `Nuevo pedido — Hab. ${reservaInicial.habitacionNumero}` : 'Nuevo pedido'}
            onCerrar={() => { if (!guardando) onCerrar() }}
        >
            <form noValidate onSubmit={e => void handleSubmit(e)} className="space-y-4">
                {reservaInicial ? (
                    <div className="px-3 py-2 rounded-lg bg-fog/70 border border-gray-200/70 text-xs text-gray-600">
                        Hab. <strong className="font-mono text-ink">{reservaInicial.habitacionNumero}</strong>
                        {' — '}{reservaInicial.nombreHuesped} {reservaInicial.apellidoHuesped}
                    </div>
                ) : (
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
                )}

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
                                <div key={m.id} className="flex items-center justify-between px-3.5 py-2.5 glass">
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

                <label className="flex items-center gap-2 text-[12px] text-gray-600 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={entregarAhora}
                        onChange={e => {
                            idempotencyKeyRef.current = nuevaClavePedido()
                            setEntregarAhora(e.target.checked)
                        }}
                        className="w-4 h-4 accent-emerald-600"
                    />
                    Entregar ahora (descuenta stock y suma al consumo de inmediato)
                </label>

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
                        placeholder="Ej. frío, habitación 203..."
                        className="t-input"
                    />
                </div>

                {errorForm && <ErrorBanner variante="sm">{errorForm}</ErrorBanner>}

                <FormActions
                    onCancelar={onCerrar}
                    guardando={guardando}
                    texto={entregarAhora ? 'Registrar y entregar' : 'Registrar pedido'}
                    textoGuardando="Registrando..."
                    submit
                />
            </form>
        </Modal>
    )
}
