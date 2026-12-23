import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatFecha, formatSoles } from '@/lib/format'
import { ESTADO_CFG } from '@/lib/estadoReserva'
import type {
    Reserva,
    ExtenderReservaPayload,
    CambiarHabitacionPayload,
} from '@/services/reservaService'
import { habitacionService, type Habitacion } from '@/services/habitacionService'
import { pagoService, type CuentaReserva } from '@/services/pagoService'
import { Modal } from '@/components/Modal'
import { ConfirmModal, ErrorBanner, FormActions } from '@/components/ui'
import { IconX, IconCheck, IconArrowRight, IconAlertTriangle, IconPlus } from '@/components/Icons'
import { PanelPagosReserva } from './PanelPagosReserva'

const formatHora = (isoDateTime: string | null | undefined): string => {
    if (!isoDateTime) return '—'
    try {
        const d = new Date(isoDateTime)
        return d.toLocaleTimeString('es-PE', {
            hour: '2-digit', minute: '2-digit'
        })
    } catch {
        return '—'
    }
}

const formatLocalTime = (t: string | null | undefined): string => {
    if (!t) return '—'
    const partes = t.split(':')
    if (partes.length < 2) return '—'
    return `${partes[0]}:${partes[1]}`
}

function sumarDiasIso(iso: string, dias: number): string {
    const partes = iso.split('-').map(Number)
    if (partes.length !== 3 || partes.some(Number.isNaN)) return iso
    const fecha = new Date(Date.UTC(partes[0], partes[1] - 1, partes[2] + dias))
    return fecha.toISOString().split('T')[0]
}

function diferenciaDias(desdeIso: string, hastaIso: string): number {
    const a = Date.parse(`${desdeIso}T00:00:00Z`)
    const b = Date.parse(`${hastaIso}T00:00:00Z`)
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
    return Math.round((b - a) / 86400000)
}

const Campo = ({
    label, valor, mono = false, destacado = false
}: {
    label: string
    valor: string | number
    mono?: boolean
    destacado?: boolean
}) => (
    <div className="flex justify-between items-baseline py-1.5
                  border-b border-gray-100 last:border-0">
        <span className="text-xs text-gray-400 flex-shrink-0 mr-2">{label}</span>
        <span className={[
            'text-xs text-right',
            mono ? 'font-mono' : 'font-medium',
            destacado ? 'text-gray-900 font-semibold' : 'text-gray-700',
        ].join(' ')}>
            {valor}
        </span>
    </div>
)

interface Props {
    reserva: Reserva
    procesando: string | null
    onClose: () => void
    hoy: string
    onCheckIn: (id: string) => Promise<Reserva>
    onCheckOut: (id: string) => Promise<Reserva>
    onCancelar: (id: string) => Promise<Reserva>
    onExtender?: (id: string, payload: ExtenderReservaPayload) => Promise<Reserva>
    onCambiarHabitacion?: (id: string, payload: CambiarHabitacionPayload) => Promise<Reserva>
    onNuevoPedido?: (reserva: Reserva) => void
    onMensaje: (msg: string) => void
    refreshSignal?: number
}

