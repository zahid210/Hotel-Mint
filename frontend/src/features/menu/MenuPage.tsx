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
    activa?: boolean
}

const FORM_VACIO: MenuItemForm = {
    nombre: '', descripcion: null,
    precio: 0, disponible: true,
}

export function MenuPage({ onMensaje, activa = true }: Props) {
    const rol = useAuthStore(s => s.rol)
    const esAdmin = rol === 'ADMIN'

    const [items,          setItems]          = useState<MenuItem[]>([])
    const [cargadoInicial, setCargadoInicial] = useState(false)
    const [refrescando,    setRefrescando]    = useState(false)
    const [error,          setError]          = useState<string | null>(null)
    const [busqueda,       setBusqueda]       = useState('')

    const [modalAbierto,   setModalAbierto]   = useState(false)
    const [editando,       setEditando]       = useState<MenuItem | null>(null)
    const [form,           setForm]           = useState<MenuItemForm>(FORM_VACIO)
    const [precioInput,    setPrecioInput]    = useState('')
    const [guardando,      setGuardando]      = useState(false)
    const [errorForm,      setErrorForm]      = useState<string | null>(null)
    const [eliminandoId,   setEliminandoId]   = useState<number | null>(null)
    const [itemAEliminar,  setItemAEliminar]  = useState<MenuItem | null>(null)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)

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
        if (activa && !prevActivaRef.current && yaCargoRef.current) {
            void cargar(false)
        }
        prevActivaRef.current = activa
    }, [activa, cargar])

    const filtradas = useMemo(() => {
        const q = normalizarTexto(busqueda).trim()
        if (!q) return items
        return items.filter(i =>
            normalizarTexto(i.nombre).includes(q) ||
            normalizarTexto(i.descripcion).includes(q)
        )
    }, [items, busqueda])

    const abrirCrear = () => {
        setEditando(null)
        setForm(FORM_VACIO)
        setPrecioInput('')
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
        })
        setPrecioInput(String(item.precio))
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
        const precio = precioRes.valor

        setGuardando(true)
        setErrorForm(null)
        try {
            const payload: MenuItemForm = {
                ...form,
                nombre,
                precio,
                descripcion: (form.descripcion ?? '').trim() || null,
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

    return (
        <div className="flex flex-col h-full min-h-0 gap-4">

            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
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

            <div className="flex-1 min-h-0 overflow-auto t-card">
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
                                {['Producto', 'Descripción', 'Precio', 'Estado', '']
                                    .map((col, i) => (
                                        <th key={i} className="t-th">{col}</th>
                                    ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                            {filtradas.map(item => (
                                <tr
                                    key={item.id}
                                    className="bg-white hover:bg-gray-50/80 transition-colors"
                                >
                                    <td className="t-td font-medium whitespace-nowrap text-ink">
                                        {item.nombre}
                                    </td>
                                    <td className="t-td text-gray-400 max-w-64 truncate">
                                        {item.descripcion ?? '—'}
                                    </td>
                                    <td className="t-td font-mono whitespace-nowrap">
                                        {formatSoles(item.precio)}
                                    </td>
                                    <td className="t-td">
                                        {item.disponible ? (
                                            <span className="text-[11px] text-green-600 font-medium flex items-center gap-1.5">
                                                <span className="w-1.5 h-1.5 t-dot bg-green-500" />
                                                Disponible
                                            </span>
                                        ) : (
                                            <span className="text-[11px] text-gray-400">Agotado</span>
                                        )}
                                    </td>
                                    <td className="t-td text-right">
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
                            ))}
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

                    <label className="flex items-center gap-2 text-[13px] text-gray-600 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={form.disponible}
                            onChange={e => setForm({ ...form, disponible: e.target.checked })}
                            className="w-4 h-4 accent-apple"
                        />
                        Disponible para pedidos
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
