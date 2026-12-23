import { api } from './api'
import type { TipoDocumento } from '@/lib/validacionHuesped'

export interface HuespedResumen {
    id:            string
    nombre:        string
    apellido:      string
    tipoDocumento: TipoDocumento
    nroDocumento:  string
    telefono:      string | null
}

export const huespedService = {
    buscarPorDocumento: async (
        tipoDocumento: TipoDocumento,
        nroDocumento: string
    ): Promise<HuespedResumen | null> => {
        const res = await api.get<HuespedResumen | ''>('/huespedes/buscar', {
            params: { tipoDocumento, nroDocumento },
        })
        if (res.status === 204 || !res.data || typeof res.data !== 'object') {
            return null
        }
        return res.data
    },
}