export function ReservaDetailPanel({
    reserva, procesando, hoy, onClose, onCheckIn, onCheckOut, onCancelar,
    onExtender, onCambiarHabitacion, onNuevoPedido, onMensaje, refreshSignal = 0,
}: Props) {
    const [confirmandoCancelacion, setConfirmandoCancelacion] = useState(false)
    const [confirmandoCheckoutDeuda, setConfirmandoCheckoutDeuda] = useState(false)
    const [errorAccion, setErrorAccion] = useState<string | null>(null)

    // ── Modal extender estancia ───────────────────────────────
    const [modalExtender, setModalExtender] = useState(false)
    const [nuevaFechaSalida, setNuevaFechaSalida] = useState('')
    const [guardandoExt, setGuardandoExt] = useState(false)
    const [errorExt, setErrorExt] = useState<string | null>(null)

    // ── Modal cambiar habitación ──────────────────────────────
    const [modalCambiar, setModalCambiar] = useState(false)
    const [habsDisponibles, setHabsDisponibles] = useState<Habitacion[]>([])
    const [cargandoHabs, setCargandoHabs] = useState(false)
    const [nuevaHabId, setNuevaHabId] = useState<string>('')
    const [actualizarTarifa, setActualizarTarifa] = useState(true)
    const [guardandoCambio, setGuardandoCambio] = useState(false)
    const [errorCambio, setErrorCambio] = useState<string | null>(null)

    const [cuenta, setCuenta] = useState<CuentaReserva | null>(null)
    const [cargandoCuenta, setCargandoCuenta] = useState(true)
    const [errorCuenta, setErrorCuenta] = useState<string | null>(null)
    const secuenciaCuenta = useRef(0)
    const ultimaReservaIdRef = useRef<string | null>(null)
    const prevSignalRef = useRef(refreshSignal)

    const cargarCuenta = useCallback(async (silencioso = false) => {
        const seq = ++secuenciaCuenta.current
        if (!silencioso) setCargandoCuenta(true)
        setErrorCuenta(null)
        try {
            const data = await pagoService.obtenerCuenta(reserva.id)
            if (seq !== secuenciaCuenta.current) return
            setCuenta(data)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            if (seq !== secuenciaCuenta.current) return
            setErrorCuenta(e instanceof Error ? e.message : 'No se pudo cargar el estado de cuenta')
        } finally {
            if (seq === secuenciaCuenta.current) setCargandoCuenta(false)
        }
    }, [reserva.id])

    useEffect(() => {
        const cambioReserva = ultimaReservaIdRef.current !== reserva.id
        ultimaReservaIdRef.current = reserva.id
        if (cambioReserva) {
            setCuenta(null)
            setConfirmandoCancelacion(false)
            setConfirmandoCheckoutDeuda(false)
            setErrorAccion(null)
            setModalExtender(false)
            setModalCambiar(false)
        }
        void cargarCuenta(!cambioReserva)
    }, [reserva.id, reserva.totalEstancia, reserva.totalConsumo, reserva.fechaSalida, reserva.habitacionId, cargarCuenta])

    useEffect(() => {
        if (refreshSignal === prevSignalRef.current) return
        prevSignalRef.current = refreshSignal
        void cargarCuenta(true)
    }, [refreshSignal, cargarCuenta])

    useEffect(() => () => {
        secuenciaCuenta.current += 1
    }, [])

    const excedida =
        reserva.estado === 'CHECKIN' &&
        !!reserva.fechaSalida &&
        reserva.fechaSalida < hoy

    const cfg = ESTADO_CFG[reserva.estado] ?? ESTADO_CFG.CONFIRMADA
    const isBusy = procesando === reserva.id
    const puedeGestionarEstancia = reserva.estado === 'CONFIRMADA' || reserva.estado === 'CHECKIN'

    const cargoExtra = Number(reserva.cargoHorasExtra ?? 0)
    const totalFinal = Number(
        cuenta?.totalEstancia
        ?? reserva.totalEstancia
        ?? (Number(reserva.noches ?? 1) * Number(reserva.precioNoche ?? 0))
    )
    const horasExtra = reserva.horasExtra ?? 0

    const minNuevaSalida = sumarDiasIso(reserva.fechaSalida, 1)
    const nochesExtraExt = nuevaFechaSalida > reserva.fechaSalida
        ? diferenciaDias(reserva.fechaSalida, nuevaFechaSalida)
        : 0

    const habDestinoSel = useMemo(
        () => habsDisponibles.find(h => String(h.id) === nuevaHabId) ?? null,
        [habsDisponibles, nuevaHabId]
    )

    const abrirExtender = () => {
        setNuevaFechaSalida(minNuevaSalida)
        setErrorExt(null)
        setModalExtender(true)
    }

    const abrirCambiarHab = async () => {
        setNuevaHabId('')
        setActualizarTarifa(true)
        setErrorCambio(null)
        setModalCambiar(true)
        setCargandoHabs(true)
        try {
            const todas = await habitacionService.listarTodas()
            const candidatas = todas
                .filter(h =>
                    h.id !== reserva.habitacionId &&
                    h.estado !== 'MANTENIMIENTO' &&
                    h.capacidad >= reserva.numHuespedes &&
                    (reserva.estado === 'CHECKIN' ? h.estado === 'LIBRE' : true)
                )
                .sort((a, b) => a.piso - b.piso || a.numero.localeCompare(b.numero, 'es', { numeric: true }))
            setHabsDisponibles(candidatas)
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setErrorCambio(e instanceof Error ? e.message : 'No se pudieron cargar las habitaciones')
            }
        } finally {
            setCargandoHabs(false)
        }
    }

    const handleGuardarExtender = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!onExtender || guardandoExt) return
        if (!nuevaFechaSalida || nuevaFechaSalida <= reserva.fechaSalida) {
            return setErrorExt(`La nueva salida debe ser posterior al ${formatFecha(reserva.fechaSalida)}.`)
        }
        setGuardandoExt(true)
        setErrorExt(null)
        try {
            await onExtender(reserva.id, { nuevaFechaSalida })
            setModalExtender(false)
        } catch (err: unknown) {
            if (!esSesionExpirada(err)) {
                setErrorExt(err instanceof Error ? err.message : 'No se pudo extender la estancia')
            }
        } finally {
            setGuardandoExt(false)
        }
    }

    const handleGuardarCambioHab = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!onCambiarHabitacion || guardandoCambio) return
        if (!nuevaHabId) {
            return setErrorCambio('Selecciona la nueva habitación.')
        }
        setGuardandoCambio(true)
        setErrorCambio(null)
        try {
            await onCambiarHabitacion(reserva.id, {
                nuevaHabitacionId: Number(nuevaHabId),
                actualizarTarifa,
            })
            setModalCambiar(false)
        } catch (err: unknown) {
            if (!esSesionExpirada(err)) {
                setErrorCambio(err instanceof Error ? err.message : 'No se pudo cambiar de habitación')
            }
        } finally {
            setGuardandoCambio(false)
        }
    }

    const handleCheckIn = async () => {
        setErrorAccion(null)
        try {
            await onCheckIn(reserva.id)
            setConfirmandoCancelacion(false)
            onMensaje(`Entrada registrada en habitación ${reserva.habitacionNumero}`)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setErrorAccion(e instanceof Error ? e.message : 'Error')
        }
    }

    const ejecutarCheckOut = async () => {
        setErrorAccion(null)
        try {
            await onCheckOut(reserva.id)
            setConfirmandoCheckoutDeuda(false)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setConfirmandoCheckoutDeuda(false)
            setErrorAccion(e instanceof Error ? e.message : 'Error')
        }
    }

    const handleCheckOutClick = () => {
        if (cargandoCuenta && !cuenta) {
            setErrorAccion('Espera un momento mientras se verifica el estado de cuenta.')
            return
        }
        if (errorCuenta || !cuenta) {
            setErrorAccion('No se pudo verificar el saldo pendiente. Reintenta cargar la cuenta antes de registrar la salida.')
            return
        }
        if (cuenta.saldoPendiente > 0 || excedida) {
            setConfirmandoCheckoutDeuda(true)
            return
        }
        void ejecutarCheckOut()
    }

    const handleCancelar = async () => {
        setErrorAccion(null)
        try {
            await onCancelar(reserva.id)
            setConfirmandoCancelacion(false)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setErrorAccion(e instanceof Error ? e.message : 'Error')
        }
    }

    const spinnerCls = "w-3.5 h-3.5 border-2 border-white/30 border-t-white t-spin animate-spin"

    return (
        <div className="w-full lg:w-72 flex-shrink-0 lg:border-l border-gray-100 glass-strong flex flex-col h-full max-h-[85dvh] lg:max-h-full overflow-hidden">

            <div className="px-5 py-4 border-b border-gray-100
                  flex items-center justify-between flex-shrink-0">
                <div>
                    <div className="text-sm font-semibold">
                        Hab. {reserva.habitacionNumero}
                    </div>
                    <div className="text-xs text-gray-400 mt-0.5">
                        {reserva.tipoHabitacion}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Cerrar panel"
                    className="w-8 h-8 lg:w-7 lg:h-7 flex items-center justify-center
               t-dot border border-gray-200 text-gray-400 hover:text-gray-700
               hover:bg-gray-50 transition-colors"
                >
                    <IconX className="w-3.5 h-3.5" />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain pb-4">

                <div className="px-5 pt-4 pb-2 flex items-center justify-between gap-2">
                    <span className={`t-badge ${cfg.cls}`}>
                        {cfg.label}
                    </span>
                    {reserva.estado === 'CHECKIN' && onNuevoPedido && (
                        <button
                            type="button"
                            onClick={() => onNuevoPedido(reserva)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                        >
                            <IconPlus className="w-3 h-3" />
                            Pedido
                        </button>
                    )}
                </div>

                <div className="px-5 py-3">
                    <div className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
                        Huésped
                    </div>
                    <div className="text-sm font-semibold text-gray-900">
                        {reserva.nombreHuesped} {reserva.apellidoHuesped}
                    </div>
                    <div className="text-xs font-mono text-gray-500 mt-0.5">
                        {reserva.nroDocumento}
                    </div>
                    {reserva.telefonoHuesped && (
                        <div className="text-xs font-mono text-gray-500 mt-0.5">
                            Tel: {reserva.telefonoHuesped}
                        </div>
                    )}
                    <div className="text-xs text-gray-400 mt-0.5">
                        {reserva.numHuespedes} huésped(es)
                    </div>
                </div>

                <div className="h-px bg-gray-200/50 mx-5" />

                <div className="px-5 py-3">
                    <div className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
                        Estancia acordada
                    </div>
                    <Campo
                        label="Entrada"
                        valor={`${formatFecha(reserva.fechaEntrada)} · ${formatLocalTime(reserva.horaEntradaAcordada)}`}
                    />
                    {excedida ? (
                        <div className="flex justify-between items-baseline py-1.5 border-b border-gray-50">
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600">
                                <IconAlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                                Salida límite
                            </span>
                            <span className="text-xs font-semibold text-amber-600 font-mono">
                                {formatFecha(reserva.fechaSalida)} · {formatLocalTime(reserva.horaSalidaAcordada)}
                            </span>
                        </div>
                    ) : (
                        <Campo
                            label="Salida límite"
                            valor={`${formatFecha(reserva.fechaSalida)} · ${formatLocalTime(reserva.horaSalidaAcordada)}`}
                        />
                    )}
                    <Campo label="Noches" valor={Number(reserva.noches ?? 1)} mono />

                    {puedeGestionarEstancia && (onExtender || onCambiarHabitacion) && (
                        <div className="flex gap-1.5 pt-2.5">
                            {onExtender && (
                                <button
                                    type="button"
                                    onClick={abrirExtender}
                                    disabled={isBusy}
                                    className="flex-1 py-1 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-md bg-white hover:bg-gray-50 hover:text-ink transition-colors disabled:opacity-40"
                                >
                                    Extender
                                </button>
                            )}
                            {onCambiarHabitacion && (
                                <button
                                    type="button"
                                    onClick={() => void abrirCambiarHab()}
                                    disabled={isBusy}
                                    className="flex-1 py-1 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-md bg-white hover:bg-gray-50 hover:text-ink transition-colors disabled:opacity-40"
                                >
                                    Cambiar hab.
                                </button>
                            )}
                        </div>
                    )}
                </div>

                <div className="h-px bg-gray-200/50 mx-5" />

                {(reserva.checkinReal || reserva.checkoutReal) && (
                    <>
                        <div className="px-5 py-3">
                            <div className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
                                Registro real
                            </div>
                            {reserva.checkinReal && (
                                <Campo
                                    label="Entrada efectiva"
                                    valor={formatHora(reserva.checkinReal)}
                                    mono
                                />
                            )}
                            {reserva.checkoutReal && (
                                <Campo
                                    label="Salida efectiva"
                                    valor={formatHora(reserva.checkoutReal)}
                                    mono
                                />
                            )}
                        </div>
                        <div className="h-px bg-gray-200/50 mx-5" />
                    </>
                )}

                {horasExtra > 0 && (
                    <>
                        <div className="mx-5 my-3 p-3.5 bg-orange-50/70 border border-orange-200/70 rounded-lg">
                            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 mb-2">
                                <IconAlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                                Día(s) adicional(es) — superó medianoche
                            </div>
                            <Campo label="Fecha salida acordada" valor={formatFecha(reserva.fechaSalida)} />
                            <Campo label="Salida real" valor={`${formatHora(reserva.checkoutReal)}`} mono />
                            <Campo label="Día(s) extra" valor={`${horasExtra} noche${horasExtra > 1 ? 's' : ''}`} mono />
                            <div className="flex justify-between items-baseline pt-1.5 mt-1.5 border-t border-orange-200">
                                <span className="text-xs font-medium text-orange-700">Cargo adicional</span>
                                <span className="text-sm font-bold text-orange-700 font-mono">
                                    {formatSoles(cargoExtra)}
                                </span>
                            </div>
                        </div>
                        <div className="h-px bg-gray-200/50 mx-5" />
                    </>
                )}

                {/* ── Resumen económico + pagos ─────────────────────────── */}
                <div className="mx-5 my-3 p-3.5 bg-fog/70 rounded-lg border border-gray-200/60">
                    <div className="space-y-1">
                        <Campo
                            label={`${reserva.noches ?? 1} noche${Number(reserva.noches) > 1 ? 's' : ''} × ${formatSoles(Number(reserva.precioNoche))}`}
                            valor={formatSoles(Number(reserva.noches ?? 1) * Number(reserva.precioNoche ?? 0))}
                            mono
                        />
                        {cargoExtra > 0 && (
                            <Campo
                                label={`Días extra post-medianoche (${horasExtra})`}
                                valor={formatSoles(cargoExtra)}
                                mono
                            />
                        )}
                        {Number(reserva.totalConsumo ?? 0) > 0 && (
                            <Campo
                                label="Consumo (habitación)"
                                valor={formatSoles(Number(reserva.totalConsumo))}
                                mono
                            />
                        )}
                    </div>
                    <div className="flex justify-between items-baseline pt-2 mt-1.5 border-t border-gray-200">
                        <span className="text-xs font-semibold text-gray-700">Total</span>
                        <span className="text-base font-bold font-mono text-gray-900">
                            {formatSoles(totalFinal)}
                        </span>
                    </div>

                    <PanelPagosReserva
                        reservaId={reserva.id}
                        estadoReserva={reserva.estado}
                        cuenta={cuenta}
                        cargandoCuenta={cargandoCuenta}
                        errorCuenta={errorCuenta}
                        onRecargarCuenta={() => cargarCuenta(true)}
                        onError={setErrorAccion}
                        onMensaje={onMensaje}
                    />
                </div>

                {reserva.notas && (
                    <div className="px-5 pb-3">
                        <div className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">
                            Notas
                        </div>
                        <div className="text-xs text-gray-600 bg-amber-50 border border-amber-100 rounded-md p-2.5 leading-relaxed">
                            {reserva.notas}
                        </div>
                    </div>
                )}

                {errorAccion && (
                    <ErrorBanner variante="sm" className="mx-5 mb-3">
                        {errorAccion}
                    </ErrorBanner>
                )}

                <div className="px-5 pb-6 space-y-2">
                    {reserva.estado === 'CONFIRMADA' && (
                        <>
                            <button
                                type="button"
                                onClick={() => void handleCheckIn()}
                                disabled={isBusy}
                                className="t-btn-primary w-full py-2.5"
                            >
                                {isBusy
                                    ? <><span className={spinnerCls} /> Procesando...</>
                                    : <><IconCheck className="w-4 h-4" /> Registrar Entrada</>}
                            </button>

                            {confirmandoCancelacion ? (
                                <div className="p-3 bg-red-50/70 border border-red-200/70 rounded-lg animate-fadeIn">
                                    <p className="text-xs text-red-700 mb-2.5 leading-relaxed">
                                        ¿Confirmar cancelación? No se puede deshacer.
                                    </p>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => void handleCancelar()}
                                            disabled={isBusy}
                                            className="flex-1 py-1.5 bg-red-600 text-white text-xs
                                 font-medium rounded-md hover:bg-red-700
                                 disabled:opacity-50 transition-colors duration-200"
                                        >
                                            Sí, cancelar
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setConfirmandoCancelacion(false)}
                                            className="flex-1 py-1.5 border border-gray-200
                                 text-gray-600 text-xs font-medium
                                 rounded-md hover:bg-gray-100 transition-colors duration-200"
                                        >
                                            No
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setErrorAccion(null)
                                        setConfirmandoCancelacion(true)
                                    }}
                                    className="w-full py-2 border border-gray-200 text-gray-500
                             text-xs font-medium rounded-md hover:bg-gray-50
                             hover:text-red-500 hover:border-red-200 transition-colors duration-200"
                                >
                                    Cancelar reserva
                                </button>
                            )}
                        </>
                    )}

                    {reserva.estado === 'CHECKIN' && (
                        <>
                            {excedida ? (
                                <div className="p-3 bg-amber-50 border border-amber-300
                      rounded-lg text-xs text-amber-800 leading-relaxed">
                                    <div className="inline-flex items-center gap-1.5 font-semibold mb-1">
                                        <IconAlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                                        Fecha de salida superada
                                    </div>
                                    <div>
                                        La fecha de salida era el{' '}
                                        <strong>{formatFecha(reserva.fechaSalida)}</strong>.
                                        Al registrar la salida se calculará automáticamente el cargo
                                        por noche(s) adicional(es).
                                    </div>
                                </div>
                            ) : (
                                <div className="text-xs text-amber-600 text-center bg-amber-50
                      rounded-md py-1.5 px-2 border border-amber-100 leading-relaxed">
                                    Si permanece después de la medianoche del{' '}
                                    <strong>{formatFecha(reserva.fechaSalida)}</strong>
                                    {' '}(madrugada del día siguiente) se cobrará 1 noche adicional
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={handleCheckOutClick}
                                disabled={isBusy}
                                className={excedida
                                    ? 't-btn w-full py-2.5 bg-amber-500 text-white hover:bg-amber-600'
                                    : 't-btn-primary w-full py-2.5'}
                            >
                                {isBusy
                                    ? <><span className={spinnerCls} /> Procesando...</>
                                    : excedida
                                        ? <><IconArrowRight className="w-4 h-4" /> Registrar salida + cargo extra</>
                                        : <><IconArrowRight className="w-4 h-4" /> Registrar Salida</>}
                            </button>
                        </>
                    )}

                    {reserva.estado === 'CHECKOUT' && (
                        <div className="w-full py-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] text-gray-400
                            bg-fog/60 rounded-md border border-gray-200/60">
                            <IconCheck className="w-3.5 h-3.5 text-emerald-500" />
                            Estancia completada
                        </div>
                    )}

                    {reserva.estado === 'CANCELADA' && (
                        <div className="w-full py-2.5 text-center text-[11px] text-gray-400
                            bg-fog/60 rounded-md border border-gray-200/60">
                            Reserva cancelada
                        </div>
                    )}
                </div>

                <div className="px-5 pb-5">
                    <div className="text-xs text-gray-300 font-mono">
                        #{reserva.id.split('-')[0].toUpperCase()}
                    </div>
                </div>
            </div>

            {/* ── Modal Extender Estancia ──────────────────────────── */}
            <Modal
                abierto={modalExtender}
                titulo={`Extender estancia — Hab. ${reserva.habitacionNumero}`}
                onCerrar={() => { if (!guardandoExt) setModalExtender(false) }}
            >
                <form noValidate onSubmit={e => void handleGuardarExtender(e)} className="space-y-4">
                    <div className="text-xs text-gray-500">
                        Salida actual: <strong className="text-ink">{formatFecha(reserva.fechaSalida)}</strong>
                        {' · '}Tarifa acordada: <strong className="font-mono text-ink">{formatSoles(reserva.precioNoche)}/noche</strong>
                    </div>

                    <div>
                        <label htmlFor="ext-fecha-salida" className="t-label">
                            Nueva fecha de salida *
                        </label>
                        <input
                            id="ext-fecha-salida"
                            type="date"
                            min={minNuevaSalida}
                            value={nuevaFechaSalida}
                            onChange={e => setNuevaFechaSalida(e.target.value)}
                            className="t-input"
                        />
                    </div>

                    {nochesExtraExt > 0 && (
                        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-brand-soft/60 border border-brand/20 text-xs">
                            <span className="text-gray-600">
                                +{nochesExtraExt} noche{nochesExtraExt === 1 ? '' : 's'} adicional{nochesExtraExt === 1 ? '' : 'es'}
                            </span>
                            <span className="font-mono font-semibold text-ink">
                                +{formatSoles(nochesExtraExt * Number(reserva.precioNoche))}
                            </span>
                        </div>
                    )}

                    {errorExt && <ErrorBanner variante="sm">{errorExt}</ErrorBanner>}

                    <FormActions
                        onCancelar={() => setModalExtender(false)}
                        guardando={guardandoExt}
                        texto="Confirmar extensión"
                        textoGuardando="Guardando..."
                        submit
                    />
                </form>
            </Modal>

            {/* ── Modal Cambiar Habitación ─────────────────────────── */}
            <Modal
                abierto={modalCambiar}
                titulo={`Cambiar habitación — Actual ${reserva.habitacionNumero}`}
                onCerrar={() => { if (!guardandoCambio) setModalCambiar(false) }}
            >
                <form noValidate onSubmit={e => void handleGuardarCambioHab(e)} className="space-y-4">
                    <div className="text-xs text-gray-500">
                        {reserva.estado === 'CHECKIN'
                            ? `La habitación ${reserva.habitacionNumero} pasará automáticamente a Limpieza al completar el traslado.`
                            : `Se reasignará la reserva manteniendo las fechas (${formatFecha(reserva.fechaEntrada)} → ${formatFecha(reserva.fechaSalida)}).`}
                    </div>

                    <div>
                        <label htmlFor="camb-hab" className="t-label">
                            Nueva habitación *
                        </label>
                        <select
                            id="camb-hab"
                            disabled={cargandoHabs}
                            value={nuevaHabId}
                            onChange={e => setNuevaHabId(e.target.value)}
                            className="t-input"
                        >
                            {cargandoHabs ? (
                                <option value="">Cargando habitaciones...</option>
                            ) : habsDisponibles.length === 0 ? (
                                <option value="">No hay habitaciones disponibles para {reserva.numHuespedes} huésp.</option>
                            ) : (
                                <>
                                    <option value="">Seleccionar...</option>
                                    {habsDisponibles.map(h => (
                                        <option key={h.id} value={h.id}>
                                            Hab. {h.numero} (Piso {h.piso}) — {h.tipo} · {formatSoles(h.precioNoche)}/noche
                                        </option>
                                    ))}
                                </>
                            )}
                        </select>
                    </div>

                    {habDestinoSel && Number(habDestinoSel.precioNoche) !== Number(reserva.precioNoche) && (
                        <label className="flex items-start gap-2 text-xs text-gray-600 cursor-pointer p-2.5 rounded-md bg-fog/70 border border-gray-200/70">
                            <input
                                type="checkbox"
                                checked={actualizarTarifa}
                                onChange={e => setActualizarTarifa(e.target.checked)}
                                className="w-4 h-4 accent-apple mt-0.5"
                            />
                            <span>
                                Actualizar tarifa por noche de{' '}
                                <strong className="font-mono">{formatSoles(reserva.precioNoche)}</strong> a{' '}
                                <strong className="font-mono">{formatSoles(habDestinoSel.precioNoche)}</strong>
                                <span className="block text-[11px] text-gray-400 mt-0.5">
                                    Desmárcalo si deseas mantener la tarifa acordada original (cortesía / upgrade).
                                </span>
                            </span>
                        </label>
                    )}

                    {errorCambio && <ErrorBanner variante="sm">{errorCambio}</ErrorBanner>}

                    <FormActions
                        onCancelar={() => setModalCambiar(false)}
                        guardando={guardandoCambio}
                        texto="Confirmar cambio"
                        textoGuardando="Trasladando..."
                        submit
                    />
                </form>
            </Modal>

            <ConfirmModal
                abierto={confirmandoCheckoutDeuda}
                titulo={excedida ? 'Confirmar salida con cargo adicional' : 'Saldo pendiente de pago'}
                mensaje={cuenta
                    ? excedida
                        ? `La habitación ${reserva.habitacionNumero} superó su fecha de salida (saldo actual ${formatSoles(cuenta.saldoPendiente)}). Al registrar la salida se añadirá automáticamente el cargo por noches adicionales. ¿Deseas continuar?`
                        : `La habitación ${reserva.habitacionNumero} tiene un saldo pendiente de ${formatSoles(cuenta.saldoPendiente)}. ¿Desea registrar la salida de todas formas?`
                    : ''}
                textoConfirmar="Registrar salida igual"
                procesando={isBusy}
                onConfirmar={ejecutarCheckOut}
                onCancelar={() => setConfirmandoCheckoutDeuda(false)}
            />
        </div>
    )
}
