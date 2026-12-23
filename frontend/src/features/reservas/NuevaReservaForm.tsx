import { useState, useEffect, useMemo, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import {
    DOC_CONFIG,
    sanitizarNombre,
    validarNombre,
    sanitizarDocumento,
    validarDocumento,
    sanitizarTelefono,
    validarTelefonoOpcional,
    type TipoDocumento,
} from '@/lib/validacionHuesped'
import { getServerTime } from '@/services/api'
import { formatSoles } from '@/lib/format'
import { huespedService } from '@/services/huespedService'
import { reservaService, type NuevaReservaForm as FormData, type Reserva } from '@/services/reservaService'
import { habitacionService, Habitacion } from '@/services/habitacionService'
import { IconAlertTriangle, IconCheck } from '@/components/Icons'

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

interface Props {
    habitacionInicialId?: number | null
    walkInInicial?: boolean
    onSuccess: (reserva?: Reserva) => void
}

export function NuevaReservaForm({ habitacionInicialId = null, walkInInicial = false, onSuccess }: Props) {
    const [disponibles,   setDisponibles]   = useState<Habitacion[]>([])
    const [cargandoHabs,  setCargandoHabs]  = useState(true)
    const [enviando,      setEnviando]      = useState(false)
    const [errorGlobal,   setErrorGlobal]   = useState<string | null>(null)
    const [huespedPrevio, setHuespedPrevio] = useState<string | null>(null)
    const [hoy,           setHoy]           = useState<string>(
        () => new Date().toISOString().split('T')[0]
    )

    const idempotencyKeyRef = useRef<string>(nuevaClaveIdempotencia())
    const fechasInicializadasRef = useRef(false)

    const {
        register, handleSubmit, watch, setValue, getValues, trigger,
        formState: { errors },
    } = useForm<FormData>({
        defaultValues: {
            habitacionId:        habitacionInicialId ?? undefined,
            numHuespedes:        1,
            tipoDocumento:       'DNI',
            telefonoHuesped:     '',
            fechaEntrada:        new Date().toISOString().split('T')[0],
            fechaSalida:         sumarDiasIso(new Date().toISOString().split('T')[0], 1),
            horaEntradaAcordada: '15:00',
            horaSalidaAcordada:  '12:00',
            checkInInmediato:    walkInInicial,
        },
    })

    const habitacionIdSel   = watch('habitacionId')
    const tipoDocumentoSel  = (watch('tipoDocumento') || 'DNI') as TipoDocumento
    const nroDocumentoSel   = watch('nroDocumento') ?? ''
    const fechaEntradaSel   = watch('fechaEntrada')
    const fechaSalidaSel    = watch('fechaSalida')
    const horaEntradaSel    = watch('horaEntradaAcordada') || '15:00'
    const horaSalidaSel     = watch('horaSalidaAcordada') || '12:00'
    const numHuespedesSel   = watch('numHuespedes')
    const checkInInmediato  = Boolean(watch('checkInInmediato'))
    const docCfg            = DOC_CONFIG[tipoDocumentoSel] ?? DOC_CONFIG.DNI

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
                const filtradas = todas.filter(h => h.estado !== 'MANTENIMIENTO')
                setDisponibles(filtradas)
                setHoy(tiempo.fecha)
                if (!fechasInicializadasRef.current) {
                    fechasInicializadasRef.current = true
                    const habIni = habitacionInicialId
                        ? filtradas.find(h => h.id === habitacionInicialId)
                        : null
                    const entradaDefault = habIni?.estado === 'LIMPIEZA'
                        ? sumarDiasIso(tiempo.fecha, 1)
                        : tiempo.fecha
                    setValue('fechaEntrada', entradaDefault)
                    setValue('fechaSalida', sumarDiasIso(entradaDefault, 1))
                    if (habIni) {
                        setValue('habitacionId', habIni.id)
                    }
                }
            })
            .catch(e => {
                if (!activo || esSesionExpirada(e)) return
                setErrorGlobal(e instanceof Error ? e.message : 'Error de conexión')
            })
            .finally(() => { if (activo) setCargandoHabs(false) })
        return () => { activo = false }
    }, [habitacionInicialId, setValue])

    const habSeleccionada = useMemo(
        () => disponibles.find(h => h.id === Number(habitacionIdSel)) ?? null,
        [disponibles, habitacionIdSel]
    )

    const puedeCheckInInmediato =
        habSeleccionada?.estado === 'LIBRE' && fechaEntradaSel === hoy

    useEffect(() => {
        if (!puedeCheckInInmediato && checkInInmediato) {
            setValue('checkInInmediato', false)
        }
    }, [puedeCheckInInmediato, checkInInmediato, setValue])

    const maxHuespedes = Math.min(Math.max(habSeleccionada?.capacidad ?? 10, 1), 10)
    const minFechaEntrada = habSeleccionada?.estado === 'LIMPIEZA'
        ? sumarDiasIso(hoy, 1)
        : hoy
    const minFechaSalida = fechaEntradaSel
        ? sumarDiasIso(fechaEntradaSel, 1)
        : sumarDiasIso(minFechaEntrada, 1)

    // Si el usuario cambia fechaEntrada >= fechaSalida, ajusta fechaSalida automáticamente a entrada + 1 día
    useEffect(() => {
        if (fechaEntradaSel && (!fechaSalidaSel || fechaSalidaSel <= fechaEntradaSel)) {
            setValue('fechaSalida', sumarDiasIso(fechaEntradaSel, 1))
        }
    }, [fechaEntradaSel, fechaSalidaSel, setValue])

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

    // Autocompletado de huésped recurrente (nombre, apellido y teléfono)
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
                        if (encontrado.telefono && !getValues('telefonoHuesped')) {
                            setValue('telefonoHuesped', encontrado.telefono)
                        }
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
    }, [tipoDocumentoSel, nroDocumentoSel, setValue, getValues])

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
        const telLimpio = (data.telefonoHuesped ?? '').trim()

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
            const creada = await reservaService.crear({
                ...data,
                nombreHuesped: nombreLimpio,
                apellidoHuesped: apellidoLimpio,
                nroDocumento: docLimpio,
                telefonoHuesped: telLimpio || undefined,
                notas: data.notas?.trim() ?? '',
                habitacionId: Number(data.habitacionId),
                numHuespedes: Number(data.numHuespedes),
                horaEntradaAcordada: data.horaEntradaAcordada || '15:00',
                horaSalidaAcordada:  data.horaSalidaAcordada  || '12:00',
                checkInInmediato:    puedeCheckInInmediato && Boolean(data.checkInInmediato),
            }, idempotencyKeyRef.current)
            idempotencyKeyRef.current = nuevaClaveIdempotencia()
            onSuccess(creada)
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
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">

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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label htmlFor="tipoDocumento" className={lbl}>Tipo doc.</label>
                    <select id="tipoDocumento" {...register('tipoDocumento')} className={campo}>
                        <option value="DNI">DNI</option>
                        <option value="CE">CE</option>
                        <option value="PASAPORTE">Pasaporte</option>
                    </select>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label htmlFor="telefonoHuesped" className={lbl}>Teléfono / WhatsApp</label>
                    <input
                        id="telefonoHuesped"
                        type="tel"
                        inputMode="tel"
                        maxLength={20}
                        autoComplete="off"
                        {...register('telefonoHuesped', {
                            validate: v => validarTelefonoOpcional(v ?? '') ?? true,
                            onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                                const limpio = sanitizarTelefono(e.target.value)
                                if (limpio !== e.target.value) {
                                    setValue('telefonoHuesped', limpio, { shouldValidate: !!errors.telefonoHuesped })
                                }
                            },
                        })}
                        className={`${campo} font-mono`}
                        placeholder="999 999 999"
                    />
                    {errors.telefonoHuesped && (
                        <p className={err}>{errors.telefonoHuesped.message}</p>
                    )}
                </div>
                <div>
                    <label htmlFor="numHuespedes" className={lbl}>
                        N° huéspedes{habSeleccionada ? ` (máx. ${habSeleccionada.capacidad})` : ''}
                    </label>
                    <select id="numHuespedes" {...register('numHuespedes')} className={campo}>
                        {Array.from({ length: maxHuespedes }, (_, idx) => idx + 1).map(n => (
                            <option key={n} value={n}>{n}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

            {puedeCheckInInmediato && (
                <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-emerald-200/80 bg-emerald-50/50 cursor-pointer">
                    <input
                        type="checkbox"
                        {...register('checkInInmediato')}
                        className="w-4 h-4 accent-emerald-600"
                    />
                    <span className="text-[12px] font-medium text-emerald-800">
                        Registrar entrada ahora (check-in inmediato)
                    </span>
                </label>
            )}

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
                    : (puedeCheckInInmediato && checkInInmediato
                        ? 'Confirmar y dar entrada'
                        : 'Confirmar reserva')}
            </button>
        </form>
    )
}
