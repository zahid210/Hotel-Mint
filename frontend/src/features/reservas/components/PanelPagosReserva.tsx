import { useState, useRef, useEffect } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, formatFechaHora } from '@/lib/format'
import { validarMontoObligatorio } from '@/lib/validacionMonto'
import { pagoService, type CuentaReserva } from '@/services/pagoService'
import { ErrorBanner } from '@/components/ui'
import { IconPlus, IconCheck } from '@/components/Icons'

const nuevaClavePago = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`

interface Props {
    reservaId: string
    estadoReserva: string
    cuenta: CuentaReserva | null
    cargandoCuenta: boolean
    errorCuenta: string | null
    onRecargarCuenta: () => Promise<void>
    onError: (msg: string | null) => void
    onMensaje: (msg: string) => void
}

export function PanelPagosReserva({
    reservaId,
    estadoReserva,
    cuenta,
    cargandoCuenta,
    errorCuenta,
    onRecargarCuenta,
    onError,
    onMensaje,
}: Props) {
    const [formPagoAbierto, setFormPagoAbierto] = useState(false)
    const [confirmCobroTotal, setConfirmCobroTotal] = useState(false)
    const [montoPago, setMontoPago] = useState('')
    const [refPago, setRefPago] = useState('')
    const [guardandoPago, setGuardandoPago] = useState(false)

    const idempotencyKeyRef = useRef<string>(nuevaClavePago())

    useEffect(() => {
        setFormPagoAbierto(false)
        setConfirmCobroTotal(false)
        setMontoPago('')
        setRefPago('')
        idempotencyKeyRef.current = nuevaClavePago()
    }, [reservaId])

    const abrirFormulario = () => {
        idempotencyKeyRef.current = nuevaClavePago()
        setConfirmCobroTotal(false)
        setMontoPago(cuenta && cuenta.saldoPendiente > 0 ? String(cuenta.saldoPendiente) : '')
        setRefPago('')
        onError(null)
        setFormPagoAbierto(true)
    }

    const registrarMonto = async (valor: number, referencia?: string) => {
        setGuardandoPago(true)
        onError(null)
        try {
            await pagoService.registrarPago(
                reservaId,
                {
                    monto: valor,
                    referencia: referencia?.trim() || undefined,
                },
                idempotencyKeyRef.current
            )
            idempotencyKeyRef.current = nuevaClavePago()
            setFormPagoAbierto(false)
            setConfirmCobroTotal(false)
            setRefPago('')
            onMensaje(`Pago de ${formatSoles(valor)} registrado`)
            await onRecargarCuenta()
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            onError(err instanceof Error ? err.message : 'Error al registrar pago')
        } finally {
            setGuardandoPago(false)
        }
    }

    const handleRegistrarPago = async (e: React.FormEvent) => {
        e.preventDefault()
        if (guardandoPago) return
        const resMonto = validarMontoObligatorio(montoPago, 'El monto')
        if (resMonto.error || resMonto.valor == null) {
            onError(resMonto.error ?? 'Ingresa un monto válido mayor a 0')
            return
        }
        const valor = resMonto.valor
        if (cuenta && valor > cuenta.saldoPendiente) {
            onError(`El monto no puede exceder el saldo pendiente (${formatSoles(cuenta.saldoPendiente)})`)
            return
        }
        await registrarMonto(valor, refPago)
    }

    if (cargandoCuenta && !cuenta) {
        return (
            <div className="pt-2 mt-2 border-t border-gray-200/70 text-[11px] text-gray-400">
                Cargando estado de cuenta...
            </div>
        )
    }

    if (errorCuenta) {
        return (
            <div className="pt-2 mt-2 border-t border-gray-200/70">
                <ErrorBanner variante="sm" onRetry={() => void onRecargarCuenta()}>
                    {errorCuenta}
                </ErrorBanner>
            </div>
        )
    }

    if (!cuenta) return null

    return (
        <div className="pt-2 mt-2 border-t border-gray-200/70 space-y-1">
            <div className="flex justify-between items-baseline text-xs">
                <span className="text-gray-400">Pagado</span>
                <span className="font-mono font-medium text-emerald-600">
                    {formatSoles(cuenta.totalPagado)}
                </span>
            </div>
            <div className="flex justify-between items-baseline text-xs">
                <span className="text-gray-400">Saldo pendiente</span>
                <span className={`font-mono font-semibold inline-flex items-center gap-1 ${
                    cuenta.saldoPendiente > 0 ? 'text-amber-600' : 'text-emerald-600'
                }`}>
                    {cuenta.saldoPendiente > 0
                        ? formatSoles(cuenta.saldoPendiente)
                        : <>Pagado <IconCheck className="w-3.5 h-3.5" /></>}
                </span>
            </div>

            {cuenta.pagos.length > 0 && (
                <div className="pt-1.5 space-y-1.5">
                    {cuenta.pagos.map(p => (
                        <div
                            key={p.id}
                            className="text-[11px] text-gray-500 space-y-0.5"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-medium text-ink">
                                    {formatSoles(p.monto)}
                                </span>
                                {p.referencia && (
                                    <span className="font-mono text-[10px] text-gray-400 truncate max-w-[110px]">
                                        {p.referencia}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-gray-400">
                                <span>{formatFechaHora(p.fechaPago)}</span>
                                {p.registradoPor && (
                                    <span className="truncate max-w-[110px]">{p.registradoPor}</span>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {estadoReserva !== 'CANCELADA' && cuenta.saldoPendiente > 0 && (
                <div className="pt-2">
                    {confirmCobroTotal ? (
                        <div className="p-2.5 rounded-md bg-emerald-50 border border-emerald-200 space-y-2 animate-fadeIn">
                            <div className="text-[11px] text-emerald-800">
                                ¿Registrar cobro total de <strong className="font-mono">{formatSoles(cuenta.saldoPendiente)}</strong>?
                            </div>
                            <div className="flex gap-1.5">
                                <button
                                    type="button"
                                    disabled={guardandoPago}
                                    onClick={() => void registrarMonto(cuenta.saldoPendiente)}
                                    className="flex-1 py-1 bg-emerald-600 text-white text-xs font-medium rounded-md hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                                >
                                    {guardandoPago ? '...' : 'Confirmar'}
                                </button>
                                <button
                                    type="button"
                                    disabled={guardandoPago}
                                    onClick={() => setConfirmCobroTotal(false)}
                                    className="t-btn-ghost py-1 px-2 text-xs"
                                >
                                    No
                                </button>
                            </div>
                        </div>
                    ) : !formPagoAbierto ? (
                        <div className="flex gap-1.5">
                            <button
                                type="button"
                                onClick={() => {
                                    idempotencyKeyRef.current = nuevaClavePago()
                                    onError(null)
                                    setConfirmCobroTotal(true)
                                }}
                                className="flex-1 py-1.5 inline-flex items-center justify-center gap-1
                                 text-[11px] font-medium text-emerald-700
                                 border border-emerald-200 rounded-md bg-emerald-50/70
                                 hover:bg-emerald-100/80 transition-colors"
                            >
                                <IconCheck className="w-3 h-3" />
                                Cobrar todo
                            </button>
                            <button
                                type="button"
                                onClick={abrirFormulario}
                                className="flex-1 py-1.5 inline-flex items-center justify-center gap-1
                                 text-[11px] font-medium text-brand
                                 border border-brand/25 rounded-md bg-white
                                 hover:bg-brand-soft transition-colors"
                            >
                                <IconPlus className="w-3 h-3" />
                                Abono
                            </button>
                        </div>
                    ) : (
                        <form noValidate onSubmit={e => void handleRegistrarPago(e)} className="space-y-2 pt-1">
                            <div>
                                <label htmlFor="pago-monto" className="sr-only">
                                    Monto en soles
                                </label>
                                <input
                                    id="pago-monto"
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    max={cuenta.saldoPendiente}
                                    value={montoPago}
                                    onChange={e => {
                                        idempotencyKeyRef.current = nuevaClavePago()
                                        setMontoPago(e.target.value)
                                    }}
                                    placeholder="Monto S/"
                                    aria-label="Monto del pago en soles"
                                    className="t-input py-1 px-2 text-xs font-mono"
                                />
                            </div>
                            <div>
                                <label htmlFor="pago-ref" className="sr-only">
                                    Referencia u operación
                                </label>
                                <input
                                    id="pago-ref"
                                    type="text"
                                    maxLength={255}
                                    value={refPago}
                                    onChange={e => {
                                        idempotencyKeyRef.current = nuevaClavePago()
                                        setRefPago(e.target.value)
                                    }}
                                    placeholder="Referencia / nota (opcional)"
                                    aria-label="Referencia o nota del pago"
                                    className="t-input py-1 px-2 text-xs"
                                />
                            </div>
                            <div className="flex gap-1.5">
                                <button
                                    type="submit"
                                    disabled={guardandoPago}
                                    className="t-btn-primary flex-1 py-1 text-xs"
                                >
                                    {guardandoPago ? '...' : 'Guardar'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFormPagoAbierto(false)}
                                    className="t-btn-ghost py-1 px-2 text-xs"
                                >
                                    Cancelar
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            )}
        </div>
    )
}
