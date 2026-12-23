import { useState, useEffect, useCallback, useRef } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatFechaHora } from '@/lib/format'
import { descargarCsv, type CsvCell } from '@/lib/exportCsv'
import {
    auditoriaService,
    type AuditoriaRegistro,
    type AuditoriaCategoria,
} from '@/services/auditoriaService'
import { ErrorBanner, RefreshButton } from '@/components/ui'
import { IconShieldCheck, IconDownload } from '@/components/Icons'

const PAGE_SIZE = 20

const ENTIDADES: { value: string; label: string }[] = [
    { value: 'Reserva',        label: 'Reservas'            },
    { value: 'Habitacion',     label: 'Habitaciones'        },
    { value: 'TipoHabitacion', label: 'Tipos de habitación' },
    { value: 'Pago',           label: 'Pagos y caja'        },
    { value: 'Pedido',         label: 'Pedidos'             },
    { value: 'MenuItem',       label: 'Tienda'              },
    { value: 'Usuario',        label: 'Usuarios'            },
    { value: 'SesionUsuario',  label: 'Sesiones y acceso'   },
]

const ENTIDAD_LABEL: Record<string, string> = Object.fromEntries(
    ENTIDADES.map(e => [e.value, e.label])
)

const CATEGORIAS: { id: AuditoriaCategoria; label: string }[] = [
    { id: '',              label: 'Todo'           },
    { id: 'SEGURIDAD',     label: 'Seguridad'      },
    { id: 'CAJA',          label: 'Caja y tarifas' },
    { id: 'CANCELACIONES', label: 'Cancelaciones'  },
]

type Severidad = 'critico' | 'alerta' | 'exito' | 'neutro'

const ACCION_META: Record<string, { label: string; severidad: Severidad }> = {
    LOGIN_EXITOSO:              { label: 'Inicio de sesión',       severidad: 'exito'   },
    LOGIN_FALLIDO:              { label: 'Login fallido',          severidad: 'alerta'  },
    LOGIN_BLOQUEADO:            { label: 'Acceso bloqueado',       severidad: 'critico' },
    REUSO_REFRESH_TOKEN:        { label: 'Token reutilizado',      severidad: 'critico' },
    LOGOUT:                     { label: 'Cierre de sesión',       severidad: 'neutro'  },
    CERRAR_SESIONES:            { label: 'Sesiones cerradas',      severidad: 'alerta'  },
    RESET_PASSWORD:             { label: 'Clave restablecida',     severidad: 'alerta'  },
    CREAR_USUARIO:              { label: 'Usuario creado',         severidad: 'exito'   },
    ACTUALIZAR_USUARIO:         { label: 'Usuario actualizado',    severidad: 'neutro'  },
    REGISTRO_PAGO:              { label: 'Pago registrado',        severidad: 'exito'   },
    CREAR_RESERVA:              { label: 'Reserva creada',         severidad: 'exito'   },
    CHECKIN:                    { label: 'Check-in',               severidad: 'exito'   },
    CHECKOUT:                   { label: 'Check-out',              severidad: 'exito'   },
    EXTENDER_RESERVA:           { label: 'Estancia extendida',     severidad: 'neutro'  },
    CAMBIAR_HABITACION:         { label: 'Cambio de habitación',   severidad: 'neutro'  },
    CANCELAR:                   { label: 'Reserva cancelada',      severidad: 'alerta'  },
    CREAR_HABITACION:           { label: 'Habitación creada',      severidad: 'exito'   },
    CREAR_HABITACIONES_LOTE:    { label: 'Lote de habitaciones',   severidad: 'exito'   },
    ACTUALIZAR_HABITACION:      { label: 'Habitación editada',     severidad: 'neutro'  },
    ELIMINAR_HABITACION:        { label: 'Habitación eliminada',   severidad: 'critico' },
    CAMBIO_ESTADO:              { label: 'Estado de habitación',   severidad: 'neutro'  },
    CREAR_TIPO_HABITACION:      { label: 'Tipo creado',            severidad: 'exito'   },
    ACTUALIZAR_TIPO_HABITACION: { label: 'Tarifa/tipo editado',    severidad: 'neutro'  },
    ELIMINAR_TIPO_HABITACION:   { label: 'Tipo eliminado',         severidad: 'critico' },
    CREAR_PEDIDO:               { label: 'Pedido creado',          severidad: 'exito'   },
    CAMBIO_ESTADO_PEDIDO:       { label: 'Estado de pedido',       severidad: 'neutro'  },
    CREAR_MENU_ITEM:            { label: 'Producto creado',        severidad: 'exito'   },
    ACTUALIZAR_MENU_ITEM:       { label: 'Producto editado',       severidad: 'neutro'  },
    DESACTIVAR_MENU_ITEM:       { label: 'Producto desactivado',   severidad: 'alerta'  },
    ELIMINAR_MENU_ITEM:         { label: 'Producto eliminado',     severidad: 'critico' },
}

