import { api, type Pagina } from './api'

export interface AuditoriaRegistro {
    id:        number
    actor:     string
    accion:    string
    entidad:   string
    entidadId: string | null
    detalles:  string | null
    ip:        string | null
    createdAt: string
}

export interface AuditoriaParams {
    page?:    number
    size?:    number
    entidad?: string
    accion?:  string
    q?:       string
}

export const auditoriaService = {
    listar: (params: AuditoriaParams = {}) =>
        api.get<Pagina<AuditoriaRegistro>>('/auditorias', {
            params: {
                page:    params.page ?? 0,
                size:    params.size ?? 20,
                entidad: params.entidad || undefined,
                accion:  params.accion || undefined,
                q:       params.q?.trim() || undefined,
            },
        }).then(r => r.data),
}
