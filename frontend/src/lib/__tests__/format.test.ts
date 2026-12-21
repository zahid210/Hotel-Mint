import { describe, it, expect } from 'vitest'
import { formatFecha, formatFechaHora, formatSoles, capitalizar, normalizarTexto } from '../format'

describe('format helpers', () => {
    it('formatea soles siempre con exactamente 2 decimales', () => {
        expect(formatSoles(100)).toContain('100.00')
        expect(formatSoles(123.456)).toContain('123.46')
    })

    it('maneja fechas vacías o inválidas sin romper', () => {
        expect(formatFecha('')).toBe('—')
        expect(formatFecha(null)).toBe('—')
        expect(formatFecha('2026-03-16')).toContain('2026')
    })

    it('formatea fecha y hora para históricos de pedidos/auditoría', () => {
        const res = formatFechaHora('2026-03-16T14:05:00')
        expect(res).toContain('14:05')
        expect(formatFechaHora(null)).toBe('—')
    })

    it('capitaliza textos correctamente', () => {
        expect(capitalizar('ADMIN')).toBe('Admin')
        expect(capitalizar('')).toBe('')
    })

    it('normaliza textos ignorando tildes y mayúsculas', () => {
        expect(normalizarTexto('Café Instantáneo')).toBe('cafe instantaneo')
        expect(normalizarTexto('MANÍ CONFITADO')).toBe('mani confitado')
        expect(normalizarTexto('Guaraná')).toBe('guarana')
        expect(normalizarTexto(null)).toBe('')
    })
})
