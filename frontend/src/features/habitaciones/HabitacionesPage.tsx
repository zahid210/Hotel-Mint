import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, capitalizar, normalizarTexto } from '@/lib/format'
import { ESTADO_HAB_CFG } from '@/lib/estadoHabitacion'
import {
    habitacionService,
    TIPOS_HABITACION,
    type Habitacion,
    type HabitacionForm,
    type TipoHabitacion,
} from '@/services/habitacionService'
import { Modal } from '@/components/Modal'
import { RowAction, FormActions, ConfirmModal, ErrorBanner, ToolbarActions } from '@/components/ui'
import { IconBed } from '@/components/Icons'

type FiltroTipo = 'TODAS' | TipoHabitacion

interface Props {
    onMensaje: (texto: string) => void
    onCambio?: () => void
    activa?: boolean
}

const ordenarHabitaciones = (lista: Habitacion[]) =>
    [...lista].sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true }))

export function HabitacionesPage({ onMensaje, onCambio, activa = true }: Props) {
    const [habitaciones,   setHabitaciones]   = useState<Habitacion[]>([])
    const [cargadoInicial, setCargadoInicial] = useState(false)
    const [refrescando,    setRefrescando]    = useState(false)
    const [error,          setError]          = useState<string | null>(null)
    const [filtroTipo,     setFiltroTipo]     = useState<FiltroTipo>('TODAS')
    const [busqueda,       setBusqueda]       = useState('')

    const [modalAbierto,   setModalAbierto]   = useState(false)
    const [editando,       setEditando]       = useState<Habitacion | null>(null)
    const [numero,         setNumero]         = useState('')
    const [piso,           setPiso]           = useState('1')
    const [tipo,           setTipo]           = useState<TipoHabitacion>('SIMPLE')
    const [capacidad,      setCapacidad]      = useState('2')
    const [precioNoche,    setPrecioNoche]    = useState('')
    const [descripcion,    setDescripcion]    = useState('')
    const [guardando,      setGuardando]      = useState(false)
    const [errorForm,      setErrorForm]      = useState<string | null>(null)
    const [eliminandoId,   setEliminandoId]   = useState<number | null>(null)
    const [habAEliminar,   setHabAEliminar]   = useState<Habitacion | null>(null)
    const [cambiandoId,    setCambiandoId]    = useState<number | null>(null)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)

    const cargar = useCallback(async (manual = false): Promise<boolean> => {
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const data = await habitacionService.listarTodas()
            if (id !== secuencia.current) return false
            setHabitaciones(ordenarHabitaciones(data))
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

    const stats = useMemo(() => ({
        total:         habitaciones.length,
        libres:        habitaciones.filter(h => h.estado === 'LIBRE').length,
        ocupadas:      habitaciones.filter(h => h.estado === 'OCUPADA').length,
        mantenimiento: habitaciones.filter(h => h.estado === 'MANTENIMIENTO').length,
    }), [habitaciones])

    const filtradas = useMemo(() => {
        const q = normalizarTexto(busqueda).trim()
        return habitaciones.filter(h => {
            if (filtroTipo !== 'TODAS' && h.tipo !== filtroTipo) return false
            if (!q) return true
            return (
                normalizarTexto(h.numero).includes(q) ||
                normalizarTexto(`piso ${h.piso}`).includes(q) ||
                normalizarTexto(h.tipo).includes(q) ||
                normalizarTexto(h.estado).includes(q) ||
                normalizarTexto(h.descripcion).includes(q)
            )
        })
    }, [habitaciones, filtroTipo, busqueda])

    const abrirCrear = () => {
        setEditando(null)
        setNumero('')
        setPiso('1')
        setTipo('SIMPLE')
        setCapacidad('2')
        setPrecioNoche('')
        setDescripcion('')
        setErrorForm(null)
        setModalAbierto(true)
    }

    const abrirEditar = (h: Habitacion) => {
        setEditando(h)
        setNumero(h.numero)
        setPiso(String(h.piso))
        setTipo(h.tipo)
        setCapacidad(String(h.capacidad))
        setPrecioNoche(String(h.precioNoche))
        setDescripcion(h.descripcion ?? '')
        setErrorForm(null)
        setModalAbierto(true)
    }

    const guardar = async (e: React.FormEvent) => {
        e.preventDefault()
        if (guardando) return
        const numLimpio = numero.trim().toUpperCase()
        const pisoNum = Number(piso)
        const capNum = Number(capacidad)
        const precioNum = Number(precioNoche)

        if (!numLimpio) return setErrorForm('El número de habitación es obligatorio')
        if (!/^[A-Z0-9-]+$/.test(numLimpio)) {
            return setErrorForm('El número solo puede contener letras, números o guion')
        }
        if (!Number.isInteger(pisoNum) || pisoNum < 1 || pisoNum > 99) {
            return setErrorForm('El piso debe estar entre 1 y 99')
        }
        if (!Number.isInteger(capNum) || capNum < 1 || capNum > 10) {
            return setErrorForm('La capacidad debe estar entre 1 y 10')
        }
        if (!Number.isFinite(precioNum) || precioNum <= 0 || precioNum > 99999999.99) {
            return setErrorForm('El precio por noche debe ser mayor a 0 y válido')
        }
        if (Math.round(precioNum * 100) !== precioNum * 100) {
            return setErrorForm('El precio por noche debe tener como máximo 2 decimales')
        }

        const payload: HabitacionForm = {
            numero: numLimpio,
            piso: pisoNum,
            tipo,
            capacidad: capNum,
            precioNoche: precioNum,
            descripcion: descripcion.trim() || null,
        }

        setGuardando(true)
        setErrorForm(null)
        try {
            if (editando) {
                const actualizada = await habitacionService.actualizar(editando.id, payload)
                setHabitaciones(prev => ordenarHabitaciones(
                    prev.map(h => h.id === editando.id ? actualizada : h)
                ))
                onMensaje(`Habitación ${actualizada.numero} actualizada`)
            } else {
                const creada = await habitacionService.crear(payload)
                setHabitaciones(prev => ordenarHabitaciones([...prev, creada]))
                onMensaje(`Habitación ${creada.numero} agregada`)
            }
            setModalAbierto(false)
            onCambio?.()
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            setErrorForm(err instanceof Error ? err.message : 'Error al guardar')
        } finally {
            setGuardando(false)
        }
    }

    const confirmarEliminar = async () => {
        if (!habAEliminar) return
        setEliminandoId(habAEliminar.id)
        try {
            await habitacionService.eliminar(habAEliminar.id)
            setHabitaciones(prev => prev.filter(h => h.id !== habAEliminar.id))
            onMensaje(`Habitación ${habAEliminar.numero} eliminada`)
            setHabAEliminar(null)
            onCambio?.()
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setHabAEliminar(null)
                onMensaje(e instanceof Error ? e.message : 'Error al eliminar')
            }
        } finally {
            setEliminandoId(null)
        }
    }

    const alternarMantenimiento = async (h: Habitacion) => {
        const destino = h.estado === 'MANTENIMIENTO' ? 'LIBRE' : 'MANTENIMIENTO'
        setCambiandoId(h.id)
        try {
            const actualizada = await habitacionService.cambiarEstado(h.id, destino)
            setHabitaciones(prev => prev.map(item => item.id === h.id ? actualizada : item))
            onMensaje(
                destino === 'MANTENIMIENTO'
                    ? `Habitación ${h.numero} puesta en mantenimiento`
                    : `Habitación ${h.numero} habilitada como libre`
            )
            onCambio?.()
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                onMensaje(e instanceof Error ? e.message : 'No se pudo cambiar el estado')
            }
        } finally {
            setCambiandoId(null)
        }
    }

    return (
        <div className="flex flex-col h-full min-h-0 gap-4">

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-shrink-0">
                {[
                    { label: 'Total',         value: stats.total,         color: 'text-ink'         },
                    { label: 'Libres',        value: stats.libres,        color: 'text-emerald-600' },
                    { label: 'Ocupadas',      value: stats.ocupadas,      color: 'text-rose-600'    },
                    { label: 'Mantenimiento', value: stats.mantenimiento, color: 'text-amber-600'   },
                ].map((s, i) => (
                    <div key={i} className="t-card p-3.5">
                        <div className="t-label mb-1">{s.label}</div>
                        <div className={`text-[20px] font-semibold font-mono tracking-tight ${s.color}`}>
                            {s.value}
                        </div>
                    </div>
                ))}
            </div>

            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <div className="t-seg flex-wrap">
                    {(['TODAS', ...TIPOS_HABITACION] as FiltroTipo[]).map(t => (
                        <button
                            key={t}
                            type="button"
                            onClick={() => setFiltroTipo(t)}
                            className={`t-seg-btn ${filtroTipo === t ? 't-seg-btn--active' : ''}`}
                        >
                            {t === 'TODAS' ? 'Todas' : capitalizar(t)}
                        </button>
                    ))}
                </div>

                <input
                    type="text"
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                    placeholder="Buscar por número, piso o descripción..."
                    aria-label="Buscar habitaciones"
                    className="t-input flex-1 min-w-40"
                />

                <ToolbarActions
                    onRefresh={() => cargar(true).then(ok => { if (ok) onMensaje('Habitaciones actualizadas') })}
                    cargando={refrescando}
                    refreshAriaLabel="Actualizar habitaciones"
                    crear={{ onClick: abrirCrear, label: '+ Habitación' }}
                />
            </div>

            {error && (
                <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
            )}

            <div className="flex-1 min-h-0 overflow-auto t-card">
                {!cargadoInicial ? (
                    <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                        <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                        Cargando habitaciones...
                    </div>
                ) : filtradas.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <IconBed className="w-7 h-7 opacity-25" />
                        <div className="text-[13px]">No hay habitaciones</div>
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-fog/80 backdrop-blur-sm border-b border-gray-200/60">
                                {['Hab.', 'Piso', 'Tipo', 'Capacidad', 'Precio / noche', 'Estado', 'Descripción', '']
                                    .map((col, i) => (
                                        <th key={i} className="t-th">{col}</th>
                                    ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                            {filtradas.map(h => {
                                const cfg = ESTADO_HAB_CFG[h.estado] ?? ESTADO_HAB_CFG.LIBRE
                                return (
                                    <tr
                                        key={h.id}
                                        className="bg-white hover:bg-gray-50/80 transition-colors"
                                    >
                                        <td className="t-td font-mono font-semibold text-ink">
                                            {h.numero}
                                        </td>
                                        <td className="t-td font-mono text-gray-500">
                                            {h.piso}
                                        </td>
                                        <td className="t-td text-ink">
                                            {capitalizar(h.tipo)}
                                        </td>
                                        <td className="t-td font-mono text-gray-500">
                                            {h.capacidad} pers.
                                        </td>
                                        <td className="t-td font-mono font-medium text-ink whitespace-nowrap">
                                            {formatSoles(h.precioNoche)}
                                        </td>
                                        <td className="t-td">
                                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${cfg.text}`}>
                                                <span className={`w-1.5 h-1.5 t-dot ${cfg.dot}`} />
                                                {cfg.label}
                                            </span>
                                        </td>
                                        <td className="t-td text-gray-400 max-w-60 truncate">
                                            {h.descripcion ?? '—'}
                                        </td>
                                        <td className="t-td text-right whitespace-nowrap">
                                            {h.estado !== 'OCUPADA' && (
                                                <RowAction
                                                    color={h.estado === 'MANTENIMIENTO' ? 'verde' : 'gris'}
                                                    onClick={() => void alternarMantenimiento(h)}
                                                    disabled={cambiandoId === h.id}
                                                    title={h.estado === 'MANTENIMIENTO' ? 'Habilitar habitación' : 'Pasar a mantenimiento'}
                                                >
                                                    {cambiandoId === h.id
                                                        ? '...'
                                                        : h.estado === 'MANTENIMIENTO' ? 'Habilitar' : 'Mantenimiento'}
                                                </RowAction>
                                            )}
                                            <RowAction
                                                onClick={() => abrirEditar(h)}
                                                title="Editar habitación"
                                            >
                                                Editar
                                            </RowAction>
                                            <RowAction
                                                color="gris"
                                                onClick={() => setHabAEliminar(h)}
                                                disabled={eliminandoId === h.id}
                                                title="Eliminar habitación"
                                            >
                                                {eliminandoId === h.id ? '...' : 'Eliminar'}
                                            </RowAction>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="text-[11px] text-gray-400 text-right flex-shrink-0">
                {filtradas.length} de {habitaciones.length} habitaciones
            </div>

            <Modal
                abierto={modalAbierto}
                titulo={editando ? `Editar habitación ${editando.numero}` : 'Nueva habitación'}
                onCerrar={() => setModalAbierto(false)}
            >
                <form onSubmit={e => void guardar(e)} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="t-label" htmlFor="hab-numero">
                                Número *
                            </label>
                            <input
                                id="hab-numero"
                                maxLength={10}
                                value={numero}
                                onChange={e => setNumero(
                                    e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10)
                                )}
                                autoComplete="off"
                                autoFocus
                                placeholder="601"
                                className="t-input font-mono"
                            />
                        </div>
                        <div>
                            <label className="t-label" htmlFor="hab-piso">
                                Piso *
                            </label>
                            <input
                                id="hab-piso"
                                type="number"
                                min={1}
                                max={99}
                                value={piso}
                                onChange={e => setPiso(e.target.value)}
                                className="t-input font-mono"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="t-label" htmlFor="hab-tipo">
                                Tipo *
                            </label>
                            <select
                                id="hab-tipo"
                                value={tipo}
                                onChange={e => setTipo(e.target.value as TipoHabitacion)}
                                className="t-input"
                            >
                                {TIPOS_HABITACION.map(t => (
                                    <option key={t} value={t}>{capitalizar(t)}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="t-label" htmlFor="hab-capacidad">
                                Capacidad *
                            </label>
                            <input
                                id="hab-capacidad"
                                type="number"
                                min={1}
                                max={10}
                                value={capacidad}
                                onChange={e => setCapacidad(e.target.value)}
                                className="t-input font-mono"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="t-label" htmlFor="hab-precio">
                            Precio por noche (S/) *
                        </label>
                        <input
                            id="hab-precio"
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={precioNoche}
                            onChange={e => setPrecioNoche(e.target.value)}
                            placeholder="120.00"
                            className="t-input font-mono"
                        />
                    </div>

                    <div>
                        <label className="t-label" htmlFor="hab-desc">
                            Descripción
                        </label>
                        <textarea
                            id="hab-desc"
                            maxLength={255}
                            value={descripcion}
                            onChange={e => setDescripcion(e.target.value)}
                            rows={2}
                            className="t-input resize-none"
                        />
                    </div>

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
                abierto={habAEliminar !== null}
                titulo="Eliminar habitación"
                mensaje={habAEliminar
                    ? `¿Eliminar la habitación ${habAEliminar.numero} del inventario? Solo es posible si no tiene reservas registradas.`
                    : ''}
                textoConfirmar="Sí, eliminar"
                peligro
                procesando={eliminandoId !== null}
                onConfirmar={confirmarEliminar}
                onCancelar={() => setHabAEliminar(null)}
            />
        </div>
    )
}
