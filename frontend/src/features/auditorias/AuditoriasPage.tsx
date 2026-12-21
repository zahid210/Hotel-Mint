import { useState, useEffect, useCallback, useRef } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatFechaHora } from '@/lib/format'
import { auditoriaService, type AuditoriaRegistro } from '@/services/auditoriaService'
import { ErrorBanner, RefreshButton } from '@/components/ui'
import { IconShieldCheck } from '@/components/Icons'

const PAGE_SIZE = 20

const ENTIDADES = ['', 'Reserva', 'Habitacion', 'Pago', 'Pedido', 'MenuItem', 'Usuario', 'SesionUsuario']

interface Props {
    activa?: boolean
}

export function AuditoriasPage({ activa = true }: Props) {
    const [registros,        setRegistros]        = useState<AuditoriaRegistro[]>([])
    const [cargadoInicial,   setCargadoInicial]   = useState(false)
    const [refrescando,      setRefrescando]      = useState(false)
    const [error,            setError]            = useState<string | null>(null)
    const [entidad,          setEntidad]          = useState('')
    const [busqueda,         setBusqueda]         = useState('')
    const [busquedaAplicada, setBusquedaAplicada] = useState('')
    const [page,             setPage]             = useState(0)
    const [totalPages,       setTotalPages]       = useState(0)
    const [totalElements,    setTotalElements]    = useState(0)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)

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

    const cargar = useCallback(async (manual = false) => {
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const data = await auditoriaService.listar({
                page,
                size: PAGE_SIZE,
                entidad,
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
    }, [page, entidad, busquedaAplicada])

    useEffect(() => { void cargar(false) }, [cargar])

    useEffect(() => {
        if (activa && !prevActivaRef.current && yaCargoRef.current) {
            void cargar(false)
        }
        prevActivaRef.current = activa
    }, [activa, cargar])

    return (
        <div className="flex flex-col h-full min-h-0 gap-4">
            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <select
                    aria-label="Filtrar por entidad"
                    value={entidad}
                    onChange={e => { setEntidad(e.target.value); setPage(0) }}
                    className="t-input w-auto min-w-[150px]"
                >
                    <option value="">Todas las entidades</option>
                    {ENTIDADES.filter(Boolean).map(ent => (
                        <option key={ent} value={ent}>{ent}</option>
                    ))}
                </select>

                <input
                    type="text"
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                    placeholder="Buscar por actor, acción, detalle o IP..."
                    aria-label="Buscar registros de auditoría"
                    className="t-input flex-1 min-w-40"
                />

                <RefreshButton
                    onClick={() => cargar(true)}
                    cargando={refrescando}
                    ariaLabel="Actualizar auditoría"
                />
            </div>

            {error && (
                <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
            )}

            <div className="flex-1 min-h-0 overflow-auto t-card">
                {!cargadoInicial ? (
                    <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                        <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                        Cargando auditoría...
                    </div>
                ) : registros.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <IconShieldCheck className="w-7 h-7 opacity-25" />
                        <div className="text-[13px]">Sin registros de auditoría</div>
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-fog/80 backdrop-blur-sm border-b border-gray-200/60">
                                {['Fecha', 'Actor', 'Acción', 'Entidad', 'Detalle', 'IP'].map((col, i) => (
                                    <th key={i} className="t-th">{col}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                            {registros.map(r => (
                                <tr key={r.id} className="bg-white hover:bg-gray-50/80 transition-colors">
                                    <td className="t-td font-mono text-gray-400 whitespace-nowrap">
                                        {formatFechaHora(r.createdAt)}
                                    </td>
                                    <td className="t-td font-medium text-ink whitespace-nowrap">
                                        {r.actor}
                                    </td>
                                    <td className="t-td">
                                        <span className="t-badge bg-gray-100 text-gray-700 border-transparent font-mono">
                                            {r.accion}
                                        </span>
                                    </td>
                                    <td className="t-td text-gray-500 whitespace-nowrap">
                                        {r.entidad}
                                    </td>
                                    <td className="t-td text-gray-600 whitespace-normal max-w-md">
                                        {r.detalles ?? '—'}
                                    </td>
                                    <td className="t-td font-mono text-gray-400 whitespace-nowrap">
                                        {r.ip ?? '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="flex items-center justify-between gap-3 flex-shrink-0 text-[11px] text-gray-400">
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
