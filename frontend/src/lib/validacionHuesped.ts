export type TipoDocumento = 'DNI' | 'PASAPORTE' | 'CE'

export interface DocumentoConfig {
    placeholder: string
    maxLength:   number
    inputMode:   'numeric' | 'text'
    regex:       RegExp
    mensaje:     string
}

/**
 * Reglas oficiales en Perú (RENIEC / Migraciones / SUNAT):
 * - DNI: 8 dígitos numéricos exactos.
 * - CE (Carné de Extranjería): 9 a 12 dígitos numéricos.
 * - Pasaporte: 6 a 12 caracteres alfanuméricos en mayúsculas.
 */
export const DOC_CONFIG: Record<TipoDocumento, DocumentoConfig> = {
    DNI: {
        placeholder: '12345678',
        maxLength:   8,
        inputMode:   'numeric',
        regex:       /^\d{8}$/,
        mensaje:     'El DNI debe tener exactamente 8 dígitos numéricos',
    },
    CE: {
        placeholder: '001234567',
        maxLength:   12,
        inputMode:   'numeric',
        regex:       /^\d{9,12}$/,
        mensaje:     'El CE debe tener entre 9 y 12 dígitos numéricos',
    },
    PASAPORTE: {
        placeholder: 'AB1234567',
        maxLength:   12,
        inputMode:   'text',
        regex:       /^[A-Z0-9]{6,12}$/,
        mensaje:     'El pasaporte debe tener entre 6 y 12 caracteres alfanuméricos',
    },
}

const REGEX_NOMBRE = /^[\p{L}]+(?:[\s'-][\p{L}]+)*$/u

/** Elimina números y caracteres no válidos en nombres/apellidos mientras se escribe. */
export function sanitizarNombre(valor: string): string {
    return valor
        .replace(/[^\p{L}\s'-]/gu, '')
        .replace(/^\s+/, '')
        .replace(/\s{2,}/g, ' ')
}

export function validarNombre(valor: string, campo: string): string | null {
    const limpio = valor.trim()
    if (!limpio) return `El ${campo} es obligatorio`
    if (limpio.length < 2) return `El ${campo} debe tener al menos 2 letras`
    if (limpio.length > 100) return `El ${campo} no puede exceder 100 caracteres`
    if (!REGEX_NOMBRE.test(limpio)) {
        return `El ${campo} solo puede contener letras y espacios`
    }
    return null
}

/** Limpia y limita el número de documento según el tipo seleccionado. */
export function sanitizarDocumento(tipo: TipoDocumento, valor: string): string {
    const cfg = DOC_CONFIG[tipo]
    if (tipo === 'PASAPORTE') {
        return valor.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, cfg.maxLength)
    }
    return valor.replace(/\D/g, '').slice(0, cfg.maxLength)
}

export function validarDocumento(tipo: TipoDocumento, valor: string): string | null {
    const cfg = DOC_CONFIG[tipo]
    const limpio = valor.trim().toUpperCase()
    if (!limpio) return 'El número de documento es obligatorio'
    if (!cfg.regex.test(limpio)) return cfg.mensaje
    return null
}

export function sanitizarTelefono(valor: string): string {
    return valor.replace(/[^0-9+\s()-]/g, '').slice(0, 20)
}

export function validarTelefonoOpcional(valor: string): string | null {
    const limpio = valor.trim()
    if (!limpio) return null
    if (!/^[0-9+\s()-]{6,20}$/.test(limpio)) {
        return 'Ingresa un teléfono válido (6 a 20 dígitos)'
    }
    return null
}
