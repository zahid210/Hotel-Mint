import { api } from './api'

export interface TipoHabitacionItem {
    id:                number
    nombre:            string
    capacidad:         number
    precioBase:        number
    descripcion:       string | null
    totalHabitaciones: number
}

export interface TipoHabitacionForm {
    nombre:      string
    capacidad:   number
    precioBase:  number
    descripcion: string | null
}

export const tipoHabitacionService = {
    listar: () =>
        api.get<TipoHabitacionItem[]>('/tipos-habitacion').then(r => r.data),
    crear: (data: TipoHabitacionForm) =>
        api.post<TipoHabitacionItem>('/tipos-habitacion', data).then(r => r.data),
    actualizar: (id: number, data: TipoHabitacionForm) =>
        api.put<TipoHabitacionItem>(`/tipos-habitacion/${id}`, data).then(r => r.data),
    eliminar: (id: number) =>
        api.delete(`/tipos-habitacion/${id}`),
}
