import { useState, useEffect, useCallback, useMemo, useRef, memo } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatFecha, normalizarTexto } from '@/lib/format'
import { ESTADO_HAB_CFG } from '@/lib/estadoHabitacion'
import { useAuthStore } from '@/store/useAuthStore'
import {
    habitacionService,
    type HabitacionOperacion,
    type EstadoHabitacion,
} from '@/services/habitacionService'
import { ToolbarActions, ErrorBanner, ConfirmModal } from '@/components/ui'
import { IconCheck, IconArrowRight, IconAlertTriangle, IconSparkles } from '@/components/Icons'

type Filtro = 'TODAS' | 'LIMPIEZA' | 'URGENTES' | 'SALIDAS_HOY' | 'MANTENIMIENTO' | 'LIBRE' | 'OCUPADA'

interface Props {
    onMensaje: (msg: string) => void
    refreshSignal?: number
    activa?: boolean
}

export const LimpiezaPage = memo(function LimpiezaPage({
    onMensaje,
    refreshSignal = 0,
    activa = true,
}: Props) {
    const rol = useAuthStore(s => s.rol)
    const esSupervisor = rol === 'ADMIN' || rol === 'RECEPCIONISTA'

    const [habitaciones,   setHabitaciones]   = useState<HabitacionOperacion[]>([])
    const [cargadoInicial, setCargadoInicial] = useState(false)
    const [refrescando,    setRefrescando]    = useState(false)
    const [error,          setError]          = useState<string | null>(null)
    const [procesandoId,   setProcesandoId]   = useState<number | null>(null)
    const [filtro,         setFiltro]         = useState<Filtro>('LIMPIEZA')
    const [busqueda,       setBusqueda]       = useState('')
    const [filtroPiso,     setFiltroPiso]     = useState<number | 'TODOS'>('TODOS')
    const [habAMantener,   setHabAMantener]   = useState<HabitacionOperacion | null>(null)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)
    const prevSignalRef = useRef(refreshSignal)

    const cargar = useCallback(async (manual = false): Promise<boolean> => {
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const data = await habitacionService.listarOperacion()
            if (id !== secuencia.current) return false
            setHabitaciones(data)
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

    // Refresco silencioso cuando el personal vuelve a la pestaña del navegador
    useEffect(() => {
        if (!activa) return
        const onVisibility = () => {
            if (document.visibilityState === 'visible' && yaCargoRef.current) {
                void cargar(false)
            }
        }
        document.addEventListener('visibilitychange', onVisibility)
        return () => document.removeEventListener('visibilitychange', onVisibility)
    }, [activa, cargar])

    const stats = useMemo(() => ({
        limpieza:      habitaciones.filter(h => h.estado === 'LIMPIEZA').length,
        urgentes:      habitaciones.filter(h => h.estado === 'LIMPIEZA' && h.prioridad === 'URGENTE').length,
        salidasHoy:    habitaciones.filter(h => h.estado === 'OCUPADA' && h.salidaHoy).length,
        mantenimiento: habitaciones.filter(h => h.estado === 'MANTENIMIENTO').length,
        libre:         habitaciones.filter(h => h.estado === 'LIBRE').length,
        ocupada:       habitaciones.filter(h => h.estado === 'OCUPADA').length,
    }), [habitaciones])

    const todosLosPisos = useMemo(() =>
        Array.from(new Set(habitaciones.map(h => h.piso))).sort((a, b) => a - b),
    [habitaciones])

    const filtradas = useMemo(() => {
        const ORDEN_PRIORIDAD: Record<HabitacionOperacion['prioridad'], number> = {
            URGENTE: 0,
            ALTA: 1,
            NORMAL: 2,
            NINGUNA: 3,
        }
        const q = normalizarTexto(busqueda).trim()
        const base = (() => {
            switch (filtro) {
                case 'TODAS':         return habitaciones
                case 'LIMPIEZA':      return habitaciones.filter(h => h.estado === 'LIMPIEZA')
                case 'URGENTES':      return habitaciones.filter(h => h.estado === 'LIMPIEZA' && h.prioridad === 'URGENTE')
                case 'SALIDAS_HOY':   return habitaciones.filter(h => h.estado === 'OCUPADA' && h.salidaHoy)
                case 'MANTENIMIENTO': return habitaciones.filter(h => h.estado === 'MANTENIMIENTO')
                case 'LIBRE':         return habitaciones.filter(h => h.estado === 'LIBRE')
                case 'OCUPADA':       return habitaciones.filter(h => h.estado === 'OCUPADA')
            }
        })().filter(h => {
            if (filtroPiso !== 'TODOS' && h.piso !== filtroPiso) return false
            if (!q) return true
            return (
                normalizarTexto(h.numero).includes(q) ||
                normalizarTexto(h.tipo).includes(q) ||
                normalizarTexto(`piso ${h.piso}`).includes(q)
            )
        })
        return [...base].sort((a, b) =>
            ORDEN_PRIORIDAD[a.prioridad] - ORDEN_PRIORIDAD[b.prioridad]
            || a.numero.localeCompare(b.numero, 'es', { numeric: true })
        )
    }, [habitaciones, filtro, busqueda, filtroPiso])

    const pisosConHabitaciones = useMemo(() =>
        Array.from(new Set(filtradas.map(h => h.piso))).sort((a, b) => a - b),
    [filtradas])

    const handleCambiarEstado = useCallback(async (
        hab: HabitacionOperacion,
        nuevoEstado: EstadoHabitacion,
        mensajeExito: string
    ) => {
        setProcesandoId(hab.id)
        try {
            const actualizada = await habitacionService.cambiarEstado(hab.id, nuevoEstado)
            setHabitaciones(prev =>
                prev.map(item =>
                    item.id === hab.id
                        ? {
                            ...item,
                            estado: actualizada.estado,
                            prioridad: actualizada.estado === 'LIMPIEZA' ? item.prioridad : 'NINGUNA',
                        }
                        : item
                )
            )
            onMensaje(mensajeExito)
            void cargar(false)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            onMensaje(e instanceof Error ? e.message : 'Error al actualizar la habitación')
        } finally {
            setProcesandoId(null)
        }
    }, [onMensaje, cargar])

    return (
        <div className="flex gap-5 h-full min-h-0">
            <div className="flex-1 min-w-0 flex flex-col gap-4 min-h-0">

                {/* ── Stats: tarjetas minimalistas ──────────────────── */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 flex-shrink-0">
                    {[
                        { label: 'Limpieza',      value: stats.limpieza,      color: 'text-blue-600',    filtro: 'LIMPIEZA'      },
                        { label: 'Urgentes hoy',  value: stats.urgentes,      color: 'text-violet-600',  filtro: 'URGENTES'      },
                        { label: 'Salidas hoy',   value: stats.salidasHoy,    color: 'text-orange-600',  filtro: 'SALIDAS_HOY'   },
                        { label: 'Mantenimiento', value: stats.mantenimiento, color: 'text-amber-600',   filtro: 'MANTENIMIENTO' },
                        { label: 'Libres',        value: stats.libre,         color: 'text-emerald-600', filtro: 'LIBRE'         },
                        { label: 'Ocupadas',      value: stats.ocupada,       color: 'text-rose-600',    filtro: 'OCUPADA'       },
                    ].map((s, i) => {
                        const activo = filtro === s.filtro
                        return (
                            <div
                                key={i}
                                role="button"
                                aria-pressed={activo}
                                tabIndex={0}
                                onClick={() => setFiltro(
                                    filtro === s.filtro ? 'TODAS' : s.filtro as Filtro
                                )}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault()
                                        setFiltro(filtro === s.filtro ? 'TODAS' : s.filtro as Filtro)
                                    }
                                }}
                                className={[
                                    't-card t-card-hover p-3.5 flex flex-col justify-center',
                                    'cursor-pointer',
                                    'focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none',
                                    activo ? 'ring-2 ring-brand' : '',
                                ].join(' ')}
                            >
                                <div className="t-label mb-1">
                                    {s.label}
                                </div>
                                <div className={`text-[20px] font-semibold leading-none font-mono tracking-tight
                                    ${activo ? 'text-brand' : s.color}`}>
                                    {s.value}
                                </div>
                            </div>
                        )
                    })}
                </div>

                {/* ── Controles ─────────────────────────────────────── */}
                <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                    <div className="t-seg">
                        {([
                            { id: 'TODAS',         label: 'Todas' },
                            { id: 'LIMPIEZA',      label: 'Limpieza' },
                            { id: 'URGENTES',      label: 'Urgentes' },
                            { id: 'SALIDAS_HOY',   label: 'Salidas hoy' },
                            { id: 'MANTENIMIENTO', label: 'Mantenimiento' },
                            { id: 'LIBRE',         label: 'Libres' },
                        ] as { id: Filtro; label: string }[]).map(f => (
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

                    {todosLosPisos.length > 1 && (
                        <select
                            aria-label="Filtrar por piso"
                            value={filtroPiso}
                            onChange={e => setFiltroPiso(e.target.value === 'TODOS' ? 'TODOS' : Number(e.target.value))}
                            className="t-input w-auto py-1 text-[12px]"
                        >
                            <option value="TODOS">Todos los pisos</option>
                            {todosLosPisos.map(p => (
                                <option key={p} value={p}>Piso {p}</option>
                            ))}
                        </select>
                    )}

                    <input
                        type="text"
                        value={busqueda}
                        onChange={e => setBusqueda(e.target.value)}
                        placeholder="Buscar habitación o tipo..."
                        aria-label="Buscar habitaciones en limpieza"
                        className="t-input flex-1 min-w-40"
                    />

                    <div className="ml-auto flex gap-2">
                        <ToolbarActions
                            onRefresh={() => cargar(true).then(() => undefined)}
                            cargando={refrescando}
                            refreshAriaLabel="Actualizar todo"
                            refreshTitulo="Actualizar todo"
                        />
                    </div>
                </div>

                {error && (
                    <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
                )}

                {/* ── Grid por pisos ────────────────────────────────── */}
                <div className="flex-1 min-h-0 overflow-y-auto space-y-6 px-1">
                    {!cargadoInicial ? (
                        <div className="flex items-center justify-center h-48
                            text-gray-400 text-[13px] gap-2">
                            <span className="w-4 h-4 border-2 border-gray-200
                                             border-t-apple t-spin animate-spin" />
                            Cargando habitaciones...
                        </div>
                    ) : pisosConHabitaciones.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48
                            text-gray-400 gap-2">
                            <IconSparkles className="w-7 h-7 opacity-25" />
                            <div className="text-[13px]">No hay habitaciones en este estado</div>
                            <button
                                type="button"
                                onClick={() => { setFiltro('TODAS'); setBusqueda(''); setFiltroPiso('TODOS') }}
                                className="text-apple text-[12px] font-medium hover:underline mt-1"
                            >
                                Ver todas
                            </button>
                        </div>
                    ) : (
                        pisosConHabitaciones.map(piso => {
                            const delPiso = filtradas.filter(h => h.piso === piso)
                            return (
                                <div key={piso}>
                                    <div className="flex items-center gap-2 mb-3">
                                        <span className="text-[11px] font-semibold text-gray-400
                                                         uppercase tracking-wider">
                                            Piso {piso}
                                        </span>
                                        <span className="text-[11px] text-gray-300">
                                            ({delPiso.length})
                                        </span>
                                        <div className="flex-1 h-px bg-gray-200/60" />
                                    </div>

                                    <div
                                        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}
                                        className="grid gap-2.5"
                                    >
                                        {delPiso.map(hab => (
                                            <LimpiezaRoomCard
                                                key={hab.id}
                                                habitacion={hab}
                                                esSupervisor={esSupervisor}
                                                procesando={procesandoId === hab.id}
                                                onCambiarEstado={handleCambiarEstado}
                                                onSolicitarMantenimiento={setHabAMantener}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )
                        })
                    )}

                    {pisosConHabitaciones.length > 0 && (
                        <p className="text-[11px] text-gray-300 text-center pb-2">
                            Botón &ldquo;Lista&rdquo; = habitación limpiada y disponible
                        </p>
                    )}
                </div>
            </div>

            <ConfirmModal
                abierto={habAMantener !== null}
                titulo={habAMantener ? `Enviar Hab. ${habAMantener.numero} a mantenimiento` : 'Mantenimiento'}
                mensaje={habAMantener
                    ? `La habitación ${habAMantener.numero} quedará fuera de servicio y no podrá recibir reservas hasta volver a habilitarse.`
                    : ''}
                textoConfirmar="Sí, a mantenimiento"
                peligro
                procesando={habAMantener !== null && procesandoId === habAMantener.id}
                onConfirmar={async () => {
                    if (!habAMantener) return
                    const objetivo = habAMantener
                    setHabAMantener(null)
                    await handleCambiarEstado(
                        objetivo,
                        'MANTENIMIENTO',
                        `Hab. ${objetivo.numero} → Mantenimiento`
                    )
                }}
                onCancelar={() => setHabAMantener(null)}
            />
        </div>
    )
})

interface CardProps {
    habitacion:      HabitacionOperacion
    esSupervisor:    boolean
    procesando:      boolean
    onCambiarEstado: (
        hab: HabitacionOperacion,
        estado: EstadoHabitacion,
        mensaje: string
    ) => Promise<void>
    onSolicitarMantenimiento: (hab: HabitacionOperacion) => void
}

const LimpiezaRoomCard = memo(function LimpiezaRoomCard({
    habitacion,
    esSupervisor,
    procesando,
    onCambiarEstado,
    onSolicitarMantenimiento,
}: CardProps) {
    const cfg = ESTADO_HAB_CFG[habitacion.estado] ?? ESTADO_HAB_CFG.LIBRE

    const saleHoy =
        habitacion.estado === 'OCUPADA' &&
        habitacion.salidaHoy &&
        !habitacion.excedida

    const bgFinal    = habitacion.excedida ? 'bg-amber-50/80' : cfg.bg
    const dotFinal   = habitacion.excedida ? 'bg-amber-500'    : cfg.dot
    const textFinal  = habitacion.excedida ? 'text-amber-700'  : cfg.text
    const labelFinal = habitacion.excedida ? 'Excedida'        : cfg.label

    const bordeEstado = habitacion.excedida
        ? 'border-amber-300/60'
        : habitacion.entradaHoy
            ? 'border-violet-300/60'
            : saleHoy
                ? 'border-orange-300/60'
                : cfg.border

    const estilos = [
        'relative border p-3.5 rounded-xl select-none text-left overflow-hidden',
        'transition-[border-color,box-shadow] duration-200 ease-out',
        bgFinal,
        'shadow-card',
        bordeEstado,
        'cursor-default',
    ].join(' ')

    const horaEntrada = habitacion.horaProximaEntrada
        ? habitacion.horaProximaEntrada.slice(0, 5)
        : null
    const horaSalida = habitacion.horaSalidaPrevista
        ? habitacion.horaSalidaPrevista.slice(0, 5)
        : null

    return (
        <div className={estilos}>
            {/* Franja superior según estado */}
            {habitacion.excedida && (
                <div className="absolute top-0 inset-x-0 h-[3px] bg-amber-400" />
            )}
            {!habitacion.excedida && habitacion.entradaHoy && (
                <div className="absolute top-0 inset-x-0 h-[3px] bg-violet-400" />
            )}
            {!habitacion.excedida && !habitacion.entradaHoy && saleHoy && (
                <div className="absolute top-0 inset-x-0 h-[3px] bg-orange-400" />
            )}

            <div className="font-semibold text-[15px] leading-none text-ink tracking-tight">
                {habitacion.numero}
            </div>

            <div className="text-[11px] text-gray-400 mt-1 leading-none truncate">
                {habitacion.tipo} · {habitacion.capacidad} pers.
            </div>

            <div className={`inline-flex items-start gap-1.5 mt-2
                        text-[11px] font-medium leading-tight ${textFinal}`}>
                <span className={`w-1.5 h-1.5 t-dot flex-shrink-0
                          mt-0.5 ${dotFinal}`} />
                <span className="break-words">
                    {labelFinal}
                </span>
            </div>

            {habitacion.estado !== 'OCUPADA' && habitacion.entradaHoy && (
                <div className="mt-1 text-[11px] font-semibold text-violet-600">
                    Entrada hoy{horaEntrada ? ` · ${horaEntrada}` : ''}
                </div>
            )}

            {habitacion.estado !== 'OCUPADA' && !habitacion.entradaHoy && habitacion.prioridad === 'ALTA' && (
                <div className="mt-1 text-[11px] font-semibold text-blue-600">
                    Prioridad alta · Entra mañana
                </div>
            )}

            {habitacion.estado !== 'OCUPADA' && !habitacion.entradaHoy && habitacion.prioridad !== 'ALTA' && habitacion.proximaEntrada && (
                <div className="mt-1 text-[11px] text-gray-500 truncate leading-tight">
                    Próx. {formatFecha(habitacion.proximaEntrada)}
                </div>
            )}

            {habitacion.excedida && (
                <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600">
                    <IconAlertTriangle className="w-3 h-3 flex-shrink-0" />
                    Superó fecha de salida
                </div>
            )}

            {!habitacion.excedida && saleHoy && (
                <div className="mt-1 text-[11px] font-semibold text-orange-500">
                    Sale hoy{horaSalida ? ` · ${horaSalida}` : ''}
                </div>
            )}

            {habitacion.estado === 'LIMPIEZA' && (
                <div className="mt-2.5 flex flex-col gap-1">
                    <button
                        type="button"
                        disabled={procesando}
                        onClick={() => void onCambiarEstado(
                            habitacion,
                            'LIBRE',
                            `Hab. ${habitacion.numero} lista y disponible`
                        )}
                        className="w-full py-1.5 inline-flex items-center justify-center gap-1
                         text-[11px] font-medium text-brand
                         border border-brand/25 rounded-md bg-white
                         hover:bg-brand-soft active:scale-[0.98] transition-[background-color,transform] duration-200 ease-out
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30
                         disabled:opacity-40"
                    >
                        <IconCheck className="w-3 h-3" />
                        Lista
                    </button>
                    <button
                        type="button"
                        disabled={procesando}
                        onClick={() => onSolicitarMantenimiento(habitacion)}
                        className="w-full py-0.5 text-[10px] text-gray-400
                         hover:text-amber-600 transition-colors disabled:opacity-40"
                    >
                        Mantenimiento
                    </button>
                </div>
            )}

            {habitacion.estado === 'MANTENIMIENTO' && esSupervisor && (
                <div className="mt-2.5 flex flex-col gap-1">
                    <button
                        type="button"
                        disabled={procesando}
                        onClick={() => void onCambiarEstado(
                            habitacion,
                            'LIMPIEZA',
                            `Hab. ${habitacion.numero} → Limpieza`
                        )}
                        className="w-full py-1.5 inline-flex items-center justify-center gap-1
                         text-[11px] font-medium text-brand
                         border border-brand/25 rounded-md bg-white
                         hover:bg-brand-soft active:scale-[0.98] transition-[background-color,transform] duration-200 ease-out
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30
                         disabled:opacity-40"
                    >
                        <IconArrowRight className="w-3 h-3" />
                        Limpieza
                    </button>
                    <button
                        type="button"
                        disabled={procesando}
                        onClick={() => void onCambiarEstado(
                            habitacion,
                            'LIBRE',
                            `Hab. ${habitacion.numero} lista y disponible`
                        )}
                        className="w-full py-0.5 inline-flex items-center justify-center gap-1
                         text-[10px] text-gray-400
                         hover:text-green-600 transition-colors disabled:opacity-40"
                    >
                        <IconCheck className="w-2.5 h-2.5" />
                        Libre
                    </button>
                </div>
            )}

            {habitacion.estado === 'LIBRE' && esSupervisor && (
                <div className="mt-2.5 flex flex-col gap-1">
                    <button
                        type="button"
                        disabled={procesando}
                        onClick={() => void onCambiarEstado(
                            habitacion,
                            'LIMPIEZA',
                            `Hab. ${habitacion.numero} → Limpieza`
                        )}
                        className="w-full py-1 inline-flex items-center justify-center gap-1
                         text-[10px] font-medium text-gray-500
                         border border-gray-200/80 rounded-md bg-white/80
                         hover:text-brand hover:border-brand/25 active:scale-[0.98] transition-[color,border-color,transform] duration-200 ease-out
                         disabled:opacity-40"
                    >
                        <IconArrowRight className="w-3 h-3" />
                        Limpieza
                    </button>
                    <button
                        type="button"
                        disabled={procesando}
                        onClick={() => onSolicitarMantenimiento(habitacion)}
                        className="w-full py-0.5 text-[10px] text-gray-400
                         hover:text-amber-600 transition-colors disabled:opacity-40"
                    >
                        Mantenimiento
                    </button>
                </div>
            )}
        </div>
    )
})
