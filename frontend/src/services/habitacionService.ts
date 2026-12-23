import { api } from './api'

export type EstadoHabitacion  = 'LIBRE' | 'OCUPADA' | 'MANTENIMIENTO' | 'LIMPIEZA'
export type TipoHabitacion    = string
export type PrioridadLimpieza = 'URGENTE' | 'ALTA' | 'NORMAL' | 'NINGUNA'

export interface Habitacion {
    id:                  number
    numero:              string
    piso:                number
    tipoHabitacionId:    number
    tipo:                TipoHabitacion
    capacidad:           number
    precioNoche:         number
    precioBaseTipo:      number
    precioPersonalizado: number | null
    estado:              EstadoHabitacion
    descripcion:         string | null
    notaMantenimiento?:  string | null
}

export interface HabitacionForm {
    numero:              string
    piso:                number
    tipoHabitacionId:    number
    precioPersonalizado: number | null
    descripcion:         string | null
}

export interface HabitacionLoteForm {
    piso:                number
    prefijo:             string
    numeroInicial:       number
    cantidad:            number
    tipoHabitacionId:    number
    precioPersonalizado: number | null
    descripcion:         string | null
}

export interface HabitacionOperacion {
    id:                      number
    numero:                  string
    piso:                    number
    tipo:                    TipoHabitacion
    capacidad:               number
    estado:                  EstadoHabitacion
    descripcion:             string | null
    notaMantenimiento?:      string | null
    proximaEntrada:          string | null
    horaProximaEntrada:      string | null
    huespedesProximaEntrada?: number | null
    entradaHoy:              boolean
    salidaHoy:               boolean
    excedida:                boolean
    horaSalidaPrevista:      string | null
    prioridad:               PrioridadLimpieza
}

export const habitacionService = {
    listarTodas: () => api.get<Habitacion[]>('/habitaciones').then(r => r.data),
    listarOperacion: () => api.get<HabitacionOperacion[]>('/habitaciones/operacion').then(r => r.data),
    crear: (data: HabitacionForm) =>
        api.post<Habitacion>('/habitaciones', data).then(r => r.data),
    crearEnLote: (data: HabitacionLoteForm) =>
        api.post<Habitacion[]>('/habitaciones/lote', data).then(r => r.data),
    actualizar: (id: number, data: HabitacionForm) =>
        api.put<Habitacion>(`/habitaciones/${id}`, data).then(r => r.data),
    eliminar: (id: number) =>
        api.delete(`/habitaciones/${id}`),
    cambiarEstado: (id: number, estado: EstadoHabitacion | string, motivo?: string) =>
        api.patch<Habitacion>(`/habitaciones/${id}/estado`, undefined, {
            params: { estado, motivo: motivo?.trim() || undefined },
        }).then(r => r.data),
}
