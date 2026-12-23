import { api, type Pagina } from './api'

// ── Tipos ────────────────────────────────────────────────────
export interface ReservaStats {
    total:      number
    activas:    number
    checkin:    number
    canceladas: number
}

export type FiltroFechaReserva = 'ENTRADAS_HOY' | 'SALIDAS_HOY'

export interface ReservaListadoParams {
    page?:        number
    size?:        number
    estados?:     Array<Reserva['estado']>
    filtroFecha?: FiltroFechaReserva
    q?:           string
}

export interface Reserva {
    id:               string
    habitacionId:     number
    habitacionNumero: string
    habitacionEstado?: 'LIBRE' | 'OCUPADA' | 'MANTENIMIENTO' | 'LIMPIEZA'
    tipoHabitacion:   string
    precioNoche:      number
    nombreHuesped:    string
    apellidoHuesped:  string
    nroDocumento:     string
    telefonoHuesped:  string | null
    fechaEntrada:     string
    fechaSalida:      string
    numHuespedes:     number
    estado:           'PENDIENTE' | 'CONFIRMADA' | 'CHECKIN' | 'CHECKOUT' | 'CANCELADA'
    notas:            string | null
    createdAt:        string

    horaEntradaAcordada: string | null
    horaSalidaAcordada:  string | null
    checkinReal:         string | null
    checkoutReal:        string | null
    horasExtra:          number
    cargoHorasExtra:     number

    noches:         number
    totalEstancia:  number
    totalConsumo:   number
    totalPagado:    number
    saldoPendiente: number
}

export interface NuevaReservaForm {
    habitacionId:        number
    nombreHuesped:       string
    apellidoHuesped:     string
    tipoDocumento:       string
    nroDocumento:        string
    telefonoHuesped?:    string
    fechaEntrada:        string
    fechaSalida:         string
    horaEntradaAcordada: string
    horaSalidaAcordada:  string
    numHuespedes:        number
    notas?:              string
    checkInInmediato?:   boolean
}

export interface ExtenderReservaPayload {
    nuevaFechaSalida: string
    nuevaHoraSalida?: string
}

export interface CambiarHabitacionPayload {
    nuevaHabitacionId: number
    actualizarTarifa:  boolean
}

// ── Servicio ─────────────────────────────────────────────────
export const reservaService = {
    listarActivas: () =>
        api.get<Reserva[]>('/reservas/activas').then(r => r.data),

    listarPaginado: (params: ReservaListadoParams = {}) =>
        api.get<Pagina<Reserva>>('/reservas', {
            params: {
                page:        params.page ?? 0,
                size:        params.size ?? 20,
                estados:     params.estados?.join(','),
                filtroFecha: params.filtroFecha || undefined,
                q:           params.q?.trim() || undefined,
            },
        }).then(r => r.data),

    estadisticas: () =>
        api.get<ReservaStats>('/reservas/stats').then(r => r.data),

    crear: (data: NuevaReservaForm, idempotencyKey?: string) => {
        const key = idempotencyKey ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : undefined)
        return api.post<Reserva>('/reservas', data, {
            headers: key ? { 'Idempotency-Key': key } : undefined,
        }).then(r => r.data)
    },

    checkIn: (id: string) =>
        api.patch<Reserva>(`/reservas/${id}/checkin`).then(r => r.data),

    checkOut: (id: string) =>
        api.patch<Reserva>(`/reservas/${id}/checkout`).then(r => r.data),

    extender: (id: string, data: ExtenderReservaPayload) =>
        api.patch<Reserva>(`/reservas/${id}/extender`, data).then(r => r.data),

    cambiarHabitacion: (id: string, data: CambiarHabitacionPayload) =>
        api.patch<Reserva>(`/reservas/${id}/cambiar-habitacion`, data).then(r => r.data),

    cancelar: (id: string) =>
        api.patch<Reserva>(`/reservas/${id}/cancelar`).then(r => r.data),
}
