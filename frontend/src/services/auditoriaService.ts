import { api, type Pagina } from './api'

export type AuditoriaCategoria = '' | 'SEGURIDAD' | 'CAJA' | 'CANCELACIONES'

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
    page?:      number
    size?:      number
    entidad?:   string
    accion?:    string
    categoria?: AuditoriaCategoria
    q?:         string
    desde?:     string
    hasta?:     string
}

export const auditoriaService = {
    listar: (params: AuditoriaParams = {}) =>
        api.get<Pagina<AuditoriaRegistro>>('/auditorias', {
            params: {
                page:      params.page ?? 0,
                size:      params.size ?? 20,
                entidad:   params.entidad || undefined,
                accion:    params.accion || undefined,
                categoria: params.categoria || undefined,
                q:         params.q?.trim() || undefined,
                desde:     params.desde || undefined,
                hasta:     params.hasta || undefined,
            },
        }).then(r => r.data),
}
