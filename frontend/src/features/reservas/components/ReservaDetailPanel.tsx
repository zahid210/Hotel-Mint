import { useState, useEffect, useCallback, useRef } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatFecha, formatSoles, capitalizar } from '@/lib/format'
import { ESTADO_CFG } from '@/lib/estadoReserva'
import { Reserva } from '@/services/reservaService'
import { pagoService, type CuentaReserva } from '@/services/pagoService'
import { ConfirmModal, ErrorBanner } from '@/components/ui'
import { IconX, IconCheck, IconArrowRight, IconAlertTriangle } from '@/components/Icons'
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
    onMensaje: (msg: string) => void
}

export function ReservaDetailPanel({
    reserva, procesando, hoy, onClose, onCheckIn, onCheckOut, onCancelar, onMensaje
}: Props) {
    const [confirmandoCancelacion, setConfirmandoCancelacion] = useState(false)
    const [confirmandoCheckoutDeuda, setConfirmandoCheckoutDeuda] = useState(false)
    const [errorAccion, setErrorAccion] = useState<string | null>(null)

    const [cuenta, setCuenta] = useState<CuentaReserva | null>(null)
    const [cargandoCuenta, setCargandoCuenta] = useState(true)
    const [errorCuenta, setErrorCuenta] = useState<string | null>(null)
    const secuenciaCuenta = useRef(0)
    const ultimaReservaIdRef = useRef<string | null>(null)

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
        }
        void cargarCuenta(!cambioReserva)
    }, [reserva.id, reserva.totalEstancia, reserva.totalConsumo, cargarCuenta])

    useEffect(() => () => {
        secuenciaCuenta.current += 1
    }, [])

    const excedida =
        reserva.estado === 'CHECKIN' &&
        !!reserva.fechaSalida &&
        reserva.fechaSalida < hoy

    const cfg = ESTADO_CFG[reserva.estado] ?? ESTADO_CFG.CONFIRMADA
    const isBusy = procesando === reserva.id

    const cargoExtra = Number(reserva.cargoHorasExtra ?? 0)
    const totalFinal = Number(
        cuenta?.totalEstancia
        ?? reserva.totalEstancia
        ?? (Number(reserva.noches ?? 1) * Number(reserva.precioNoche ?? 0))
    )
    const horasExtra = reserva.horasExtra ?? 0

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
        <div className="w-full lg:w-72 flex-shrink-0 lg:border-l border-gray-100 glass-strong flex flex-col h-full max-h-[85vh] lg:max-h-full overflow-hidden">

            <div className="px-5 py-4 border-b border-gray-100
                  flex items-center justify-between flex-shrink-0">
                <div>
                    <div className="text-sm font-semibold">
                        Hab. {reserva.habitacionNumero}
                    </div>
                    <div className="text-xs text-gray-400 mt-0.5 capitalize">
                        {capitalizar(reserva.tipoHabitacion)}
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

                <div className="px-5 pt-4 pb-2">
                    <span className={`t-badge ${cfg.cls}`}>
                        {cfg.label}
                    </span>
                </div>

                <div className="px-5 py-3">
                    <div className="text-xs font-medium text-gray-400 uppercase
                          tracking-wide mb-2">Huésped
                    </div>
                    <div className="text-sm font-semibold text-gray-900">
                        {reserva.nombreHuesped} {reserva.apellidoHuesped}
                    </div>
                    <div className="text-xs font-mono text-gray-500 mt-0.5">
                        {reserva.nroDocumento}
                    </div>
                    <div className="text-xs text-gray-400 mt-0.5">
                        {reserva.numHuespedes} huésped(es)
                    </div>
                </div>

                <div className="h-px bg-gray-200/50 mx-5"/>

                <div className="px-5 py-3">
                    <div className="text-xs font-medium text-gray-400 uppercase
                          tracking-wide mb-2">Estancia acordada
                    </div>
                    <Campo label="Entrada"
                           valor={`${formatFecha(reserva.fechaEntrada)} · ${formatLocalTime(reserva.horaEntradaAcordada)}`}/>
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
                </div>

                <div className="h-px bg-gray-200/50 mx-5"/>

                {(reserva.checkinReal || reserva.checkoutReal) && (
                    <>
                        <div className="px-5 py-3">
                            <div className="text-xs font-medium text-gray-400 uppercase
                              tracking-wide mb-2">Registro real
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
                        <div className="h-px bg-gray-200/50 mx-5"/>
                    </>
                )}

                {horasExtra > 0 && (
                    <>
                        <div className="mx-5 my-3 p-3.5 bg-orange-50/70 border
                    border-orange-200/70 rounded-lg">
                            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 mb-2">
                                <IconAlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                                Día(s) adicional(es) — superó medianoche
                            </div>
                            <Campo
                                label="Fecha salida acordada"
                                valor={formatFecha(reserva.fechaSalida)}
                            />
                            <Campo
                                label="Salida real"
                                valor={`${formatHora(reserva.checkoutReal)}`}
                                mono
                            />
                            <Campo
                                label="Día(s) extra"
                                valor={`${horasExtra} noche${horasExtra > 1 ? 's' : ''}`}
                                mono
                            />
                            <div className="flex justify-between items-baseline pt-1.5
                                mt-1.5 border-t border-orange-200">
                                <span className="text-xs font-medium text-orange-700">
                                    Cargo adicional
                                </span>
                                <span className="text-sm font-bold text-orange-700 font-mono">
                                    {formatSoles(cargoExtra)}
                                </span>
                            </div>
                        </div>
                        <div className="h-px bg-gray-200/50 mx-5"/>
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
                                    ? <><span className={spinnerCls}/> Procesando...</>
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
