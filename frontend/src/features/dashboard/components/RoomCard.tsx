import { memo } from 'react'
import { ESTADO_HAB_CFG } from '@/lib/estadoHabitacion'
import { HabitacionConReserva } from '../hooks/useDashboard'
import { IconCheck, IconAlertTriangle } from '@/components/Icons'

interface Props {
    habitacion:     HabitacionConReserva
    seleccionada:   boolean
    hoy:            string
    onClick:        (id: number) => void
    onMarcarLista?: (id: number) => void
    puedeReservarLibre?: boolean
}

export const RoomCard = memo(function RoomCard({
    habitacion, seleccionada, hoy, onClick, onMarcarLista, puedeReservarLibre = false,
}: Props) {
    const cfg = ESTADO_HAB_CFG[habitacion.estado] ?? ESTADO_HAB_CFG.LIBRE
    const res = habitacion.reservaActiva

    const pendienteCheckIn =
        habitacion.estado === 'LIBRE' &&
        res?.estado === 'CONFIRMADA' &&
        res.fechaEntrada === hoy

    const saleHoy =
        habitacion.estado === 'OCUPADA' &&
        res?.fechaSalida === hoy &&
        !habitacion.excedida

    const esLibreParaReservar = !res && habitacion.estado === 'LIBRE' && puedeReservarLibre
    const esClickable = !!res || esLibreParaReservar
    const esAccionLista =
        habitacion.estado === 'LIMPIEZA' && !!onMarcarLista

    const bgFinal     = habitacion.excedida ? 'bg-amber-50/80'   : cfg.bg
    const dotFinal    = habitacion.excedida ? 'bg-amber-500'     : cfg.dot
    const textFinal   = habitacion.excedida ? 'text-amber-700'   : cfg.text
    const labelFinal  = habitacion.excedida ? 'Excedida'         : cfg.label

    const bordeEstado = habitacion.excedida
        ? 'border-amber-300/60'
        : saleHoy
            ? 'border-orange-300/60'
            : pendienteCheckIn
                ? 'border-violet-300/60'
                : cfg.border

    const estilos = [
        'relative border p-3.5 rounded-xl select-none text-left overflow-hidden',
        'transition-[border-color,box-shadow,transform] duration-200 ease-out',
        bgFinal,
        'shadow-card',
        bordeEstado,
        seleccionada
            ? 'ring-2 ring-apple/30 shadow-soft'
            : '',
        esClickable
            ? 'cursor-pointer hover:shadow-soft active:scale-[0.99]'
            : 'cursor-default',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
    ].join(' ')

    const contenido = (
        <>
            {habitacion.excedida && (
                <div className="absolute top-0 inset-x-0 h-[3px] bg-amber-400" />
            )}
            {!habitacion.excedida && saleHoy && (
                <div className="absolute top-0 inset-x-0 h-[3px] bg-orange-400" />
            )}
            {!habitacion.excedida && pendienteCheckIn && (
                <div className="absolute top-0 inset-x-0 h-[3px] bg-violet-400" />
            )}

            {seleccionada && (
                <span className="absolute top-2 right-2 w-2 h-2 t-dot bg-apple animate-pulse" />
            )}

            <div className="font-semibold text-[15px] leading-none text-ink tracking-tight">
                {habitacion.numero}
            </div>

            <div className="text-[11px] text-gray-400 mt-1 leading-none truncate">
                {habitacion.tipo} · S/{habitacion.precioNoche}
            </div>

            <div className={`inline-flex items-start gap-1.5 mt-2
                        text-[11px] font-medium leading-tight ${textFinal}`}>
                <span className={`w-1.5 h-1.5 t-dot flex-shrink-0 mt-0.5 ${dotFinal}`} />
                <span className="break-words">
                    {pendienteCheckIn && !habitacion.excedida
                        ? 'Entrada hoy'
                        : labelFinal}
                </span>
            </div>

            {res && (
                <div className="mt-1.5 text-[11px] text-gray-500 truncate leading-tight">
                    {res.nombreHuesped} {res.apellidoHuesped}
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
                    Sale hoy
                </div>
            )}
            {habitacion.estado === 'MANTENIMIENTO' && habitacion.notaMantenimiento && (
                <div
                    title={habitacion.notaMantenimiento}
                    className="mt-1 text-[10px] text-amber-700 truncate"
                >
                    {habitacion.notaMantenimiento}
                </div>
            )}

            {esAccionLista && (
                <button
                    type="button"
                    onClick={e => {
                        e.stopPropagation()
                        onMarcarLista(habitacion.id)
                    }}
                    className="mt-2.5 w-full py-1.5 inline-flex items-center justify-center gap-1
                     text-[11px] font-medium text-brand
                     border border-brand/25 rounded-md bg-white
                     hover:bg-brand-soft active:scale-[0.98] transition-[background-color,transform] duration-200 ease-out
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
                >
                    <IconCheck className="w-3 h-3" />
                    Lista
                </button>
            )}
        </>
    )

    if (esAccionLista && !esClickable) {
        return <div className={estilos}>{contenido}</div>
    }

    if (esAccionLista && esClickable) {
        return (
            <div
                role="button"
                tabIndex={0}
                onClick={() => onClick(habitacion.id)}
                onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onClick(habitacion.id)
                    }
                }}
                aria-label={`Habitación ${habitacion.numero} ${labelFinal}`}
                className={estilos}
            >
                {contenido}
            </div>
        )
    }

    return (
        <button
            type="button"
            onClick={() => onClick(habitacion.id)}
            disabled={!esClickable}
            title={esLibreParaReservar ? `Reservar o dar entrada en hab. ${habitacion.numero}` : undefined}
            aria-label={
                esLibreParaReservar
                    ? `Habitación ${habitacion.numero} libre — clic para reservar`
                    : `Habitación ${habitacion.numero} ${labelFinal}`
            }
            className={estilos}
        >
            {contenido}
        </button>
    )
})
