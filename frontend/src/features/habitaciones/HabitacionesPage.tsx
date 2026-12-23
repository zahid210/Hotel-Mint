import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, normalizarTexto } from '@/lib/format'
import { validarMontoObligatorio, validarMontoOpcional } from '@/lib/validacionMonto'
import { ESTADO_HAB_CFG } from '@/lib/estadoHabitacion'
import {
    habitacionService,
    type Habitacion,
    type HabitacionForm,
    type HabitacionLoteForm,
} from '@/services/habitacionService'
import {
    tipoHabitacionService,
    type TipoHabitacionItem,
    type TipoHabitacionForm,
} from '@/services/tipoHabitacionService'
import { Modal } from '@/components/Modal'
import { FormActions, ConfirmModal, ErrorBanner, ToolbarActions } from '@/components/ui'
import { IconBed, IconPlus } from '@/components/Icons'

type Vista = 'PISOS' | 'TIPOS'
type FiltroEstadoHab = 'TODOS' | 'LIBRE' | 'OCUPADA' | 'LIMPIEZA' | 'MANTENIMIENTO'

interface Props {
    onMensaje: (texto: string) => void
    onCambio?: () => void
    refreshSignal?: number
    activa?: boolean
}

const ordenarHabitaciones = (lista: Habitacion[]) =>
    [...lista].sort((a, b) =>
        a.piso - b.piso || a.numero.localeCompare(b.numero, 'es', { numeric: true })
    )

const ordenarTipos = (lista: TipoHabitacionItem[]) =>
    [...lista].sort((a, b) =>
        a.precioBase - b.precioBase || a.nombre.localeCompare(b.nombre, 'es')
    )

