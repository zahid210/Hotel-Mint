import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, capitalizar } from '@/lib/format'
import { useAuthStore } from '@/store/useAuthStore'
import { useState, useMemo, useEffect, useCallback } from 'react'
import { Modal } from '@/components/Modal'
import { RowAction, FormActions, ConfirmModal, ErrorBanner, ToolbarActions } from '@/components/ui'
import {
    menuService,
    MenuItem,
    MenuItemForm,
    CATEGORIAS,
    LABEL_CATEGORIA,
} from '@/services/menuService'

interface Props {
    onMensaje: (texto: string) => void
}

const FORM_VACIO: MenuItemForm = {
    nombre: '', descripcion: null,
    categoria: 'SNACKS', precio: 0, disponible: true,
}

export function MenuPage({ onMensaje }: Props) {
    const rol = useAuthStore(s => s.rol)
    const esAdmin = rol === 'ADMIN'

    const [items,     setItems]     = useState<MenuItem[]>([])
    const [cargando,  setCargando]  = useState(true)
    const [error,     setError]     = useState<string | null>(null)
    const [filtroCat, setFiltroCat] = useState<string>('TODAS')
    const [busqueda,  setBusqueda]  = useState('')

    const [modalAbierto,   setModalAbierto]   = useState(false)
    const [editando,       setEditando]       = useState<MenuItem | null>(null)
    const [form,           setForm]           = useState<MenuItemForm>(FORM_VACIO)
    const [precioInput,    setPrecioInput]    = useState('')
    const [guardando,      setGuardando]      = useState(false)
    const [errorForm,      setErrorForm]      = useState<string | null>(null)
    const [eliminandoId,   setEliminandoId]   = useState<number | null>(null)
    const [itemAEliminar,  setItemAEliminar]  = useState<MenuItem | null>(null)

    const cargar = useCallback(async () => {
        try {
            setCargando(true)
            setError(null)
            setItems(await menuService.listar())
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setError(e instanceof Error ? e.message : 'Error de conexión')
        } finally {
            setCargando(false)
        }
    }, [])

    useEffect(() => { void cargar() }, [cargar])

    const filtradas = useMemo(() => {
        let lista = [...items]
        if (filtroCat !== 'TODAS') lista = lista.filter(i => i.categoria === filtroCat)
        const q = busqueda.toLowerCase().trim()
        if (q) lista = lista.filter(i =>
            i.nombre.toLowerCase().includes(q) ||
            (i.descripcion ?? '').toLowerCase().includes(q)
        )
        return lista
    }, [items, filtroCat, busqueda])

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
            categoria: item.categoria,
            precio: item.precio,
            disponible: item.disponible,
        })
        setPrecioInput(String(item.precio))
        setErrorForm(null)
        setModalAbierto(true)
    }

    const guardar = async (e: React.FormEvent) => {
        e.preventDefault()
        const nombre = form.nombre.trim()
        const precio = Number(precioInput)
        if (!nombre) return setErrorForm('El nombre del producto es obligatorio')
        if (!form.categoria) return setErrorForm('Selecciona una categoría')
        if (!precio || precio <= 0) return setErrorForm('El precio debe ser mayor a 0')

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
                await menuService.actualizar(editando.id, payload)
                onMensaje('Producto actualizado')
            } else {
                await menuService.crear(payload)
                onMensaje('Producto agregado a la tienda')
            }
            setModalAbierto(false)
            await cargar()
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
            await cargar()
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setItemAEliminar(null)
                onMensaje(e instanceof Error ? e.message : 'Error al eliminar')
            }
        } finally {
            setEliminandoId(null)
        }
    }

    if (cargando && items.length === 0) return (
        <div className="flex items-center justify-center h-64 text-gray-400 text-[13px] gap-2">
            <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
            Cargando tienda...
        </div>
    )

    return (
        <div className="flex flex-col h-full min-h-0 gap-4">

            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <div className="t-seg flex-wrap">
                    {(['TODAS', ...CATEGORIAS] as string[]).map(c => (
                        <button
                            key={c}
                            type="button"
                            onClick={() => setFiltroCat(c)}
                            className={`t-seg-btn ${filtroCat === c ? 't-seg-btn--active' : ''}`}
                        >
                            {c === 'TODAS' ? 'Todo' : capitalizar(LABEL_CATEGORIA[c] ?? c)}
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
                    onRefresh={() => cargar().then(() => onMensaje('Tienda actualizada'))}
                    cargando={cargando}
                    refreshAriaLabel="Actualizar tienda"
                    crear={esAdmin ? { onClick: abrirCrear, label: '+ Producto' } : undefined}
                />
            </div>

            {error && (
                <ErrorBanner onRetry={() => void cargar()}>{error}</ErrorBanner>
            )}

            <div className="flex-1 min-h-0 overflow-auto t-card">
                {filtradas.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <div className="text-3xl opacity-10">○</div>
                        <div className="text-[13px]">No hay productos</div>
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-fog/80 backdrop-blur-sm border-b border-gray-200/60">
                                {['Producto', 'Descripción', 'Categoría', 'Precio', 'Estado', '']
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
                                    <td className="t-td">
                                        <span className="t-badge bg-gray-100 text-gray-600 border-transparent">
                                            {capitalizar(LABEL_CATEGORIA[item.categoria] ?? item.categoria)}
                                        </span>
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
                onCerrar={() => setModalAbierto(false)}
            >
                <form onSubmit={e => void guardar(e)} className="space-y-4">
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

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="t-label" htmlFor="mi-cat">
                                Categoría *
                            </label>
                            <select
                                id="mi-cat"
                                value={form.categoria}
                                onChange={e => setForm({ ...form, categoria: e.target.value })}
                                className="t-input"
                            >
                                {CATEGORIAS.map(c => (
                                    <option key={c} value={c}>
                                        {capitalizar(LABEL_CATEGORIA[c])}
                                    </option>
                                ))}
                            </select>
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
