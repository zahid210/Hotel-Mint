import { api } from './api'

export type EstadoHabitacion = 'LIBRE' | 'OCUPADA' | 'MANTENIMIENTO' | 'LIMPIEZA'
export type TipoHabitacion   = 'SIMPLE' | 'DOBLE' | 'SUITE' | 'FAMILIAR'
export type PrioridadLimpieza = 'URGENTE' | 'ALTA' | 'NORMAL' | 'NINGUNA'

export const TIPOS_HABITACION: readonly TipoHabitacion[] = [
    'SIMPLE', 'DOBLE', 'FAMILIAR', 'SUITE',
] as const

export interface Habitacion {
    id: number
    numero: string
    piso: number
    tipo: TipoHabitacion
    capacidad: number
    precioNoche: number
    estado: EstadoHabitacion
    descripcion: string | null
}

export interface HabitacionForm {
    numero: string
    piso: number
    tipo: TipoHabitacion
    capacidad: number
    precioNoche: number
    descripcion: string | null
}

export interface HabitacionOperacion {
    id: number
    numero: string
    piso: number
    tipo: TipoHabitacion
    capacidad: number
    estado: EstadoHabitacion
    descripcion: string | null
    proximaEntrada: string | null
    horaProximaEntrada: string | null
    entradaHoy: boolean
    salidaHoy: boolean
    excedida: boolean
    horaSalidaPrevista: string | null
    prioridad: PrioridadLimpieza
}

export const habitacionService = {
    listarTodas: () => api.get<Habitacion[]>('/habitaciones').then(r => r.data),
    listarOperacion: () => api.get<HabitacionOperacion[]>('/habitaciones/operacion').then(r => r.data),
    crear: (data: HabitacionForm) =>
        api.post<Habitacion>('/habitaciones', data).then(r => r.data),
    actualizar: (id: number, data: HabitacionForm) =>
        api.put<Habitacion>(`/habitaciones/${id}`, data).then(r => r.data),
    eliminar: (id: number) =>
        api.delete(`/habitaciones/${id}`),
    cambiarEstado: (id: number, estado: EstadoHabitacion | string) =>
        api.patch<Habitacion>(`/habitaciones/${id}/estado`, undefined, { params: { estado } }).then(r => r.data),
}
