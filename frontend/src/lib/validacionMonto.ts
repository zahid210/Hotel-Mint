/**
 * Validación exacta de montos/tarifas en soles (PEN) sin falsos rechazos
 * por precisión binaria IEEE-754 (p. ej. 1.15 * 100 = 114.99999999999999).
 */

const MAX_MONTO = 99_999_999.99
const REGEX_MONTO = /^\d+(?:\.\d{1,2})?$/

export interface ResultadoMonto {
    valor: number | null
    error?: string
}

export function validarMontoObligatorio(raw: string, etiqueta = 'El monto'): ResultadoMonto {
    const limpio = raw.trim().replace(',', '.')
    if (!limpio) {
        return { valor: null, error: `${etiqueta} es obligatorio` }
    }
    if (!REGEX_MONTO.test(limpio)) {
        if (/^-/.test(limpio)) {
            return { valor: null, error: `${etiqueta} debe ser mayor a 0` }
        }
        if (/^\d+\.\d{3,}$/.test(limpio)) {
            return { valor: null, error: `${etiqueta} debe tener como máximo 2 decimales` }
        }
        return { valor: null, error: `${etiqueta} no tiene un formato numérico válido` }
    }
    const num = Number(limpio)
    if (!Number.isFinite(num) || num <= 0) {
        return { valor: null, error: `${etiqueta} debe ser mayor a 0` }
    }
    if (num > MAX_MONTO) {
        return { valor: null, error: `${etiqueta} excede el máximo permitido` }
    }
    return { valor: num }
}

export function validarMontoOpcional(raw: string, etiqueta = 'La tarifa'): ResultadoMonto {
    if (!raw.trim()) return { valor: null }
    return validarMontoObligatorio(raw, etiqueta)
}
