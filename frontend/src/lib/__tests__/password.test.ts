import { describe, it, expect } from 'vitest'
import { validarPassword } from '../password'

describe('validarPassword', () => {
    it('acepta contraseñas seguras incluyendo caracteres Unicode como Ñ', () => {
        expect(validarPassword('Hotel2026!Seguro')).toBeNull()
        expect(validarPassword('Mañana2026!Ñandú')).toBeNull()
        expect(validarPassword('Ab1!xy')).toBeNull()
    })

    it('rechaza longitudes inválidas, espacios y contraseñas comunes', () => {
        expect(validarPassword('Ab1!x')).not.toBeNull()
        expect(validarPassword('A'.repeat(73) + 'a1!')).not.toBeNull()
        expect(validarPassword('Hotel 2026!Seguro')).not.toBeNull()
        expect(validarPassword('Password123!')).not.toBeNull()
        expect(validarPassword('Qwerty2026!Ab')).not.toBeNull()
    })
})