export function HabitacionesPage({ onMensaje, onCambio, refreshSignal = 0, activa = true }: Props) {
    const [vista,          setVista]          = useState<Vista>('PISOS')
    const [habitaciones,   setHabitaciones]   = useState<Habitacion[]>([])
    const [tipos,          setTipos]          = useState<TipoHabitacionItem[]>([])
    const [cargadoInicial, setCargadoInicial] = useState(false)
    const [refrescando,    setRefrescando]    = useState(false)
    const [error,          setError]          = useState<string | null>(null)
    const [filtroTipoId,   setFiltroTipoId]   = useState<number | 'TODOS'>('TODOS')
    const [filtroEstado,   setFiltroEstado]   = useState<FiltroEstadoHab>('TODOS')
    const [busqueda,       setBusqueda]       = useState('')

    // ── Modal habitación individual ───────────────────────────
    const [modalHab,        setModalHab]        = useState(false)
    const [editandoHab,     setEditandoHab]     = useState<Habitacion | null>(null)
    const [numero,          setNumero]          = useState('')
    const [piso,            setPiso]            = useState('1')
    const [tipoIdHab,       setTipoIdHab]       = useState<number>(0)
    const [precioCustomHab, setPrecioCustomHab] = useState('')
    const [descHab,         setDescHab]         = useState('')
    const [guardandoHab,    setGuardandoHab]    = useState(false)
    const [errorHab,        setErrorHab]        = useState<string | null>(null)

    // ── Modal creación en lote ────────────────────────────────
    const [modalLote,        setModalLote]        = useState(false)
    const [pisoLote,         setPisoLote]         = useState('1')
    const [prefijoLote,      setPrefijoLote]      = useState('')
    const [inicioLote,       setInicioLote]       = useState('101')
    const [cantidadLote,     setCantidadLote]     = useState('5')
    const [tipoIdLote,       setTipoIdLote]       = useState<number>(0)
    const [precioCustomLote, setPrecioCustomLote] = useState('')
    const [descLote,         setDescLote]         = useState('')
    const [guardandoLote,    setGuardandoLote]    = useState(false)
    const [errorLote,        setErrorLote]        = useState<string | null>(null)

    // ── Modal tipo de habitación ──────────────────────────────
    const [modalTipo,     setModalTipo]     = useState(false)
    const [editandoTipo,  setEditandoTipo]  = useState<TipoHabitacionItem | null>(null)
    const [nombreTipo,    setNombreTipo]    = useState('')
    const [capacidadTipo, setCapacidadTipo] = useState('2')
    const [precioTipo,    setPrecioTipo]    = useState('')
    const [descTipo,      setDescTipo]      = useState('')
    const [guardandoTipo, setGuardandoTipo] = useState(false)
    const [errorTipo,     setErrorTipo]     = useState<string | null>(null)

    // ── Acciones sobre filas/tarjetas ─────────────────────────
    const [cambiandoId,    setCambiandoId]    = useState<number | null>(null)
    const [eliminandoId,   setEliminandoId]   = useState<number | null>(null)
    const [habAEliminar,   setHabAEliminar]   = useState<Habitacion | null>(null)
    const [tipoAEliminar,  setTipoAEliminar]  = useState<TipoHabitacionItem | null>(null)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)
    const prevSignalRef = useRef(refreshSignal)

    const cargar = useCallback(async (manual = false): Promise<boolean> => {
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const [habsData, tiposData] = await Promise.all([
                habitacionService.listarTodas(),
                tipoHabitacionService.listar(),
            ])
            if (id !== secuencia.current) return false
            setHabitaciones(ordenarHabitaciones(habsData))
            setTipos(ordenarTipos(tiposData))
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
        const pisosUnicos = new Set(habitaciones.map(h => h.piso)).size
        const plazas = habitaciones.reduce((acc, h) => acc + (h.capacidad ?? 0), 0)
        return {
            total:         habitaciones.length,
            pisos:         pisosUnicos,
            plazas,
            tipos:         tipos.length,
            libres:        habitaciones.filter(h => h.estado === 'LIBRE').length,
            mantenimiento: habitaciones.filter(h => h.estado === 'MANTENIMIENTO').length,
        }
    }, [habitaciones, tipos])

    const filtradas = useMemo(() => {
        const q = normalizarTexto(busqueda).trim()
        return habitaciones.filter(h => {
            if (filtroTipoId !== 'TODOS' && h.tipoHabitacionId !== filtroTipoId) return false
            if (filtroEstado !== 'TODOS' && h.estado !== filtroEstado) return false
            if (!q) return true
            return (
                normalizarTexto(h.numero).includes(q) ||
                normalizarTexto(`piso ${h.piso}`).includes(q) ||
                normalizarTexto(h.tipo).includes(q) ||
                normalizarTexto(h.estado).includes(q) ||
                normalizarTexto(h.descripcion).includes(q)
            )
        })
    }, [habitaciones, filtroTipoId, filtroEstado, busqueda])

    const gruposPorPiso = useMemo(() => {
        const mapa = new Map<number, Habitacion[]>()
        for (const h of filtradas) {
            const lista = mapa.get(h.piso)
            if (lista) lista.push(h)
            else mapa.set(h.piso, [h])
        }
        return Array.from(mapa.entries()).sort((a, b) => a[0] - b[0])
    }, [filtradas])

    // Cantidad de habitaciones con tarifa personalizada por tipo (contexto útil en pestaña Tipos)
    const customPorTipo = useMemo(() => {
        const mapa = new Map<number, number>()
        for (const h of habitaciones) {
            if (h.precioPersonalizado != null) {
                mapa.set(h.tipoHabitacionId, (mapa.get(h.tipoHabitacionId) ?? 0) + 1)
            }
        }
        return mapa
    }, [habitaciones])

    const tipoSelHab = useMemo(
        () => tipos.find(t => t.id === tipoIdHab) ?? null,
        [tipos, tipoIdHab]
    )

    const tipoSelLote = useMemo(
        () => tipos.find(t => t.id === tipoIdLote) ?? null,
        [tipos, tipoIdLote]
    )

    const previewLote = useMemo(() => {
        const ini = Number(inicioLote)
        const cant = Number(cantidadLote)
        const p = Number(pisoLote)
        if (!Number.isInteger(ini) || ini < 1 || !Number.isInteger(cant) || cant < 1 || cant > 50) {
            return null
        }
        const pref = prefijoLote.trim().toUpperCase()
        const primero = `${pref}${ini}`
        const ultimo = `${pref}${ini + cant - 1}`
        const precioCheck = validarMontoOpcional(precioCustomLote, 'La tarifa propia')
        const tarifa = precioCheck.valor ?? tipoSelLote?.precioBase ?? 0
        return { piso: p, cantidad: cant, primero, ultimo, tarifa }
    }, [inicioLote, cantidadLote, pisoLote, prefijoLote, precioCustomLote, tipoSelLote])

    // ── Abrir modales ─────────────────────────────────────────
    const abrirCrearHab = (pisoInicial?: number) => {
        const pisoSugerido = pisoInicial ?? (gruposPorPiso[gruposPorPiso.length - 1]?.[0] ?? 1)
        setEditandoHab(null)
        setNumero('')
        setPiso(String(pisoSugerido))
        setTipoIdHab(tipos[0]?.id ?? 0)
        setPrecioCustomHab('')
        setDescHab('')
        setErrorHab(null)
        setModalHab(true)
    }

    const abrirEditarHab = (h: Habitacion) => {
        setEditandoHab(h)
        setNumero(h.numero)
        setPiso(String(h.piso))
        setTipoIdHab(h.tipoHabitacionId)
        setPrecioCustomHab(h.precioPersonalizado != null ? String(h.precioPersonalizado) : '')
        setDescHab(h.descripcion ?? '')
        setErrorHab(null)
        setModalHab(true)
    }

    const abrirCrearLote = (pisoSugerido?: number) => {
        const maxPiso = habitaciones.reduce((acc, h) => Math.max(acc, h.piso), 0)
        const p = pisoSugerido ?? (maxPiso > 0 ? maxPiso + 1 : 1)
        setPisoLote(String(p))
        setPrefijoLote('')
        setInicioLote(String(p * 100 + 1))
        setCantidadLote('5')
        setTipoIdLote(tipos[0]?.id ?? 0)
        setPrecioCustomLote('')
        setDescLote('')
        setErrorLote(null)
        setModalLote(true)
    }

    const abrirCrearTipo = () => {
        setEditandoTipo(null)
        setNombreTipo('')
        setCapacidadTipo('2')
        setPrecioTipo('')
        setDescTipo('')
        setErrorTipo(null)
        setModalTipo(true)
    }

    const abrirEditarTipo = (t: TipoHabitacionItem) => {
        setEditandoTipo(t)
        setNombreTipo(t.nombre)
        setCapacidadTipo(String(t.capacidad))
        setPrecioTipo(String(t.precioBase))
        setDescTipo(t.descripcion ?? '')
        setErrorTipo(null)
        setModalTipo(true)
    }

    // ── Guardar habitación individual ─────────────────────────
    const guardarHab = async (e: React.FormEvent) => {
        e.preventDefault()
        if (guardandoHab) return
        const numLimpio = numero.trim().toUpperCase()
        const pisoNum = Number(piso)

        if (!numLimpio) return setErrorHab('El número de habitación es obligatorio')
        if (!/^[A-Z0-9-]+$/.test(numLimpio)) {
            return setErrorHab('El número solo puede contener letras, números o guion')
        }
        if (!Number.isInteger(pisoNum) || pisoNum < 1 || pisoNum > 99) {
            return setErrorHab('El piso debe estar entre 1 y 99')
        }
        if (!tipoIdHab) return setErrorHab('Selecciona un tipo de habitación')

        const precioRes = validarMontoOpcional(precioCustomHab, 'La tarifa propia')
        if (precioRes.error) return setErrorHab(precioRes.error)

        const payload: HabitacionForm = {
            numero: numLimpio,
            piso: pisoNum,
            tipoHabitacionId: tipoIdHab,
            precioPersonalizado: precioRes.valor,
            descripcion: descHab.trim() || null,
        }

        setGuardandoHab(true)
        setErrorHab(null)
        try {
            if (editandoHab) {
                const actualizada = await habitacionService.actualizar(editandoHab.id, payload)
                setHabitaciones(prev => ordenarHabitaciones(
                    prev.map(h => h.id === editandoHab.id ? actualizada : h)
                ))
                onMensaje(`Habitación ${actualizada.numero} actualizada`)
            } else {
                const creada = await habitacionService.crear(payload)
                setHabitaciones(prev => ordenarHabitaciones([...prev, creada]))
                onMensaje(`Habitación ${creada.numero} agregada al piso ${creada.piso}`)
            }
            setModalHab(false)
            onCambio?.()
            void cargar(false)
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            setErrorHab(err instanceof Error ? err.message : 'Error al guardar')
        } finally {
            setGuardandoHab(false)
        }
    }

    // ── Guardar lote de habitaciones ──────────────────────────
    const guardarLote = async (e: React.FormEvent) => {
        e.preventDefault()
        if (guardandoLote) return
        const pisoNum = Number(pisoLote)
        const iniNum = Number(inicioLote)
        const cantNum = Number(cantidadLote)
        const pref = prefijoLote.trim().toUpperCase()

        if (!Number.isInteger(pisoNum) || pisoNum < 1 || pisoNum > 99) {
            return setErrorLote('El piso debe estar entre 1 y 99')
        }
        if (!/^[A-Z0-9-]*$/.test(pref)) {
            return setErrorLote('El prefijo solo puede contener letras, números o guion')
        }
        if (!Number.isInteger(iniNum) || iniNum < 1) {
            return setErrorLote('El número inicial debe ser al menos 1')
        }
        if (!Number.isInteger(cantNum) || cantNum < 1 || cantNum > 50) {
            return setErrorLote('La cantidad debe estar entre 1 y 50 habitaciones')
        }
        if (!tipoIdLote) return setErrorLote('Selecciona un tipo de habitación')

        const precioRes = validarMontoOpcional(precioCustomLote, 'La tarifa propia')
        if (precioRes.error) return setErrorLote(precioRes.error)

        const payload: HabitacionLoteForm = {
            piso: pisoNum,
            prefijo: pref,
            numeroInicial: iniNum,
            cantidad: cantNum,
            tipoHabitacionId: tipoIdLote,
            precioPersonalizado: precioRes.valor,
            descripcion: descLote.trim() || null,
        }

        setGuardandoLote(true)
        setErrorLote(null)
        try {
            const creadas = await habitacionService.crearEnLote(payload)
            setHabitaciones(prev => ordenarHabitaciones([...prev, ...creadas]))
            setModalLote(false)
            onMensaje(`${creadas.length} habitaciones agregadas al piso ${pisoNum}`)
            onCambio?.()
            void cargar(false)
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            setErrorLote(err instanceof Error ? err.message : 'Error al crear el lote')
        } finally {
            setGuardandoLote(false)
        }
    }

    // ── Guardar tipo de habitación ────────────────────────────
    const guardarTipo = async (e: React.FormEvent) => {
        e.preventDefault()
        if (guardandoTipo) return
        const nombre = nombreTipo.trim().replace(/\s+/g, ' ')
        const capNum = Number(capacidadTipo)

        if (nombre.length < 2 || nombre.length > 50) {
            return setErrorTipo('El nombre del tipo debe tener entre 2 y 50 caracteres')
        }
        if (!Number.isInteger(capNum) || capNum < 1 || capNum > 10) {
            return setErrorTipo('La capacidad debe estar entre 1 y 10 huéspedes')
        }
        const precioRes = validarMontoObligatorio(precioTipo, 'La tarifa base')
        if (precioRes.error || precioRes.valor == null) {
            return setErrorTipo(precioRes.error ?? 'La tarifa base es inválida')
        }

        const payload: TipoHabitacionForm = {
            nombre,
            capacidad: capNum,
            precioBase: precioRes.valor,
            descripcion: descTipo.trim() || null,
        }

        setGuardandoTipo(true)
        setErrorTipo(null)
        try {
            if (editandoTipo) {
                await tipoHabitacionService.actualizar(editandoTipo.id, payload)
                onMensaje(`Tipo '${nombre}' actualizado`)
            } else {
                await tipoHabitacionService.crear(payload)
                onMensaje(`Tipo '${nombre}' creado`)
            }
            setModalTipo(false)
            onCambio?.()
            void cargar(false)
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            setErrorTipo(err instanceof Error ? err.message : 'Error al guardar tipo')
        } finally {
            setGuardandoTipo(false)
        }
    }

    // ── Mantenimiento / Eliminar ──────────────────────────────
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

    const confirmarEliminarHab = async () => {
        if (!habAEliminar) return
        setEliminandoId(habAEliminar.id)
        try {
            await habitacionService.eliminar(habAEliminar.id)
            setHabitaciones(prev => prev.filter(h => h.id !== habAEliminar.id))
            onMensaje(`Habitación ${habAEliminar.numero} eliminada`)
            setHabAEliminar(null)
            onCambio?.()
            void cargar(false)
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setHabAEliminar(null)
                onMensaje(e instanceof Error ? e.message : 'Error al eliminar')
            }
        } finally {
            setEliminandoId(null)
        }
    }

    const confirmarEliminarTipo = async () => {
        if (!tipoAEliminar) return
        setEliminandoId(tipoAEliminar.id)
        try {
            await tipoHabitacionService.eliminar(tipoAEliminar.id)
            setTipos(prev => prev.filter(t => t.id !== tipoAEliminar.id))
            if (filtroTipoId === tipoAEliminar.id) setFiltroTipoId('TODOS')
            onMensaje(`Tipo '${tipoAEliminar.nombre}' eliminado`)
            setTipoAEliminar(null)
            onCambio?.()
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setTipoAEliminar(null)
                onMensaje(e instanceof Error ? e.message : 'Error al eliminar tipo')
            }
        } finally {
            setEliminandoId(null)
        }
    }

    const habsCustomEditandoTipo = editandoTipo
        ? (customPorTipo.get(editandoTipo.id) ?? 0)
        : 0
    const habsHeredadasEditandoTipo = editandoTipo
        ? Math.max(0, editandoTipo.totalHabitaciones - habsCustomEditandoTipo)
        : 0

    return (
        <div className="flex flex-col lg:h-full lg:min-h-0 gap-4">

            {/* ── KPIs ─────────────────────────────────────────── */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 flex-shrink-0">
                {[
                    { label: 'Habitaciones',    value: stats.total,         sub: `${stats.pisos} piso${stats.pisos === 1 ? '' : 's'} · ${stats.plazas} plazas`, color: 'text-ink' },
                    { label: 'Tipos y tarifas', value: stats.tipos,         sub: 'categorías activas', color: 'text-brand' },
                    { label: 'Libres',          value: stats.libres,        sub: 'disponibles ahora',  color: 'text-emerald-600' },
                    { label: 'Mantenimiento',   value: stats.mantenimiento, sub: 'fuera de servicio',  color: 'text-amber-600' },
                ].map(s => (
                    <div key={s.label} className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="text-[11px] font-medium text-gray-400">{s.label}</div>
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1">
                            <span className={`text-[19px] sm:text-[22px] font-semibold font-mono leading-none ${s.color}`}>
                                {s.value}
                            </span>
                            <span className="text-[11px] text-gray-400 truncate">{s.sub}</span>
                        </div>
                    </div>
                ))}
            </div>

            {/* ── Barra superior: vista principal + acciones ───── */}
            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <div className="t-seg" role="group" aria-label="Vista de habitaciones">
                    <button
                        type="button"
                        aria-pressed={vista === 'PISOS'}
                        onClick={() => setVista('PISOS')}
                        className={`t-seg-btn ${vista === 'PISOS' ? 't-seg-btn--active' : ''}`}
                    >
                        Pisos y habitaciones
                    </button>
                    <button
                        type="button"
                        aria-pressed={vista === 'TIPOS'}
                        onClick={() => setVista('TIPOS')}
                        className={`t-seg-btn ${vista === 'TIPOS' ? 't-seg-btn--active' : ''}`}
                    >
                        Tipos y tarifas ({tipos.length})
                    </button>
                </div>

                {vista === 'PISOS' ? (
                    <>
                        <input
                            type="text"
                            value={busqueda}
                            onChange={e => setBusqueda(e.target.value)}
                            placeholder="Buscar por número, piso, tipo o nota..."
                            aria-label="Buscar habitaciones"
                            className="t-input flex-1 min-w-44"
                        />

                        <button
                            type="button"
                            onClick={() => abrirCrearLote()}
                            disabled={tipos.length === 0}
                            className="t-btn-ghost text-[12px] disabled:opacity-40"
                            title="Crear varias habitaciones seguidas en un piso"
                        >
                            + En lote
                        </button>

                        <ToolbarActions
                            onRefresh={() => cargar(true).then(ok => { if (ok) onMensaje('Habitaciones actualizadas') })}
                            cargando={refrescando}
                            refreshAriaLabel="Actualizar habitaciones"
                            crear={tipos.length > 0 ? { onClick: () => abrirCrearHab(), label: '+ Habitación' } : undefined}
                        />
                    </>
                ) : (
                    <div className="ml-auto flex items-center gap-2">
                        <ToolbarActions
                            onRefresh={() => cargar(true).then(ok => { if (ok) onMensaje('Tipos y tarifas actualizados') })}
                            cargando={refrescando}
                            refreshAriaLabel="Actualizar tipos"
                            crear={{ onClick: abrirCrearTipo, label: '+ Nuevo tipo' }}
                        />
                    </div>
                )}
            </div>

            {/* ── Filtro dinámico por tipo y estado (solo en vista Pisos) ── */}
            {vista === 'PISOS' && tipos.length > 0 && (
                <div className="flex items-center justify-between gap-2 flex-wrap flex-shrink-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setFiltroTipoId('TODOS')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                                filtroTipoId === 'TODOS'
                                    ? 'bg-brand-soft text-brand'
                                    : 'text-gray-500 hover:bg-gray-100 hover:text-ink'
                            }`}
                        >
                            Todos ({habitaciones.length})
                        </button>
                        {tipos.map(t => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setFiltroTipoId(t.id)}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                                    filtroTipoId === t.id
                                        ? 'bg-brand-soft text-brand'
                                        : 'text-gray-500 hover:bg-gray-100 hover:text-ink'
                                }`}
                            >
                                {t.nombre} ({t.totalHabitaciones})
                            </button>
                        ))}
                    </div>

                    <select
                        aria-label="Filtrar habitaciones por estado"
                        value={filtroEstado}
                        onChange={e => setFiltroEstado(e.target.value as FiltroEstadoHab)}
                        className="t-input w-full sm:w-auto py-1.5 sm:py-1 text-[12px] sm:min-w-[140px]"
                    >
                        <option value="TODOS">Todos los estados</option>
                        <option value="LIBRE">Solo libres</option>
                        <option value="OCUPADA">Solo ocupadas</option>
                        <option value="LIMPIEZA">En limpieza</option>
                        <option value="MANTENIMIENTO">En mantenimiento</option>
                    </select>
                </div>
            )}

            {error && (
                <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
            )}

            {/* ── Contenido principal ──────────────────────────── */}
            <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-0.5">
                {!cargadoInicial ? (
                    <div className="t-card flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                        <span className="w-4 h-4 border-2 border-gray-200 border-t-brand t-spin animate-spin" />
                        Cargando inventario...
                    </div>
                ) : vista === 'PISOS' ? (
                    gruposPorPiso.length === 0 ? (
                        <div className="t-card flex flex-col items-center justify-center h-64 text-center px-6 text-gray-400 gap-3">
                            <IconBed className="w-7 h-7 opacity-25" />
                            {tipos.length === 0 ? (
                                <>
                                    <div className="text-[13px] font-medium text-ink">
                                        Comienza definiendo tus tipos de habitación
                                    </div>
                                    <div className="text-[12px] text-gray-400 max-w-sm">
                                        Primero crea al menos un tipo con su tarifa base y capacidad (ej. Simple, Doble, Matrimonial o Suite) para luego registrar tus habitaciones.
                                    </div>
                                    <button
                                        type="button"
                                        onClick={abrirCrearTipo}
                                        className="t-btn-primary text-[12px] mt-1"
                                    >
                                        <IconPlus className="w-3.5 h-3.5" />
                                        Crear primer tipo
                                    </button>
                                </>
                            ) : habitaciones.length === 0 ? (
                                <>
                                    <div className="text-[13px] font-medium text-ink">
                                        Aún no hay habitaciones registradas
                                    </div>
                                    <div className="text-[12px] text-gray-400">
                                        Agrega habitaciones individualmente o crea un piso completo en lote.
                                    </div>
                                    <div className="flex items-center gap-2 mt-1">
                                        <button
                                            type="button"
                                            onClick={() => abrirCrearHab(1)}
                                            className="t-btn-primary text-[12px]"
                                        >
                                            <IconPlus className="w-3.5 h-3.5" />
                                            Agregar habitación
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => abrirCrearLote(1)}
                                            className="t-btn-ghost text-[12px]"
                                        >
                                            + Crear en lote
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="text-[13px]">
                                        No hay habitaciones que coincidan con el filtro
                                    </div>
                                    {(busqueda || filtroTipoId !== 'TODOS' || filtroEstado !== 'TODOS') && (
                                        <button
                                            type="button"
                                            onClick={() => { setBusqueda(''); setFiltroTipoId('TODOS'); setFiltroEstado('TODOS') }}
                                            className="text-brand text-[12px] font-medium hover:underline"
                                        >
                                            Limpiar filtros
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    ) : (
                        <div className="space-y-5 pb-2">
                            {gruposPorPiso.map(([numPiso, listaPiso]) => {
                                const resumenTipos = Array.from(
                                    listaPiso.reduce((acc, h) => {
                                        acc.set(h.tipo, (acc.get(h.tipo) ?? 0) + 1)
                                        return acc
                                    }, new Map<string, number>())
                                ).map(([nombre, cnt]) => `${cnt} ${nombre}`).join(' · ')

                                return (
                                    <section key={numPiso} className="space-y-2.5">
                                        <div className="flex items-center justify-between gap-2 px-1">
                                            <div className="flex items-baseline gap-2.5 min-w-0">
                                                <h2 className="text-[13px] font-semibold text-ink tracking-tight">
                                                    Piso {numPiso}
                                                </h2>
                                                <span className="text-[11px] font-mono text-gray-400">
                                                    {listaPiso.length} hab{listaPiso.length === 1 ? '.' : 's.'}
                                                </span>
                                                <span className="hidden sm:inline text-[11px] text-gray-400 truncate">
                                                    · {resumenTipos}
                                                </span>
                                            </div>
                                            {tipos.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => abrirCrearHab(numPiso)}
                                                    className="inline-flex items-center gap-1 text-[11px] font-medium
                                                               text-gray-400 hover:text-brand transition-colors"
                                                >
                                                    <IconPlus className="w-3 h-3" />
                                                    Agregar a piso {numPiso}
                                                </button>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2.5">
                                            {listaPiso.map(h => {
                                                const cfg = ESTADO_HAB_CFG[h.estado] ?? ESTADO_HAB_CFG.LIBRE
                                                const esTarifaPropia = h.precioPersonalizado != null
                                                return (
                                                    <div
                                                        key={h.id}
                                                        className="t-card t-card-hover p-3.5 flex flex-col justify-between gap-2.5"
                                                    >
                                                        <div>
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="font-mono font-semibold text-[15px] text-ink leading-none">
                                                                    {h.numero}
                                                                </span>
                                                                <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${cfg.text}`}>
                                                                    <span className={`w-1.5 h-1.5 t-dot ${cfg.dot}`} />
                                                                    {cfg.label}
                                                                </span>
                                                            </div>

                                                            <div className="text-[12px] text-gray-500 mt-1.5 truncate">
                                                                {h.tipo} · <span className="font-mono">{h.capacidad}</span> pers.
                                                            </div>

                                                            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                                                <span className="font-mono text-[13px] font-semibold text-ink">
                                                                    {formatSoles(h.precioNoche)}
                                                                </span>
                                                                {esTarifaPropia && (
                                                                    <span
                                                                        title={`Tarifa base del tipo: ${formatSoles(h.precioBaseTipo)}`}
                                                                        className="px-1.5 py-0.5 rounded text-[10px] font-medium
                                                                                   bg-brand-soft text-brand"
                                                                    >
                                                                        Tarifa propia
                                                                    </span>
                                                                )}
                                                            </div>

                                                            {h.estado === 'MANTENIMIENTO' && h.notaMantenimiento && (
                                                                <p
                                                                    title={h.notaMantenimiento}
                                                                    className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/70 rounded px-1.5 py-0.5 mt-1.5 line-clamp-2"
                                                                >
                                                                    {h.notaMantenimiento}
                                                                </p>
                                                            )}

                                                            {h.descripcion && (
                                                                <p className="text-[11px] text-gray-400 mt-1.5 line-clamp-1">
                                                                    {h.descripcion}
                                                                </p>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center justify-between gap-1 pt-2 border-t border-gray-100 text-[11px]">
                                                            <button
                                                                type="button"
                                                                onClick={() => abrirEditarHab(h)}
                                                                className="font-medium text-brand hover:underline"
                                                            >
                                                                Editar
                                                            </button>
                                                            <div className="flex items-center gap-2">
                                                                {h.estado !== 'OCUPADA' && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => void alternarMantenimiento(h)}
                                                                        disabled={cambiandoId === h.id}
                                                                        className={`transition-colors disabled:opacity-40 ${
                                                                            h.estado === 'MANTENIMIENTO'
                                                                                ? 'text-emerald-600 hover:underline font-medium'
                                                                                : 'text-gray-400 hover:text-amber-600'
                                                                        }`}
                                                                    >
                                                                        {cambiandoId === h.id
                                                                            ? '...'
                                                                            : h.estado === 'MANTENIMIENTO' ? 'Habilitar' : 'Mant.'}
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setHabAEliminar(h)}
                                                                    disabled={eliminandoId === h.id || h.estado === 'OCUPADA'}
                                                                    className="text-gray-400 hover:text-red-500 transition-colors disabled:opacity-30"
                                                                >
                                                                    Eliminar
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </section>
                                )
                            })}
                        </div>
                    )
                ) : (
                    /* ── Vista 2: Tipos de habitación y tarifas base ── */
                    <div className="space-y-4 pb-2">
                        <p className="text-[12px] text-gray-500 px-0.5">
                            Define las tarifas base y capacidades de tu hotel. Al actualizar un tipo, todas sus habitaciones heredan automáticamente el nuevo precio sin alterar las reservas ya registradas.
                        </p>

                        {tipos.length === 0 ? (
                            <div className="t-card flex flex-col items-center justify-center h-52 text-gray-400 gap-3">
                                <IconBed className="w-7 h-7 opacity-25" />
                                <div className="text-[13px] font-medium text-ink">
                                    Aún no hay tipos de habitación
                                </div>
                                <button
                                    type="button"
                                    onClick={abrirCrearTipo}
                                    className="t-btn-primary text-[12px]"
                                >
                                    <IconPlus className="w-3.5 h-3.5" />
                                    Crear primer tipo
                                </button>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                {tipos.map(t => {
                                    const tieneHabitaciones = t.totalHabitaciones > 0
                                    return (
                                        <div
                                            key={t.id}
                                            className="t-card t-card-hover p-5 flex flex-col justify-between gap-4"
                                        >
                                            <div>
                                                <div className="flex items-start justify-between gap-2">
                                                    <h3 className="text-[15px] font-semibold text-ink">
                                                        {t.nombre}
                                                    </h3>
                                                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono
                                                                     bg-gray-100 text-gray-600 flex-shrink-0">
                                                        {t.totalHabitaciones} hab{t.totalHabitaciones === 1 ? '.' : 's.'}
                                                    </span>
                                                </div>

                                                <div className="mt-3 flex items-baseline gap-1.5">
                                                    <span className="text-[22px] font-semibold font-mono text-ink leading-none">
                                                        {formatSoles(t.precioBase)}
                                                    </span>
                                                    <span className="text-[11px] text-gray-400">/ noche</span>
                                                </div>

                                                <div className="mt-2 text-[12px] text-gray-500">
                                                    Capacidad: <strong className="font-mono text-ink">{t.capacidad}</strong> huésp.
                                                </div>

                                                {t.descripcion && (
                                                    <p className="mt-2.5 text-[12px] text-gray-400 leading-relaxed">
                                                        {t.descripcion}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100 text-[12px]">
                                                <button
                                                    type="button"
                                                    onClick={() => abrirEditarTipo(t)}
                                                    className="font-medium text-brand hover:underline"
                                                >
                                                    Editar tarifa y capacidad
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setTipoAEliminar(t)}
                                                    disabled={tieneHabitaciones || eliminandoId === t.id}
                                                    title={tieneHabitaciones
                                                        ? 'Reasigna o elimina sus habitaciones antes de borrar este tipo'
                                                        : 'Eliminar tipo de habitación'}
                                                    className="text-gray-400 hover:text-red-500 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                                                >
                                                    Eliminar
                                                </button>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* ── Modal: Habitación individual ─────────────────── */}
            <Modal
                abierto={modalHab}
                titulo={editandoHab ? `Editar habitación ${editandoHab.numero}` : 'Nueva habitación'}
                onCerrar={() => { if (!guardandoHab) setModalHab(false) }}
            >
                <form noValidate onSubmit={e => void guardarHab(e)} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="t-label" htmlFor="hab-numero">Número *</label>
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
                            <label className="t-label" htmlFor="hab-piso">Piso *</label>
                            <input
                                id="hab-piso"
                                type="number"
                                min={1}
                                max={99}
                                disabled={editandoHab?.estado === 'OCUPADA'}
                                value={piso}
                                onChange={e => setPiso(e.target.value)}
                                className="t-input font-mono disabled:opacity-50"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="t-label" htmlFor="hab-tipo">Tipo de habitación *</label>
                        <select
                            id="hab-tipo"
                            value={tipoIdHab}
                            onChange={e => setTipoIdHab(Number(e.target.value))}
                            className="t-input"
                        >
                            {tipos.map(t => (
                                <option key={t.id} value={t.id}>
                                    {t.nombre} · {formatSoles(t.precioBase)}/noche · {t.capacidad} pers.
                                </option>
                            ))}
                        </select>
                        {editandoHab?.estado === 'OCUPADA' && (
                            <p className="text-[11px] text-amber-600 mt-1">
                                Habitación ocupada: no se puede cambiar de piso ni reducir capacidad por debajo de la estancia actual.
                            </p>
                        )}
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="t-label mb-0" htmlFor="hab-precio-custom">
                                Tarifa propia S/ (opcional)
                            </label>
                            {precioCustomHab.trim() !== '' && (
                                <button
                                    type="button"
                                    onClick={() => setPrecioCustomHab('')}
                                    className="text-[11px] text-brand hover:underline"
                                >
                                    Usar tarifa del tipo
                                </button>
                            )}
                        </div>
                        <input
                            id="hab-precio-custom"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={precioCustomHab}
                            onChange={e => setPrecioCustomHab(e.target.value)}
                            placeholder={tipoSelHab
                                ? `Hereda ${formatSoles(tipoSelHab.precioBase)} del tipo`
                                : 'Hereda tarifa del tipo'}
                            className="t-input font-mono"
                        />
                    </div>

                    <div>
                        <label className="t-label" htmlFor="hab-desc">Nota física</label>
                        <input
                            id="hab-desc"
                            maxLength={255}
                            value={descHab}
                            onChange={e => setDescHab(e.target.value)}
                            placeholder="Ej. Vista a la calle, balcón, cerca al ascensor"
                            className="t-input"
                        />
                    </div>

                    {errorHab && <ErrorBanner variante="sm">{errorHab}</ErrorBanner>}

                    <FormActions
                        onCancelar={() => setModalHab(false)}
                        guardando={guardandoHab}
                        texto={editandoHab ? 'Guardar cambios' : 'Agregar'}
                        textoGuardando="Guardando..."
                        submit
                    />
                </form>
            </Modal>

            {/* ── Modal: Crear habitaciones en lote ────────────── */}
            <Modal
                abierto={modalLote}
                titulo="Crear habitaciones en lote"
                onCerrar={() => { if (!guardandoLote) setModalLote(false) }}
            >
                <form noValidate onSubmit={e => void guardarLote(e)} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="t-label" htmlFor="lote-piso">Piso *</label>
                            <input
                                id="lote-piso"
                                type="number"
                                min={1}
                                max={99}
                                value={pisoLote}
                                onChange={e => {
                                    const val = e.target.value
                                    setPisoLote(val)
                                    const n = Number(val)
                                    if (Number.isInteger(n) && n >= 1 && n <= 99) {
                                        setInicioLote(String(n * 100 + 1))
                                    }
                                }}
                                autoFocus
                                className="t-input font-mono"
                            />
                        </div>
                        <div>
                            <label className="t-label" htmlFor="lote-prefijo">Prefijo (opcional)</label>
                            <input
                                id="lote-prefijo"
                                maxLength={4}
                                value={prefijoLote}
                                onChange={e => setPrefijoLote(
                                    e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 4)
                                )}
                                placeholder="Ej. B-"
                                className="t-input font-mono"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="t-label" htmlFor="lote-inicio">Número inicial *</label>
                            <input
                                id="lote-inicio"
                                type="number"
                                min={1}
                                max={99999}
                                value={inicioLote}
                                onChange={e => setInicioLote(e.target.value)}
                                className="t-input font-mono"
                            />
                        </div>
                        <div>
                            <label className="t-label" htmlFor="lote-cant">Cantidad *</label>
                            <input
                                id="lote-cant"
                                type="number"
                                min={1}
                                max={50}
                                value={cantidadLote}
                                onChange={e => setCantidadLote(e.target.value)}
                                className="t-input font-mono"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="t-label" htmlFor="lote-tipo">Tipo de habitación *</label>
                        <select
                            id="lote-tipo"
                            value={tipoIdLote}
                            onChange={e => setTipoIdLote(Number(e.target.value))}
                            className="t-input"
                        >
                            {tipos.map(t => (
                                <option key={t.id} value={t.id}>
                                    {t.nombre} · {formatSoles(t.precioBase)}/noche · {t.capacidad} pers.
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="t-label" htmlFor="lote-precio">Tarifa propia S/ (opcional)</label>
                        <input
                            id="lote-precio"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={precioCustomLote}
                            onChange={e => setPrecioCustomLote(e.target.value)}
                            placeholder={tipoSelLote
                                ? `Hereda ${formatSoles(tipoSelLote.precioBase)} del tipo`
                                : 'Hereda tarifa del tipo'}
                            className="t-input font-mono"
                        />
                    </div>

                    <div>
                        <label className="t-label" htmlFor="lote-desc">Nota compartida</label>
                        <input
                            id="lote-desc"
                            maxLength={255}
                            value={descLote}
                            onChange={e => setDescLote(e.target.value)}
                            placeholder="Ej. Piso remodelado, vista panorámica"
                            className="t-input"
                        />
                    </div>

                    {previewLote && tipoSelLote && (
                        <div className="px-3.5 py-2.5 rounded-lg bg-brand-soft/60 border border-brand/20 text-[12px] text-gray-600">
                            Se crearán <strong className="text-ink font-mono">{previewLote.cantidad}</strong> habitaciones
                            en <strong className="text-ink">Piso {previewLote.piso}</strong>:{' '}
                            <span className="font-mono text-ink">
                                {previewLote.cantidad === 1
                                    ? previewLote.primero
                                    : `${previewLote.primero} – ${previewLote.ultimo}`}
                            </span>{' '}
                            · {tipoSelLote.nombre} ({formatSoles(previewLote.tarifa)}/noche)
                        </div>
                    )}

                    {errorLote && <ErrorBanner variante="sm">{errorLote}</ErrorBanner>}

                    <FormActions
                        onCancelar={() => setModalLote(false)}
                        guardando={guardandoLote}
                        texto="Crear lote"
                        textoGuardando="Creando..."
                        submit
                    />
                </form>
            </Modal>

            {/* ── Modal: Tipo de habitación y tarifa base ──────── */}
            <Modal
                abierto={modalTipo}
                titulo={editandoTipo ? `Editar tipo · ${editandoTipo.nombre}` : 'Nuevo tipo de habitación'}
                onCerrar={() => { if (!guardandoTipo) setModalTipo(false) }}
            >
                <form noValidate onSubmit={e => void guardarTipo(e)} className="space-y-4">
                    <div>
                        <label className="t-label" htmlFor="tipo-nombre">Nombre del tipo *</label>
                        <input
                            id="tipo-nombre"
                            maxLength={50}
                            value={nombreTipo}
                            onChange={e => setNombreTipo(e.target.value)}
                            autoComplete="off"
                            autoFocus
                            placeholder="Ej. Matrimonial, Triple, Ejecutiva"
                            className="t-input"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="t-label" htmlFor="tipo-precio">Tarifa base / noche S/ *</label>
                            <input
                                id="tipo-precio"
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={precioTipo}
                                onChange={e => setPrecioTipo(e.target.value)}
                                placeholder="110.00"
                                className="t-input font-mono"
                            />
                        </div>
                        <div>
                            <label className="t-label" htmlFor="tipo-cap">Capacidad máx. *</label>
                            <input
                                id="tipo-cap"
                                type="number"
                                min={1}
                                max={10}
                                value={capacidadTipo}
                                onChange={e => setCapacidadTipo(e.target.value)}
                                className="t-input font-mono"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="t-label" htmlFor="tipo-desc">Descripción / amenidades</label>
                        <input
                            id="tipo-desc"
                            maxLength={255}
                            value={descTipo}
                            onChange={e => setDescTipo(e.target.value)}
                            placeholder="Ej. Cama 2 plazas, baño privado, TV cable, agua caliente"
                            className="t-input"
                        />
                    </div>

                    {editandoTipo && editandoTipo.totalHabitaciones > 0 && (
                        <div className="px-3.5 py-2.5 rounded-lg bg-brand-soft/60 border border-brand/20 text-[12px] text-gray-600 leading-relaxed">
                            {habsHeredadasEditandoTipo > 0 ? (
                                <>
                                    La tarifa base se aplicará automáticamente a{' '}
                                    <strong className="text-ink font-mono">{habsHeredadasEditandoTipo}</strong>{' '}
                                    habitación{habsHeredadasEditandoTipo === 1 ? '' : 'es'} que heredan de este tipo.
                                    {habsCustomEditandoTipo > 0 && (
                                        <>
                                            {' '}Las <strong className="text-ink font-mono">{habsCustomEditandoTipo}</strong>{' '}
                                            con tarifa propia conservarán su precio actual.
                                        </>
                                    )}
                                    {' '}Las reservas existentes mantienen su tarifa acordada.
                                </>
                            ) : (
                                <>
                                    Las <strong className="text-ink font-mono">{habsCustomEditandoTipo}</strong>{' '}
                                    habitaciones de este tipo tienen tarifa propia y conservarán su precio actual
                                    hasta que se restablezcan.
                                </>
                            )}
                        </div>
                    )}

                    {errorTipo && <ErrorBanner variante="sm">{errorTipo}</ErrorBanner>}

                    <FormActions
                        onCancelar={() => setModalTipo(false)}
                        guardando={guardandoTipo}
                        texto={editandoTipo ? 'Guardar cambios' : 'Crear tipo'}
                        textoGuardando="Guardando..."
                        submit
                    />
                </form>
            </Modal>

            {/* ── Confirmación eliminar habitación ─────────────── */}
            <ConfirmModal
                abierto={habAEliminar !== null}
                titulo="Eliminar habitación"
                mensaje={habAEliminar
                    ? `¿Eliminar la habitación ${habAEliminar.numero} (Piso ${habAEliminar.piso}, ${habAEliminar.tipo})? Solo se permite si no tiene historial de reservas.`
                    : ''}
                textoConfirmar="Eliminar"
                peligro
                procesando={eliminandoId !== null}
                onConfirmar={confirmarEliminarHab}
                onCancelar={() => setHabAEliminar(null)}
            />

            {/* ── Confirmación eliminar tipo ───────────────────── */}
            <ConfirmModal
                abierto={tipoAEliminar !== null}
                titulo="Eliminar tipo de habitación"
                mensaje={tipoAEliminar
                    ? `¿Eliminar el tipo '${tipoAEliminar.nombre}' del catálogo de tarifas?`
                    : ''}
                textoConfirmar="Eliminar"
                peligro
                procesando={eliminandoId !== null}
                onConfirmar={confirmarEliminarTipo}
                onCancelar={() => setTipoAEliminar(null)}
            />
        </div>
    )
}
