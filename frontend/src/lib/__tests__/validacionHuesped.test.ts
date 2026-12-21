import { describe, it, expect } from 'vitest'
import {
    sanitizarNombre,
    validarNombre,
    sanitizarDocumento,
    validarDocumento,
} from '../validacionHuesped'

describe('validacionHuesped', () => {
    it('bloquea números y símbolos inválidos en nombres y apellidos', () => {
        expect(sanitizarNombre('María123')).toBe('María')
        expect(sanitizarNombre('  José   Ángel 99!@#')).toBe('José Ángel ')
        expect(sanitizarNombre("O'Connor-Silva")).toBe("O'Connor-Silva")

        expect(validarNombre('María', 'nombre')).toBeNull()
        expect(validarNombre('De la Cruz', 'apellido')).toBeNull()
        expect(validarNombre('A', 'nombre')).not.toBeNull()
        expect(validarNombre('Juan2', 'nombre')).not.toBeNull()
    })

    it('valida y sanitiza DNI peruano (exactamente 8 dígitos numéricos)', () => {
        expect(sanitizarDocumento('DNI', '12ab34567890')).toBe('12345678')
        expect(validarDocumento('DNI', '12345678')).toBeNull()
        expect(validarDocumento('DNI', '1234567')).not.toBeNull()
        expect(validarDocumento('DNI', '123456789')).not.toBeNull()
        expect(validarDocumento('DNI', '1234567A')).not.toBeNull()
    })

    it('valida y sanitiza Carné de Extranjería CE (9 a 12 dígitos numéricos)', () => {
        expect(sanitizarDocumento('CE', '0012-34567abc')).toBe('001234567')
        expect(validarDocumento('CE', '001234567')).toBeNull()
        expect(validarDocumento('CE', '001234567890')).toBeNull()
        expect(validarDocumento('CE', '12345678')).not.toBeNull()
        expect(validarDocumento('CE', '00123456A')).not.toBeNull()
    })

    it('valida y sanitiza Pasaporte (6 a 12 caracteres alfanuméricos en mayúsculas)', () => {
        expect(sanitizarDocumento('PASAPORTE', 'ab-1234567!')).toBe('AB1234567')
        expect(validarDocumento('PASAPORTE', 'AB1234567')).toBeNull()
        expect(validarDocumento('PASAPORTE', 'E12345678')).toBeNull()
        expect(validarDocumento('PASAPORTE', '12345')).not.toBeNull()
        expect(validarDocumento('PASAPORTE', 'AB-12345')).not.toBeNull()
    })
})
