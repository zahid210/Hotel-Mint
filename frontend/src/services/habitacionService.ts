import { api } from './api'

export type EstadoHabitacion = 'LIBRE' | 'OCUPADA' | 'MANTENIMIENTO' | 'LIMPIEZA'
export type TipoHabitacion   = 'SIMPLE' | 'DOBLE' | 'SUITE' | 'FAMILIAR'
export type PrioridadLimpieza = 'URGENTE' | 'ALTA' | 'NORMAL' | 'NINGUNA'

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
    cambiarEstado: (id: number, estado: EstadoHabitacion | string) =>
        api.patch<Habitacion>(`/habitaciones/${id}/estado`, undefined, { params: { estado } }).then(r => r.data),
}
