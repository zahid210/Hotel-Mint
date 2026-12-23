import { describe, it, expect } from 'vitest'
import { validarMontoObligatorio, validarMontoOpcional } from '../validacionMonto'

describe('validacionMonto', () => {
    it('acepta montos válidos incluyendo casos trampa de punto flotante IEEE-754', () => {
        for (const [entrada, esperado] of [
            ['80', 80],
            ['80.5', 80.5],
            ['1.15', 1.15],
            ['2.30', 2.3],
            ['18.90', 18.9],
            ['35.85', 35.85],
            ['250.35', 250.35],
            ['80,50', 80.5],
            ['99999999.99', 99999999.99],
        ] as const) {
            const res = validarMontoObligatorio(entrada)
            expect(res.error).toBeUndefined()
            expect(res.valor).toBe(esperado)
        }
    })

    it('rechaza vacío, cero, negativos, más de 2 decimales y formatos inválidos', () => {
        expect(validarMontoObligatorio('').error).toMatch(/obligatorio/i)
        expect(validarMontoObligatorio('0').error).toMatch(/mayor a 0/i)
        expect(validarMontoObligatorio('0.00').error).toMatch(/mayor a 0/i)
        expect(validarMontoObligatorio('-15').error).toMatch(/mayor a 0/i)
        expect(validarMontoObligatorio('10.125').error).toMatch(/máximo 2 decimales/i)
        expect(validarMontoObligatorio('1e5').error).toMatch(/formato numérico/i)
        expect(validarMontoObligatorio('abc').error).toMatch(/formato numérico/i)
        expect(validarMontoObligatorio('100000000').error).toMatch(/máximo permitido/i)
    })

    it('permite cadena vacía en montos opcionales', () => {
        const res = validarMontoOpcional('   ')
        expect(res.error).toBeUndefined()
        expect(res.valor).toBeNull()
    })
})
