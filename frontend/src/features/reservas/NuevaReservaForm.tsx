import { useState, useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { esSesionExpirada } from '@/lib/esErrorSesion'
import { reservaService, NuevaReservaForm as FormData } from '@/services/reservaService'
import { habitacionService, Habitacion } from '@/services/habitacionService'

// ── Opciones de horas en formato HH:00 ───────────────────────
// Genera ["00:00", "01:00", ... "23:00"]
const HORAS = Array.from({ length: 24 }, (_, i) =>
    `${String(i).padStart(2, '0')}:00`
)

interface Props { onSuccess: () => void }

export function NuevaReservaForm({ onSuccess }: Props) {
    const [disponibles,  setDisponibles]  = useState<Habitacion[]>([])
    const [cargandoHabs, setCargandoHabs] = useState(true)
    const [enviando,     setEnviando]     = useState(false)
    const [errorGlobal,  setErrorGlobal]  = useState<string | null>(null)

    const {
        register, handleSubmit,
        formState: { errors },
    } = useForm<FormData>({
        defaultValues: {
            numHuespedes:        1,
            tipoDocumento:       'DNI',
            // Defaults del hotel — el recepcionista puede cambiarlos
            horaEntradaAcordada: '15:00',
            horaSalidaAcordada:  '12:00',
        },
    })

    // ── Carga habitaciones disponibles ───────────────────────
    useEffect(() => {
        let activo = true
        habitacionService.listarTodas()
            .then(todas => {
                if (!activo) return
                setDisponibles(
                    todas.filter(h => h.estado !== 'MANTENIMIENTO')
                )
            })
            .catch(e => {
                if (!activo || esSesionExpirada(e)) return
                setErrorGlobal(e instanceof Error ? e.message : 'Error de conexión')
            })
            .finally(() => { if (activo) setCargandoHabs(false) })
        return () => { activo = false }
    }, [])

    // Agrupar una sola vez por render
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

    // ── Submit ────────────────────────────────────────────────
    const onSubmit = async (data: FormData) => {
        if (data.fechaEntrada && data.fechaSalida && data.fechaSalida <= data.fechaEntrada) {
            setErrorGlobal('La fecha de salida debe ser posterior a la fecha de entrada.')
            return
        }
        const habSel = disponibles.find(h => h.id === Number(data.habitacionId))
        if (habSel && Number(data.numHuespedes) > habSel.capacidad) {
            setErrorGlobal(`La habitación ${habSel.numero} admite máximo ${habSel.capacidad} huéspedes.`)
            return
        }

        setEnviando(true)
        setErrorGlobal(null)
        try {
            await reservaService.crear({
                ...data,
                habitacionId: Number(data.habitacionId),
                numHuespedes: Number(data.numHuespedes),
                // Enviar solo la parte HH:mm — el backend parsea como LocalTime
                horaEntradaAcordada: data.horaEntradaAcordada || '15:00',
                horaSalidaAcordada:  data.horaSalidaAcordada  || '12:00',
            })
            onSuccess()
        } catch (e: unknown) { // <-- CAMBIA 'any' por 'unknown'
            setErrorGlobal(e instanceof Error ? e.message : 'Error desconocido')
        } finally {
            setEnviando(false)
        }
    }

    // ── Estilos reutilizables ─────────────────────────────────
    const campo = 't-input'
    const lbl   = 't-label'
    const err   = 'text-[11px] text-red-500 mt-1.5'

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">

            {/* Error global */}
            {errorGlobal && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl
                        text-red-700 text-[12px] flex gap-2">
                    <span className="flex-shrink-0">⚠</span>
                    <span>{errorGlobal}</span>
                </div>
            )}

            {/* ── Habitación ─────────────────────────────────────── */}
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
                                            Hab. {h.numero} — {h.tipo} — S/{h.precioNoche}/noche
                                        </option>
                                    ))}
                                </optgroup>
                            )}

                            {enLimpieza.length > 0 && (
                                <optgroup label="─ En limpieza (entrada a partir de mañana)">
                                    {enLimpieza.map(h => (
                                        <option key={h.id} value={h.id}>
                                            Hab. {h.numero} — {h.tipo} — S/{h.precioNoche}/noche
                                        </option>
                                    ))}
                                </optgroup>
                            )}

                            {ocupadas.length > 0 && (
                                <optgroup label="─ Ocupadas hoy (para fechas futuras)">
                                    {ocupadas.map(h => (
                                        <option key={h.id} value={h.id}>
                                            Hab. {h.numero} — {h.tipo} — S/{h.precioNoche}/noche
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

            {/* ── Nombre + Apellido ──────────────────────────────── */}
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor="nombreHuesped" className={lbl}>Nombre *</label>
                    <input
                        id="nombreHuesped"
                        {...register('nombreHuesped', { required: 'Obligatorio' })}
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
                        {...register('apellidoHuesped', { required: 'Obligatorio' })}
                        className={campo} placeholder="García"
                    />
                    {errors.apellidoHuesped && (
                        <p className={err}>{errors.apellidoHuesped.message}</p>
                    )}
                </div>
            </div>

            {/* ── Documento ──────────────────────────────────────── */}
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor="tipoDocumento" className={lbl}>Tipo doc.</label>
                    <select id="tipoDocumento" {...register('tipoDocumento')} className={campo}>
                        <option value="DNI">DNI</option>
                        <option value="PASAPORTE">Pasaporte</option>
                        <option value="CE">CE</option>
                    </select>
                    {errors.tipoDocumento && (
                        <p className={err}>{errors.tipoDocumento.message}</p>
                    )}
                </div>
                <div>
                    <label htmlFor="nroDocumento" className={lbl}>N° Documento *</label>
                    <input
                        id="nroDocumento"
                        {...register('nroDocumento', { required: 'Obligatorio' })}
                        className={campo} placeholder="12345678"
                    />
                    {errors.nroDocumento && (
                        <p className={err}>{errors.nroDocumento.message}</p>
                    )}
                </div>
            </div>

            {/* ── Fecha entrada + hora de entrada ────────────────── */}
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor="fechaEntrada" className={lbl}>Fecha entrada *</label>
                    <input
                        id="fechaEntrada"
                        type="date"
                        {...register('fechaEntrada', { required: 'Obligatorio' })}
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

            {/* ── Fecha salida + hora límite ──────────────────────── */}
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor="fechaSalida" className={lbl}>Fecha salida *</label>
                    <input
                        id="fechaSalida"
                        type="date"
                        {...register('fechaSalida', { required: 'Obligatorio' })}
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

            {/* ── Aviso de política de medianoche ────────────────── */}
            <div className="flex items-start gap-2 p-3 bg-amber-50/70 border
                      border-amber-200/70 rounded-xl">
                <span className="text-amber-500 flex-shrink-0 mt-0.5 text-xs">⚠</span>
                <p className="text-xs text-amber-700 leading-relaxed">
                    <strong>Política del hotel:</strong> si el huésped permanece después
                    de las 00:00 de su fecha de salida, se cobra automáticamente
                    1 noche adicional completa.
                </p>
            </div>

            {/* ── N° huéspedes ───────────────────────────────────── */}
            <div className="w-1/2">
                <label htmlFor="numHuespedes" className={lbl}>N° huéspedes</label>
                <select id="numHuespedes" {...register('numHuespedes')} className={campo}>
                    {[1, 2, 3, 4, 5, 6].map(n => (
                        <option key={n} value={n}>{n}</option>
                    ))}
                </select>
            </div>

            {/* ── Notas ──────────────────────────────────────────── */}
            <div>
                <label htmlFor="notas" className={lbl}>Notas</label>
                <textarea
                    id="notas"
                    {...register('notas')}
                    rows={2}
                    className={campo}
                    placeholder="Peticiones especiales, cama extra, etc."
                />
            </div>

            {/* ── Submit ─────────────────────────────────────────── */}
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