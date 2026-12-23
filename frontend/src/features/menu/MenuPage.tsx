import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, normalizarTexto } from '@/lib/format'
import { validarMontoObligatorio } from '@/lib/validacionMonto'
import { useAuthStore } from '@/store/useAuthStore'
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { Modal } from '@/components/Modal'
import { RowAction, FormActions, ConfirmModal, ErrorBanner, ToolbarActions } from '@/components/ui'
import { IconStore } from '@/components/Icons'
import {
    menuService,
    MenuItem,
    MenuItemForm,
} from '@/services/menuService'

interface Props {
    onMensaje: (texto: string) => void
    refreshSignal?: number
    activa?: boolean
}

type FiltroMenu = 'TODOS' | 'DISPONIBLES' | 'AGOTADOS' | 'STOCK_BAJO'

const STOCK_BAJO_LIMITE = 5

const FORM_VACIO: MenuItemForm = {
    nombre: '', descripcion: null,
    precio: 0, disponible: true, stock: null,
}

function esStockBajo(item: MenuItem): boolean {
    return item.stock !== null && item.stock !== undefined && item.stock > 0 && item.stock <= STOCK_BAJO_LIMITE
}

function validarStockOpcional(valor: string): { valor: number | null; error: string | null } {
    const limpio = valor.trim()
    if (!limpio) return { valor: null, error: null }
    if (!/^\d+$/.test(limpio)) {
        return { valor: null, error: 'El stock debe ser un número entero mayor o igual a 0' }
    }
    const n = Number(limpio)
    if (!Number.isSafeInteger(n) || n < 0 || n > 99999) {
        return { valor: null, error: 'El stock debe estar entre 0 y 99,999 unidades' }
    }
    return { valor: n, error: null }
}