const BADGE_SEVERIDAD: Record<Severidad, string> = {
    critico: 'bg-red-50 text-red-700 border-red-200',
    alerta:  'bg-amber-50 text-amber-700 border-amber-200',
    exito:   'bg-emerald-50 text-emerald-700 border-emerald-200',
    neutro:  'bg-gray-100 text-gray-700 border-transparent',
}

function describirAccion(accion: string) {
    return ACCION_META[accion] ?? {
        label: accion.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()),
        severidad: 'neutro' as Severidad,
    }
}

function describirEntidad(entidad: string) {
    return ENTIDAD_LABEL[entidad] ?? entidad
}

interface Props {
    refreshSignal?: number
    activa?: boolean
}

export function AuditoriasPage({ refreshSignal = 0, activa = true }: Props) {
    const [registros,        setRegistros]        = useState<AuditoriaRegistro[]>([])
    const [cargadoInicial,   setCargadoInicial]   = useState(false)
    const [refrescando,      setRefrescando]      = useState(false)
    const [exportando,       setExportando]       = useState(false)
    const [error,            setError]            = useState<string | null>(null)
    const [categoria,        setCategoria]        = useState<AuditoriaCategoria>('')
    const [entidad,          setEntidad]          = useState('')
    const [desde,            setDesde]            = useState('')
    const [hasta,            setHasta]            = useState('')
    const [busqueda,         setBusqueda]         = useState('')
    const [busquedaAplicada, setBusquedaAplicada] = useState('')
    const [page,             setPage]             = useState(0)
    const [totalPages,       setTotalPages]       = useState(0)
    const [totalElements,    setTotalElements]    = useState(0)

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

    const rangoInvalido = Boolean(desde && hasta && desde > hasta)

    const cargar = useCallback(async (manual = false) => {
        if (rangoInvalido) {
            setError('La fecha "Desde" no puede ser posterior a la fecha "Hasta".')
            return
        }
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const data = await auditoriaService.listar({
                page,
                size: PAGE_SIZE,
                categoria,
                entidad,
                desde,
                hasta,
                q: busquedaAplicada,
            })
            if (id !== secuencia.current) return
            setRegistros(data.content)
            setTotalPages(data.totalPages)
            setTotalElements(data.totalElements)
            yaCargoRef.current = true
            setCargadoInicial(true)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            if (id !== secuencia.current) return
            setError(e instanceof Error ? e.message : 'Error de conexión')
            yaCargoRef.current = true
            setCargadoInicial(true)
        } finally {
            if (id === secuencia.current && manual) setRefrescando(false)
        }
    }, [page, categoria, entidad, desde, hasta, busquedaAplicada, rangoInvalido])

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

    const handleExportarCsv = async () => {
        if (rangoInvalido) return
        setExportando(true)
        try {
            const data = await auditoriaService.listar({
                page: 0,
                size: 100,
                categoria,
                entidad,
                desde,
                hasta,
                q: busquedaAplicada,
            })
            const filas: CsvCell[][] = [
                ['Fecha y hora', 'Usuario', 'Acción', 'Código acción', 'Módulo', 'Detalle', 'IP'],
                ...data.content.map(r => [
                    formatFechaHora(r.createdAt),
                    r.actor,
                    describirAccion(r.accion).label,
                    r.accion,
                    describirEntidad(r.entidad),
                    r.detalles ?? '',
                    r.ip ?? '',
                ]),
            ]
            const sufijo = desde || hasta ? `${desde || 'inicio'}_${hasta || 'hoy'}` : 'reciente'
            descargarCsv(`auditoria-hotel-mint-${sufijo}.csv`, filas)
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setError(e instanceof Error ? e.message : 'Error al exportar auditoría')
            }
        } finally {
            setExportando(false)
        }
    }

    const hayFiltrosFecha = Boolean(desde || hasta)

    return (
        <div className="flex flex-col lg:h-full lg:min-h-0 gap-4">
            {/* ── Fila superior: categorías rápidas y acciones ── */}
            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <div className="t-seg">
                    {CATEGORIAS.map(c => (
                        <button
                            key={c.id || 'all'}
                            type="button"
                            onClick={() => { setCategoria(c.id); setPage(0) }}
                            className={`t-seg-btn ${categoria === c.id ? 't-seg-btn--active' : ''}`}
                        >
                            {c.label}
                        </button>
                    ))}
                </div>

                <div className="ml-auto flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void handleExportarCsv()}
                        disabled={exportando || totalElements === 0 || rangoInvalido}
                        className="t-btn-ghost flex items-center gap-1.5 text-[12px] disabled:opacity-40"
                    >
                        <IconDownload className="w-3.5 h-3.5" />
                        <span>{exportando ? 'Exportando...' : 'Exportar CSV'}</span>
                    </button>
                    <RefreshButton
                        onClick={() => cargar(true)}
                        cargando={refrescando}
                        ariaLabel="Actualizar auditoría"
                    />
                </div>
            </div>

            {/* ── Filtros detallados: módulo, fechas, búsqueda ── */}
            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <select
                    aria-label="Filtrar por módulo"
                    value={entidad}
                    onChange={e => { setEntidad(e.target.value); setPage(0) }}
                    className="t-input w-full sm:w-auto sm:min-w-[165px]"
                >
                    <option value="">Todos los módulos</option>
                    {ENTIDADES.map(ent => (
                        <option key={ent.value} value={ent.value}>{ent.label}</option>
                    ))}
                </select>

                <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto">
                    <input
                        type="date"
                        value={desde}
                        onChange={e => { setDesde(e.target.value); setPage(0) }}
                        aria-label="Fecha desde"
                        className="t-input flex-1 min-w-[130px] sm:flex-none sm:w-auto py-1"
                    />
                    <span className="text-[12px] text-gray-400">→</span>
                    <input
                        type="date"
                        value={hasta}
                        onChange={e => { setHasta(e.target.value); setPage(0) }}
                        aria-label="Fecha hasta"
                        className="t-input flex-1 min-w-[130px] sm:flex-none sm:w-auto py-1"
                    />
                    {hayFiltrosFecha && (
                        <button
                            type="button"
                            onClick={() => { setDesde(''); setHasta(''); setPage(0) }}
                            className="t-btn-ghost text-[11px] text-gray-400"
                        >
                            Limpiar
                        </button>
                    )}
                </div>

                <input
                    type="text"
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                    placeholder="Buscar por usuario, detalle o IP..."
                    aria-label="Buscar registros de auditoría"
                    className="t-input flex-1 min-w-44"
                />
            </div>

            {error && (
                <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
            )}

            <div className="overflow-x-auto lg:flex-1 lg:min-h-0 lg:overflow-auto t-card">
                {!cargadoInicial ? (
                    <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                        <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                        Cargando auditoría...
                    </div>
                ) : registros.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <IconShieldCheck className="w-7 h-7 opacity-25" />
                        <div className="text-[13px]">Sin registros de auditoría para estos filtros</div>
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-fog/80 backdrop-blur-sm border-b border-gray-200/60">
                                {['Fecha', 'Usuario', 'Evento', 'Módulo', 'Detalle', 'IP'].map((col, i) => (
                                    <th key={i} className="t-th">{col}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                            {registros.map(r => {
                                const meta = describirAccion(r.accion)
                                return (
                                    <tr key={r.id} className="bg-white hover:bg-gray-50/80 transition-colors">
                                        <td className="t-td font-mono text-gray-400 whitespace-nowrap">
                                            {formatFechaHora(r.createdAt)}
                                        </td>
                                        <td className="t-td font-medium text-ink whitespace-nowrap">
                                            {r.actor}
                                        </td>
                                        <td className="t-td whitespace-nowrap">
                                            <span
                                                title={r.accion}
                                                className={`t-badge ${BADGE_SEVERIDAD[meta.severidad]}`}
                                            >
                                                {meta.label}
                                            </span>
                                        </td>
                                        <td className="t-td text-gray-500 whitespace-nowrap">
                                            {describirEntidad(r.entidad)}
                                        </td>
                                        <td className="t-td text-gray-600 whitespace-normal max-w-md">
                                            {r.detalles ?? '—'}
                                        </td>
                                        <td className="t-td font-mono text-gray-400 whitespace-nowrap">
                                            {r.ip ?? '—'}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap flex-shrink-0 text-[11px] text-gray-400">
                <span>
                    {totalElements} evento{totalElements === 1 ? '' : 's'}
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
        </div>
    )
}
