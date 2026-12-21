import { useState, useEffect, useMemo, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import {
    DOC_CONFIG,
    sanitizarNombre,
    validarNombre,
    sanitizarDocumento,
    validarDocumento,
    type TipoDocumento,
} from '@/lib/validacionHuesped'
import { getServerTime } from '@/services/api'
import { formatSoles } from '@/lib/format'
import { huespedService } from '@/services/huespedService'
import { reservaService, NuevaReservaForm as FormData } from '@/services/reservaService'
import { habitacionService, Habitacion } from '@/services/habitacionService'
import { IconAlertTriangle, IconCheck } from '@/components/Icons'

// Genera ["00:00", "01:00", ... "23:00"]
const HORAS = Array.from({ length: 24 }, (_, i) =>
    `${String(i).padStart(2, '0')}:00`
)

function sumarDiasIso(iso: string, dias: number): string {
    const partes = iso.split('-').map(Number)
    if (partes.length !== 3 || partes.some(Number.isNaN)) return iso
    const fecha = new Date(Date.UTC(partes[0], partes[1] - 1, partes[2] + dias))
    return fecha.toISOString().split('T')[0]
}

const nuevaClaveIdempotencia = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`

interface Props { onSuccess: () => void }

export function NuevaReservaForm({ onSuccess }: Props) {
    const [disponibles,  setDisponibles]  = useState<Habitacion[]>([])
    const [cargandoHabs, setCargandoHabs] = useState(true)
    const [enviando,     setEnviando]     = useState(false)
    const [errorGlobal,  setErrorGlobal]  = useState<string | null>(null)
    const [huespedPrevio, setHuespedPrevio] = useState<string | null>(null)
    const [hoy,          setHoy]          = useState<string>(
        () => new Date().toISOString().split('T')[0]
    )

    // Fija una única clave de idempotencia para este intento de envío:
    // si el usuario reintenta tras un corte de red, evita duplicar la reserva.
    const idempotencyKeyRef = useRef<string>(nuevaClaveIdempotencia())

    const {
        register, handleSubmit, watch, setValue, getValues, trigger,
        formState: { errors },
    } = useForm<FormData>({
        defaultValues: {
            numHuespedes:        1,
            tipoDocumento:       'DNI',
            horaEntradaAcordada: '15:00',
            horaSalidaAcordada:  '12:00',
        },
    })

    const habitacionIdSel  = watch('habitacionId')
    const tipoDocumentoSel = (watch('tipoDocumento') || 'DNI') as TipoDocumento
    const nroDocumentoSel  = watch('nroDocumento') ?? ''
    const fechaEntradaSel  = watch('fechaEntrada')
    const fechaSalidaSel   = watch('fechaSalida')
    const horaEntradaSel   = watch('horaEntradaAcordada') || '15:00'
    const horaSalidaSel    = watch('horaSalidaAcordada') || '12:00'
    const numHuespedesSel  = watch('numHuespedes')
    const docCfg           = DOC_CONFIG[tipoDocumentoSel] ?? DOC_CONFIG.DNI

    // Si el usuario edita cualquier campo del formulario, rota la clave de idempotencia.
    useEffect(() => {
        const sub = watch(() => {
            idempotencyKeyRef.current = nuevaClaveIdempotencia()
        })
        return () => sub.unsubscribe()
    }, [watch])

    // Carga habitaciones disponibles y fecha oficial del servidor
    useEffect(() => {
        let activo = true
        Promise.all([habitacionService.listarTodas(), getServerTime()])
            .then(([todas, tiempo]) => {
                if (!activo) return
                setDisponibles(todas.filter(h => h.estado !== 'MANTENIMIENTO'))
                setHoy(tiempo.fecha)
            })
            .catch(e => {
                if (!activo || esSesionExpirada(e)) return
                setErrorGlobal(e instanceof Error ? e.message : 'Error de conexión')
            })
            .finally(() => { if (activo) setCargandoHabs(false) })
        return () => { activo = false }
    }, [])

    const habSeleccionada = useMemo(
        () => disponibles.find(h => h.id === Number(habitacionIdSel)) ?? null,
        [disponibles, habitacionIdSel]
    )

    const maxHuespedes = Math.min(Math.max(habSeleccionada?.capacidad ?? 10, 1), 10)
    const minFechaEntrada = habSeleccionada?.estado === 'LIMPIEZA'
        ? sumarDiasIso(hoy, 1)
        : hoy
    const minFechaSalida = fechaEntradaSel
        ? sumarDiasIso(fechaEntradaSel, 1)
        : sumarDiasIso(minFechaEntrada, 1)

    useEffect(() => {
        if (Number(numHuespedesSel) > maxHuespedes) {
            setValue('numHuespedes', maxHuespedes)
        }
    }, [maxHuespedes, numHuespedesSel, setValue])

    useEffect(() => {
        const actual = getValues('nroDocumento') ?? ''
        const limpio = sanitizarDocumento(tipoDocumentoSel, actual)
        if (limpio !== actual) {
            setValue('nroDocumento', limpio)
        }
        if (errors.nroDocumento) {
            void trigger('nroDocumento')
        }
    }, [tipoDocumentoSel, getValues, setValue, trigger, errors.nroDocumento])

    // Autocompletado de huésped recurrente cuando el documento tiene formato válido
    useEffect(() => {
        const limpio = sanitizarDocumento(tipoDocumentoSel, nroDocumentoSel)
        if (validarDocumento(tipoDocumentoSel, limpio) !== null) {
            setHuespedPrevio(null)
            return
        }
        let activo = true
        const timer = window.setTimeout(() => {
            void huespedService.buscarPorDocumento(tipoDocumentoSel, limpio)
                .then(encontrado => {
                    if (!activo) return
                    if (encontrado) {
                        setValue('nombreHuesped', encontrado.nombre, { shouldValidate: true })
                        setValue('apellidoHuesped', encontrado.apellido, { shouldValidate: true })
                        setHuespedPrevio(`${encontrado.nombre} ${encontrado.apellido}`)
                    } else {
                        setHuespedPrevio(null)
                    }
                })
                .catch(() => {
                    if (activo) setHuespedPrevio(null)
                })
        }, 250)
        return () => {
            activo = false
            window.clearTimeout(timer)
        }
    }, [tipoDocumentoSel, nroDocumentoSel, setValue])

    // Vista previa en vivo de noches facturables y tarifa estimada (paridad con Reserva.calcularNochesFacturables)
    const resumenEstimado = useMemo(() => {
        if (!habSeleccionada || !fechaEntradaSel || !fechaSalidaSel || fechaSalidaSel <= fechaEntradaSel) {
            return null
        }
        const entradaMs = Date.parse(`${fechaEntradaSel}T${horaEntradaSel}:00Z`)
        const salidaMs = Date.parse(`${fechaSalidaSel}T${horaSalidaSel}:00Z`)
        if (!Number.isFinite(entradaMs) || !Number.isFinite(salidaMs) || salidaMs <= entradaMs) {
            return null
        }
        const horas = (salidaMs - entradaMs) / (1000 * 60 * 60)
        const noches = Math.max(1, Math.ceil(horas / 24))
        const total = noches * Number(habSeleccionada.precioNoche)
        return { noches, total }
    }, [habSeleccionada, fechaEntradaSel, fechaSalidaSel, horaEntradaSel, horaSalidaSel])

    const { libres, enLimpieza, ocupadas } = useMemo(() => {
        const libresList: Habitacion[] = []
        const limpiezaList: Habitacion[] = []
        const ocupadasList: Habitacion[] = []
        for (const h of disponibles) {
            if (h.estado === 'LIBRE') libresList.push(h)
            else if (h.estado === 'LIMPIEZA') limpiezaList.push(h)
            else if (h.estado === 'OCUPADA') ocupadasList.push(h)
        }
        return { libres: libresList, enLimpieza: limpiezaList, ocupadas: ocupadasList }
    }, [disponibles])

    const onSubmit = async (data: FormData) => {
        if (enviando) return
        const nombreLimpio = data.nombreHuesped.trim().replace(/\s+/g, ' ')
        const apellidoLimpio = data.apellidoHuesped.trim().replace(/\s+/g, ' ')
        const docLimpio = sanitizarDocumento(tipoDocumentoSel, data.nroDocumento)

        if (data.fechaEntrada && data.fechaEntrada < minFechaEntrada) {
            setErrorGlobal(
                habSeleccionada?.estado === 'LIMPIEZA'
                    ? 'La habitación está en limpieza: la entrada debe ser a partir de mañana.'
                    : 'La fecha de entrada no puede ser anterior a hoy.'
            )
            return
        }
        if (data.fechaEntrada && data.fechaSalida && data.fechaSalida <= data.fechaEntrada) {
            setErrorGlobal('La fecha de salida debe ser posterior a la fecha de entrada.')
            return
        }
        if (habSeleccionada && Number(data.numHuespedes) > habSeleccionada.capacidad) {
            setErrorGlobal(`La habitación ${habSeleccionada.numero} admite máximo ${habSeleccionada.capacidad} huéspedes.`)
            return
        }

        setEnviando(true)
        setErrorGlobal(null)
        try {
            await reservaService.crear({
                ...data,
                nombreHuesped: nombreLimpio,
                apellidoHuesped: apellidoLimpio,
                nroDocumento: docLimpio,
                notas: data.notas?.trim() ?? '',
                habitacionId: Number(data.habitacionId),
                numHuespedes: Number(data.numHuespedes),
                horaEntradaAcordada: data.horaEntradaAcordada || '15:00',
                horaSalidaAcordada:  data.horaSalidaAcordada  || '12:00',
            }, idempotencyKeyRef.current)
            idempotencyKeyRef.current = nuevaClaveIdempotencia()
            onSuccess()
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setErrorGlobal(e instanceof Error ? e.message : 'Error desconocido')
        } finally {
            setEnviando(false)
        }
    }

    const campo = 't-input'
    const lbl   = 't-label'
    const err   = 'text-[11px] text-red-500 mt-1.5'

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">

            {errorGlobal && (
                <div
                    role="alert"
                    className="p-3 bg-red-50 border border-red-200 rounded-lg animate-fadeIn
                        text-red-700 text-[12px] flex items-center gap-2"
                >
                    <IconAlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>{errorGlobal}</span>
                </div>
            )}

            <div>
                <label htmlFor="habitacionId" className={lbl}>Habitación *</label>
                <select
                    id="habitacionId"
                    disabled={cargandoHabs}
                    {...register('habitacionId', { required: 'Selecciona una habitación' })}
                    className={campo}
                >
                    {cargandoHabs ? (
                        <option value="">Cargando habitaciones...</option>
                    ) : (
                        <>
                            <option value="">Seleccionar...</option>

                            {libres.length > 0 && (
                                <optgroup label="─ Disponibles">
                                    {libres.map(h => (
                                        <option key={h.id} value={h.id}>
                                            Hab. {h.numero} — {h.tipo} (máx. {h.capacidad}) — S/{h.precioNoche}/noche
                                        </option>
                                    ))}
                                </optgroup>
                            )}

                            {enLimpieza.length > 0 && (
                                <optgroup label="─ En limpieza (entrada a partir de mañana)">
                                    {enLimpieza.map(h => (
                                        <option key={h.id} value={h.id}>
                                            Hab. {h.numero} — {h.tipo} (máx. {h.capacidad}) — S/{h.precioNoche}/noche
                                        </option>
                                    ))}
                                </optgroup>
                            )}

                            {ocupadas.length > 0 && (
                                <optgroup label="─ Ocupadas hoy (para fechas futuras)">
                                    {ocupadas.map(h => (
                                        <option key={h.id} value={h.id}>
                                            Hab. {h.numero} — {h.tipo} (máx. {h.capacidad}) — S/{h.precioNoche}/noche
                                        </option>
                                    ))}
                                </optgroup>
                            )}
                        </>
                    )}
                </select>
                {errors.habitacionId && (
                    <p className={err}>{errors.habitacionId.message}</p>
                )}
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor="nombreHuesped" className={lbl}>Nombre *</label>
                    <input
                        id="nombreHuesped"
                        maxLength={100}
                        autoComplete="off"
                        {...register('nombreHuesped', {
                            validate: v => validarNombre(v ?? '', 'nombre') ?? true,
                            onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                                const limpio = sanitizarNombre(e.target.value)
                                if (limpio !== e.target.value) {
                                    setValue('nombreHuesped', limpio, { shouldValidate: !!errors.nombreHuesped })
                                }
                            },
                        })}
                        className={campo} placeholder="María"
                    />
                    {errors.nombreHuesped && (
                        <p className={err}>{errors.nombreHuesped.message}</p>
                    )}
                </div>
                <div>
                    <label htmlFor="apellidoHuesped" className={lbl}>Apellido *</label>
                    <input
                        id="apellidoHuesped"
                        maxLength={100}
                        autoComplete="off"
                        {...register('apellidoHuesped', {
                            validate: v => validarNombre(v ?? '', 'apellido') ?? true,
                            onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                                const limpio = sanitizarNombre(e.target.value)
                                if (limpio !== e.target.value) {
                                    setValue('apellidoHuesped', limpio, { shouldValidate: !!errors.apellidoHuesped })
                                }
                            },
                        })}
                        className={campo} placeholder="García"
                    />
                    {errors.apellidoHuesped && (
                        <p className={err}>{errors.apellidoHuesped.message}</p>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor="tipoDocumento" className={lbl}>Tipo doc.</label>
                    <select id="tipoDocumento" {...register('tipoDocumento')} className={campo}>
                        <option value="DNI">DNI</option>
                        <option value="CE">CE</option>
                        <option value="PASAPORTE">Pasaporte</option>
                    </select>
                    {errors.tipoDocumento && (
                        <p className={err}>{errors.tipoDocumento.message}</p>
                    )}
                </div>
                <div>
                    <label htmlFor="nroDocumento" className={lbl}>
                        N° Documento *
                    </label>
                    <input
                        id="nroDocumento"
                        type="text"
                        inputMode={docCfg.inputMode}
                        maxLength={docCfg.maxLength}
                        autoComplete="off"
                        {...register('nroDocumento', {
                            validate: v => validarDocumento(tipoDocumentoSel, v ?? '') ?? true,
                            onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                                const limpio = sanitizarDocumento(tipoDocumentoSel, e.target.value)
                                if (limpio !== e.target.value) {
                                    setValue('nroDocumento', limpio, { shouldValidate: !!errors.nroDocumento })
                                }
                            },
                        })}
                        className={`${campo} font-mono`}
                        placeholder={docCfg.placeholder}
                    />
                    {errors.nroDocumento && (
                        <p className={err}>{errors.nroDocumento.message}</p>
                    )}
                    {huespedPrevio && !errors.nroDocumento && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-emerald-600 mt-1">
                            <IconCheck className="w-3 h-3 flex-shrink-0" />
                            Huésped registrado: {huespedPrevio}
                        </p>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor="fechaEntrada" className={lbl}>Fecha entrada *</label>
                    <input
                        id="fechaEntrada"
                        type="date"
                        min={minFechaEntrada}
                        {...register('fechaEntrada', {
                            required: 'Obligatorio',
                            validate: v => {
                                if (!v) return 'Obligatorio'
                                if (v < minFechaEntrada) {
                                    return habSeleccionada?.estado === 'LIMPIEZA'
                                        ? 'En limpieza: entrada desde mañana'
                                        : 'No puede ser anterior a hoy'
                                }
                                return true
                            },
                        })}
                        className={campo}
                    />
                    {errors.fechaEntrada && (
                        <p className={err}>{errors.fechaEntrada.message}</p>
                    )}
                </div>
                <div>
                    <label htmlFor="horaEntradaAcordada" className={lbl}>
                        Hora entrada
                    </label>
                    <select id="horaEntradaAcordada" {...register('horaEntradaAcordada')} className={campo}>
                        {HORAS.map(h => (
                            <option key={h} value={h}>{h}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor="fechaSalida" className={lbl}>Fecha salida *</label>
                    <input
                        id="fechaSalida"
                        type="date"
                        min={minFechaSalida}
                        {...register('fechaSalida', {
                            required: 'Obligatorio',
                            validate: v => {
                                if (!v) return 'Obligatorio'
                                if (fechaEntradaSel && v <= fechaEntradaSel) {
                                    return 'Debe ser posterior a la entrada'
                                }
                                return true
                            },
                        })}
                        className={campo}
                    />
                    {errors.fechaSalida && (
                        <p className={err}>{errors.fechaSalida.message}</p>
                    )}
                </div>
                <div>
                    <label htmlFor="horaSalidaAcordada" className={lbl}>
                        Hora salida límite
                    </label>
                    <select id="horaSalidaAcordada" {...register('horaSalidaAcordada')} className={campo}>
                        {HORAS.map(h => (
                            <option key={h} value={h}>{h}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="flex items-start gap-2 p-3 bg-amber-50/70 border
                      border-amber-200/70 rounded-lg">
                <IconAlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-amber-700 leading-relaxed">
                    <strong>Política del hotel:</strong> si el huésped permanece después
                    de las 00:00 de su fecha de salida, se cobra automáticamente
                    1 noche adicional completa.
                </p>
            </div>

            <div className="w-1/2">
                <label htmlFor="numHuespedes" className={lbl}>
                    N° huéspedes{habSeleccionada ? ` (máx. ${habSeleccionada.capacidad})` : ''}
                </label>
                <select id="numHuespedes" {...register('numHuespedes')} className={campo}>
                    {Array.from({ length: maxHuespedes }, (_, idx) => idx + 1).map(n => (
                        <option key={n} value={n}>{n}</option>
                    ))}
                </select>
            </div>

            <div>
                <label htmlFor="notas" className={lbl}>Notas</label>
                <textarea
                    id="notas"
                    maxLength={255}
                    {...register('notas')}
                    rows={2}
                    className={campo}
                    placeholder="Peticiones especiales, cama extra, etc."
                />
            </div>

            {resumenEstimado && (
                <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg
                                bg-brand-soft/60 border border-brand/20 text-xs">
                    <span className="text-gray-600">
                        Estimado ({resumenEstimado.noches} noche{resumenEstimado.noches > 1 ? 's' : ''} facturable{resumenEstimado.noches > 1 ? 's' : ''})
                    </span>
                    <span className="font-mono font-semibold text-ink">
                        {formatSoles(resumenEstimado.total)}
                    </span>
                </div>
            )}

            <button
                type="submit"
                disabled={enviando}
                className="t-btn-primary w-full py-2.5"
            >
                {enviando
                    ? <span className="flex items-center justify-center gap-2">
              <span className="w-3.5 h-3.5 border-2 border-white/30
                               border-t-white t-spin animate-spin" />
              Confirmando...
            </span>
                    : 'Confirmar reserva'}
            </button>
        </form>
    )
}