export function MenuPage({ onMensaje, refreshSignal = 0, activa = true }: Props) {
    const rol = useAuthStore(s => s.rol)
    const esAdmin = rol === 'ADMIN'

    const [items,          setItems]          = useState<MenuItem[]>([])
    const [cargadoInicial, setCargadoInicial] = useState(false)
    const [refrescando,    setRefrescando]    = useState(false)
    const [error,          setError]          = useState<string | null>(null)
    const [busqueda,       setBusqueda]       = useState('')
    const [filtro,         setFiltro]         = useState<FiltroMenu>('TODOS')

    const [modalAbierto,   setModalAbierto]   = useState(false)
    const [editando,       setEditando]       = useState<MenuItem | null>(null)
    const [form,           setForm]           = useState<MenuItemForm>(FORM_VACIO)
    const [precioInput,    setPrecioInput]    = useState('')
    const [stockInput,     setStockInput]     = useState('')
    const [guardando,      setGuardando]      = useState(false)
    const [errorForm,      setErrorForm]      = useState<string | null>(null)
    const [cambiandoId,    setCambiandoId]    = useState<number | null>(null)
    const [eliminandoId,   setEliminandoId]   = useState<number | null>(null)
    const [itemAEliminar,  setItemAEliminar]  = useState<MenuItem | null>(null)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)
    const prevSignalRef = useRef(refreshSignal)

    const cargar = useCallback(async (manual = false): Promise<boolean> => {
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const data = await menuService.listar()
            if (id !== secuencia.current) return false
            setItems(data)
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
    }, [])

    useEffect(() => { void cargar(false) }, [cargar])

    useEffect(() => {
        if (refreshSignal === prevSignalRef.current) return
        prevSignalRef.current = refreshSignal
        if (activa) void cargar(false)
    }, [refreshSignal, activa, cargar])

    useEffect(() => {
        if (activa && !prevActivaRef.current && yaCargoRef.current) {
            void cargar(false)
        }
        prevActivaRef.current = activa
    }, [activa, cargar])

    const stats = useMemo(() => {
        let disponibles = 0
        let agotados = 0
        let stockBajo = 0
        let totalUnidades = 0
        let totalIngresos = 0
        for (const item of items) {
            if (item.disponible) disponibles++
            else agotados++
            if (esStockBajo(item)) stockBajo++
            totalUnidades += item.unidadesVendidas ?? 0
            totalIngresos += item.ingresosGenerados ?? 0
        }
        return { total: items.length, disponibles, agotados, stockBajo, totalUnidades, totalIngresos }
    }, [items])

    const filtradas = useMemo(() => {
        const q = normalizarTexto(busqueda).trim()
        return items.filter(i => {
            if (filtro === 'DISPONIBLES' && !i.disponible) return false
            if (filtro === 'AGOTADOS' && i.disponible) return false
            if (filtro === 'STOCK_BAJO' && !esStockBajo(i)) return false
            if (!q) return true
            return (
                normalizarTexto(i.nombre).includes(q) ||
                normalizarTexto(i.descripcion).includes(q)
            )
        })
    }, [items, busqueda, filtro])

    const abrirCrear = () => {
        setEditando(null)
        setForm(FORM_VACIO)
        setPrecioInput('')
        setStockInput('')
        setErrorForm(null)
        setModalAbierto(true)
    }

    const abrirEditar = (item: MenuItem) => {
        setEditando(item)
        setForm({
            nombre: item.nombre,
            descripcion: item.descripcion ?? '',
            precio: item.precio,
            disponible: item.disponible,
            stock: item.stock,
        })
        setPrecioInput(String(item.precio))
        setStockInput(item.stock != null ? String(item.stock) : '')
        setErrorForm(null)
        setModalAbierto(true)
    }

    const guardar = async (e: React.FormEvent) => {
        e.preventDefault()
        if (guardando) return
        const nombre = form.nombre.trim()
        if (!nombre) return setErrorForm('El nombre del producto es obligatorio')
        const precioRes = validarMontoObligatorio(precioInput, 'El precio')
        if (precioRes.error || precioRes.valor == null) {
            return setErrorForm(precioRes.error ?? 'El precio es inválido')
        }
        const stockRes = validarStockOpcional(stockInput)
        if (stockRes.error) {
            return setErrorForm(stockRes.error)
        }

        const precio = precioRes.valor
        const stock = stockRes.valor
        const disponible = stock === 0 ? false : form.disponible

        setGuardando(true)
        setErrorForm(null)
        try {
            const payload: MenuItemForm = {
                nombre,
                descripcion: (form.descripcion ?? '').trim() || null,
                precio,
                disponible,
                stock,
            }
            if (editando) {
                const actualizado = await menuService.actualizar(editando.id, payload)
                setItems(prev => prev
                    .map(i => i.id === editando.id ? actualizado : i)
                    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
                onMensaje('Producto actualizado')
            } else {
                const creado = await menuService.crear(payload)
                setItems(prev => [...prev, creado]
                    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
                onMensaje('Producto agregado a la tienda')
            }
            setModalAbierto(false)
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            setErrorForm(err instanceof Error ? err.message : 'Error al guardar')
        } finally {
            setGuardando(false)
        }
    }

    const alternarDisponibilidad = async (item: MenuItem) => {
        if (!esAdmin || cambiandoId === item.id) return
        setCambiandoId(item.id)
        setError(null)
        try {
            const nuevoEstado = !item.disponible
            const actualizado = await menuService.cambiarDisponibilidad(item.id, nuevoEstado)
            setItems(prev => prev.map(i => i.id === item.id ? actualizado : i))
            onMensaje(
                nuevoEstado
                    ? `${item.nombre} marcado como disponible`
                    : `${item.nombre} marcado como agotado`
            )
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setError(e instanceof Error ? e.message : 'No se pudo cambiar la disponibilidad')
            }
        } finally {
            setCambiandoId(null)
        }
    }

    const confirmarEliminar = async () => {
        if (!itemAEliminar) return
        setEliminandoId(itemAEliminar.id)
        try {
            await menuService.eliminar(itemAEliminar.id)
            setItemAEliminar(null)
            onMensaje('Producto retirado de la tienda')
            void cargar(false)
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setItemAEliminar(null)
                onMensaje(e instanceof Error ? e.message : 'Error al eliminar')
            }
        } finally {
            setEliminandoId(null)
        }
    }

    const stockCeroEnModal = stockInput.trim() === '0'

    return (
        <div className="flex flex-col lg:h-full lg:min-h-0 gap-4">

            {/* ── KPIs de la tienda ───────────────────────────────── */}
            {cargadoInicial && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 flex-shrink-0">
                    <div className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="t-label">Catálogo</div>
                        <div className="flex flex-wrap items-baseline gap-x-1.5 mt-0.5">
                            <span className="text-[18px] sm:text-[20px] font-semibold font-mono text-ink">
                                {stats.total}
                            </span>
                            <span className="text-[11px] font-sans font-normal text-gray-400">
                                {stats.disponibles} disponibles
                            </span>
                        </div>
                    </div>
                    <div className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="t-label">Agotados</div>
                        <div className={`text-[18px] sm:text-[20px] font-semibold font-mono mt-0.5 ${
                            stats.agotados > 0 ? 'text-red-500' : 'text-gray-400'
                        }`}>
                            {stats.agotados}
                        </div>
                    </div>
                    <div className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="t-label">Stock bajo (≤ {STOCK_BAJO_LIMITE})</div>
                        <div className={`text-[18px] sm:text-[20px] font-semibold font-mono mt-0.5 ${
                            stats.stockBajo > 0 ? 'text-amber-600' : 'text-gray-400'
                        }`}>
                            {stats.stockBajo}
                        </div>
                    </div>
                    <div className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="t-label">Ventas entregadas</div>
                        <div className="flex flex-wrap items-baseline gap-x-1.5 mt-0.5">
                            <span className="text-[18px] sm:text-[20px] font-semibold font-mono text-emerald-600">
                                {formatSoles(stats.totalIngresos)}
                            </span>
                            <span className="text-[11px] font-sans font-normal text-gray-400">
                                {stats.totalUnidades} uds.
                            </span>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Filtros y búsqueda ──────────────────────────────── */}
            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <div className="t-seg">
                    {([
                        { id: 'TODOS',       label: 'Todos'       },
                        { id: 'DISPONIBLES', label: 'Disponibles' },
                        { id: 'AGOTADOS',    label: 'Agotados'    },
                        { id: 'STOCK_BAJO',  label: `Stock bajo${stats.stockBajo > 0 ? ` (${stats.stockBajo})` : ''}` },
                    ] as { id: FiltroMenu; label: string }[]).map(f => (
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
                    placeholder="Buscar producto..."
                    aria-label="Buscar en la tienda"
                    className="t-input flex-1 min-w-40"
                />

                <ToolbarActions
                    onRefresh={() => cargar(true).then(ok => { if (ok) onMensaje('Tienda actualizada') })}
                    cargando={refrescando}
                    refreshAriaLabel="Actualizar tienda"
                    crear={esAdmin ? { onClick: abrirCrear, label: '+ Producto' } : undefined}
                />
            </div>

            {error && (
                <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
            )}

            <div className="overflow-x-auto lg:flex-1 lg:min-h-0 lg:overflow-auto t-card">
                {!cargadoInicial ? (
                    <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                        <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                        Cargando tienda...
                    </div>
                ) : filtradas.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <IconStore className="w-7 h-7 opacity-25" />
                        <div className="text-[13px]">No hay productos</div>
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-fog/80 backdrop-blur-sm border-b border-gray-200/60">
                                {['Producto', 'Precio', 'Stock', 'Vendidos', 'Estado', '']
                                    .map((col, i) => (
                                        <th key={i} className="t-th">{col}</th>
                                    ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                            {filtradas.map(item => {
                                const bloqueadoSinStock = !item.disponible && item.stock === 0
                                return (
                                    <tr
                                        key={item.id}
                                        className="bg-white hover:bg-gray-50/80 transition-colors"
                                    >
                                        <td className="t-td max-w-xs">
                                            <div className="font-medium text-ink truncate">{item.nombre}</div>
                                            {item.descripcion && (
                                                <div className="text-[11px] text-gray-400 truncate mt-0.5">
                                                    {item.descripcion}
                                                </div>
                                            )}
                                        </td>
                                        <td className="t-td font-mono whitespace-nowrap">
                                            {formatSoles(item.precio)}
                                        </td>
                                        <td className="t-td whitespace-nowrap">
                                            {item.stock == null ? (
                                                <span className="text-[11px] text-gray-400">Sin límite</span>
                                            ) : item.stock === 0 ? (
                                                <span className="t-badge bg-red-50 text-red-700 border-red-200 font-mono">
                                                    0 uds.
                                                </span>
                                            ) : item.stock <= STOCK_BAJO_LIMITE ? (
                                                <span className="t-badge bg-amber-50 text-amber-700 border-amber-200 font-mono">
                                                    {item.stock} uds. · bajo
                                                </span>
                                            ) : (
                                                <span className="font-mono text-[12px] text-gray-600">
                                                    {item.stock} uds.
                                                </span>
                                            )}
                                        </td>
                                        <td className="t-td whitespace-nowrap">
                                            {item.unidadesVendidas > 0 ? (
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono text-[12px] text-ink">
                                                        {item.unidadesVendidas}
                                                    </span>
                                                    <span className="font-mono text-[11px] text-gray-400">
                                                        {formatSoles(item.ingresosGenerados)}
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="text-[11px] text-gray-300">—</span>
                                            )}
                                        </td>
                                        <td className="t-td whitespace-nowrap">
                                            {esAdmin ? (
                                                <button
                                                    type="button"
                                                    onClick={() => void alternarDisponibilidad(item)}
                                                    disabled={cambiandoId === item.id || bloqueadoSinStock}
                                                    title={
                                                        bloqueadoSinStock
                                                            ? 'Stock en 0 — edita el producto para reponer stock'
                                                            : item.disponible
                                                                ? 'Clic para marcar como agotado'
                                                                : 'Clic para marcar como disponible'
                                                    }
                                                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full border transition-colors disabled:opacity-50 ${
                                                        item.disponible
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                                            : 'bg-gray-100 text-gray-500 border-gray-200 hover:bg-gray-200'
                                                    }`}
                                                >
                                                    <span className={`w-1.5 h-1.5 t-dot ${
                                                        item.disponible ? 'bg-emerald-500' : 'bg-gray-400'
                                                    }`} />
                                                    {cambiandoId === item.id
                                                        ? '...'
                                                        : item.disponible ? 'Disponible' : 'Agotado'}
                                                </button>
                                            ) : item.disponible ? (
                                                <span className="text-[11px] text-green-600 font-medium flex items-center gap-1.5">
                                                    <span className="w-1.5 h-1.5 t-dot bg-green-500" />
                                                    Disponible
                                                </span>
                                            ) : (
                                                <span className="text-[11px] text-gray-400">Agotado</span>
                                            )}
                                        </td>
                                        <td className="t-td text-right whitespace-nowrap">
                                            {esAdmin && (
                                                <>
                                                    <RowAction
                                                        onClick={() => abrirEditar(item)}
                                                        title="Editar producto"
                                                    >
                                                        Editar
                                                    </RowAction>
                                                    <RowAction
                                                        color="gris"
                                                        onClick={() => setItemAEliminar(item)}
                                                        disabled={eliminandoId === item.id}
                                                        title="Retirar de la tienda"
                                                    >
                                                        {eliminandoId === item.id ? '...' : 'Quitar'}
                                                    </RowAction>
                                                </>
                                            )}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="text-[11px] text-gray-400 text-right flex-shrink-0">
                {filtradas.length} de {items.length} productos
            </div>

            <Modal
                abierto={modalAbierto}
                titulo={editando ? 'Editar producto' : 'Nuevo producto'}
                onCerrar={() => { if (!guardando) setModalAbierto(false) }}
            >
                <form noValidate onSubmit={e => void guardar(e)} className="space-y-4">
                    <div>
                        <label className="t-label" htmlFor="mi-nombre">
                            Nombre del producto *
                        </label>
                        <input
                            id="mi-nombre"
                            maxLength={100}
                            value={form.nombre}
                            onChange={e => setForm({ ...form, nombre: e.target.value })}
                            autoFocus
                            className="t-input"
                        />
                    </div>

                    <div>
                        <label className="t-label" htmlFor="mi-desc">
                            Descripción
                        </label>
                        <textarea
                            id="mi-desc"
                            maxLength={255}
                            value={form.descripcion ?? ''}
                            onChange={e => setForm({ ...form, descripcion: e.target.value })}
                            rows={2}
                            className="t-input resize-none"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="t-label" htmlFor="mi-precio">
                                Precio (S/) *
                            </label>
                            <input
                                id="mi-precio"
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={precioInput}
                                onChange={e => setPrecioInput(e.target.value)}
                                className="t-input"
                            />
                        </div>

                        <div>
                            <label className="t-label" htmlFor="mi-stock">
                                Stock (opcional)
                            </label>
                            <input
                                id="mi-stock"
                                type="number"
                                min="0"
                                max="99999"
                                step="1"
                                value={stockInput}
                                onChange={e => setStockInput(e.target.value)}
                                placeholder="Sin límite"
                                className="t-input"
                            />
                        </div>
                    </div>

                    <p className="text-[11px] text-gray-400 -mt-2">
                        Déjalo vacío para productos sin límite (ej. desayunos o lavandería). Si defines stock, se descuenta automáticamente al entregar cada pedido.
                    </p>

                    <label className={`flex items-center gap-2 text-[13px] cursor-pointer ${
                        stockCeroEnModal ? 'text-gray-400' : 'text-gray-600'
                    }`}>
                        <input
                            type="checkbox"
                            checked={stockCeroEnModal ? false : form.disponible}
                            disabled={stockCeroEnModal}
                            onChange={e => setForm({ ...form, disponible: e.target.checked })}
                            className="w-4 h-4 accent-apple"
                        />
                        {stockCeroEnModal
                            ? 'Se guardará como agotado (stock en 0)'
                            : 'Disponible para pedidos'}
                    </label>

                    {errorForm && (
                        <ErrorBanner variante="sm">{errorForm}</ErrorBanner>
                    )}

                    <FormActions
                        onCancelar={() => setModalAbierto(false)}
                        guardando={guardando}
                        texto="Guardar"
                        textoGuardando="Guardando..."
                        minAncho="min-w-[92px]"
                        submit
                    />
                </form>
            </Modal>

            <ConfirmModal
                abierto={itemAEliminar !== null}
                titulo="Retirar producto"
                mensaje={itemAEliminar
                    ? `¿Retirar "${itemAEliminar.nombre}" de la tienda? Si tiene pedidos históricos se marcará como agotado.`
                    : ''}
                textoConfirmar="Sí, retirar"
                peligro
                procesando={eliminandoId !== null}
                onConfirmar={confirmarEliminar}
                onCancelar={() => setItemAEliminar(null)}
            />
        </div>
    )
}
