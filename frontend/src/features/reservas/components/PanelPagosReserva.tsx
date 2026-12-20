import { useState, useRef } from 'react'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { formatSoles, capitalizar } from '@/lib/format'
import { pagoService, type CuentaReserva, type Pago, type PagoForm } from '@/services/pagoService'
import { ConfirmModal, ErrorBanner } from '@/components/ui'

const nuevaClavePago = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`

interface Props {
    reservaId: string
    estadoReserva: string
    esAdmin: boolean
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
    esAdmin,
    cuenta,
    cargandoCuenta,
    errorCuenta,
    onRecargarCuenta,
    onError,
    onMensaje,
}: Props) {
    const [formPagoAbierto, setFormPagoAbierto] = useState(false)
    const [montoPago, setMontoPago] = useState('')
    const [metodoPago, setMetodoPago] = useState<PagoForm['metodoPago']>('EFECTIVO')
    const [refPago, setRefPago] = useState('')
    const [guardandoPago, setGuardandoPago] = useState(false)
    const [pagoAReembolsar, setPagoAReembolsar] = useState<Pago | null>(null)

    const idempotencyKeyRef = useRef<string>(nuevaClavePago())

    const abrirFormulario = () => {
        idempotencyKeyRef.current = nuevaClavePago()
        setMontoPago(cuenta && cuenta.saldoPendiente > 0 ? String(cuenta.saldoPendiente) : '')
        setRefPago('')
        onError(null)
        setFormPagoAbierto(true)
    }

    const handleRegistrarPago = async (e: React.FormEvent) => {
        e.preventDefault()
        const valor = Number(montoPago)
        if (!valor || valor <= 0) {
            onError('Ingresa un monto válido mayor a 0')
            return
        }
        if (cuenta && valor > cuenta.saldoPendiente) {
            onError(`El monto no puede exceder el saldo pendiente (${formatSoles(cuenta.saldoPendiente)})`)
            return
        }
        setGuardandoPago(true)
        onError(null)
        try {
            await pagoService.registrarPago(
                reservaId,
                {
                    monto: valor,
                    metodoPago,
                    referencia: refPago.trim() || undefined,
                },
                idempotencyKeyRef.current
            )
            idempotencyKeyRef.current = nuevaClavePago()
            setFormPagoAbierto(false)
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

    const confirmarReembolso = async () => {
        if (!pagoAReembolsar) return
        setGuardandoPago(true)
        onError(null)
        try {
            await pagoService.reembolsarPago(pagoAReembolsar.id)
            setPagoAReembolsar(null)
            onMensaje('Pago reembolsado')
            await onRecargarCuenta()
        } catch (err: unknown) {
            if (esSesionExpirada(err)) return
            onError(err instanceof Error ? err.message : 'Error al reembolsar')
        } finally {
            setGuardandoPago(false)
        }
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
        <>
            <div className="pt-2 mt-2 border-t border-gray-200/70 space-y-1">
                <div className="flex justify-between items-baseline text-xs">
                    <span className="text-gray-400">Pagado</span>
                    <span className="font-mono font-medium text-emerald-600">
                        {formatSoles(cuenta.totalPagado)}
                    </span>
                </div>
                <div className="flex justify-between items-baseline text-xs">
                    <span className="text-gray-400">Saldo pendiente</span>
                    <span className={`font-mono font-semibold ${
                        cuenta.saldoPendiente > 0 ? 'text-amber-600' : 'text-emerald-600'
                    }`}>
                        {cuenta.saldoPendiente > 0
                            ? formatSoles(cuenta.saldoPendiente)
                            : 'Pagado ✓'}
                    </span>
                </div>

                {cuenta.pagos.length > 0 && (
                    <div className="pt-1.5 space-y-1">
                        {cuenta.pagos.map(p => (
                            <div
                                key={p.id}
                                className="flex items-center justify-between text-[11px] text-gray-500"
                            >
                                <span className={p.estadoPago === 'REEMBOLSADO' ? 'line-through text-gray-400' : ''}>
                                    {capitalizar(p.metodoPago)} · {formatSoles(p.monto)}
                                </span>
                                {esAdmin && p.estadoPago === 'PAGADO' && (
                                    <button
                                        type="button"
                                        disabled={guardandoPago}
                                        onClick={() => setPagoAReembolsar(p)}
                                        className="text-[10px] text-gray-400 hover:text-red-500 transition-colors"
                                    >
                                        Reembolsar
                                    </button>
                                )}
                                {p.estadoPago === 'REEMBOLSADO' && (
                                    <span className="text-[10px] text-gray-400">Reembolsado</span>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {estadoReserva !== 'CANCELADA' && cuenta.saldoPendiente > 0 && (
                    <div className="pt-2">
                        {!formPagoAbierto ? (
                            <button
                                type="button"
                                onClick={abrirFormulario}
                                className="w-full py-1.5 text-[11px] font-medium text-brand
                                 border border-brand/25 rounded-md bg-white
                                 hover:bg-brand-soft transition-colors"
                            >
                                + Registrar pago
                            </button>
                        ) : (
                            <form onSubmit={e => void handleRegistrarPago(e)} className="space-y-2 pt-1">
                                <div className="grid grid-cols-2 gap-1.5">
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
                                        <label htmlFor="pago-metodo" className="sr-only">
                                            Método de pago
                                        </label>
                                        <select
                                            id="pago-metodo"
                                            value={metodoPago}
                                            onChange={e => {
                                                idempotencyKeyRef.current = nuevaClavePago()
                                                setMetodoPago(e.target.value as PagoForm['metodoPago'])
                                            }}
                                            aria-label="Método de pago"
                                            className="t-input py-1 px-2 text-xs"
                                        >
                                            <option value="EFECTIVO">Efectivo</option>
                                            <option value="TARJETA">Tarjeta</option>
                                            <option value="TRANSFERENCIA">Transferencia</option>
                                        </select>
                                    </div>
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
                                        placeholder="Referencia / N° operación (opcional)"
                                        aria-label="Referencia o número de operación"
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

            <ConfirmModal
                abierto={pagoAReembolsar !== null}
                titulo="Confirmar reembolso"
                mensaje={pagoAReembolsar
                    ? `¿Marcar como reembolsado el pago de ${formatSoles(pagoAReembolsar.monto)} (${capitalizar(pagoAReembolsar.metodoPago)})? Esta acción no se puede deshacer.`
                    : ''}
                textoConfirmar="Sí, reembolsar"
                peligro
                procesando={guardandoPago}
                onConfirmar={confirmarReembolso}
                onCancelar={() => setPagoAReembolsar(null)}
            />
        </>
    )
}
