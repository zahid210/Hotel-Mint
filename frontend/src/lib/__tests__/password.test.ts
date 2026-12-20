import { describe, it, expect } from 'vitest'
import { validarPassword } from '../password'

describe('validarPassword', () => {
    it('acepta contraseñas de 6 a 72 caracteres sin espacios', () => {
        expect(validarPassword('admin123')).toBeNull()
        expect(validarPassword('Hotel2026!Seguro')).toBeNull()
        expect(validarPassword('Mañana2026!Ñandú')).toBeNull()
    })

    it('rechaza longitudes inválidas y espacios', () => {
        expect(validarPassword('12345')).not.toBeNull()
        expect(validarPassword('a'.repeat(73))).not.toBeNull()
        expect(validarPassword('admin 123')).not.toBeNull()
    })
})
