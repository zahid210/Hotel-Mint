import { describe, it, expect } from 'vitest'
import { construirCsv, escaparCeldaCsv } from '../exportCsv'

describe('exportCsv (UTF-8 BOM, escape y protección contra formula injection)', () => {
    it('escapa comas, comillas dobles y saltos de línea según RFC 4180', () => {
        expect(escaparCeldaCsv('Hotel Mint')).toBe('Hotel Mint')
        expect(escaparCeldaCsv('Hab. 101, Piso 1')).toBe('"Hab. 101, Piso 1"')
        expect(escaparCeldaCsv('Nota "VIP"')).toBe('"Nota ""VIP"""')
        expect(escaparCeldaCsv(null)).toBe('')
    })

    it('neutraliza fórmulas peligrosas al inicio de celda (=, +, -, @)', () => {
        expect(escaparCeldaCsv('=CMD()')).toBe("'=CMD()")
        expect(escaparCeldaCsv('+1234')).toBe("'+1234")
        expect(escaparCeldaCsv('-100')).toBe("'-100")
        expect(escaparCeldaCsv('@SUM(A1)')).toBe("'@SUM(A1)")
    })

    it('construye CSV con BOM UTF-8 y saltos CRLF compatibles con Excel', () => {
        const csv = construirCsv([
            ['Concepto', 'Total'],
            ['Efectivo', '120.50'],
        ])
        expect(csv.startsWith('\uFEFF')).toBe(true)
        expect(csv).toBe('\uFEFFConcepto,Total\r\nEfectivo,120.50\r\n')
    })
})
