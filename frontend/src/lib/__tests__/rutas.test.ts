import { describe, it, expect } from 'vitest'
import { leerPaginaDeUbicacion, rutaDePagina } from '../rutas'

describe('rutas limpias (History API + compatibilidad con enlaces antiguos)', () => {
    it('resuelve rutas limpias con o sin barra final y sin importar mayúsculas', () => {
        expect(leerPaginaDeUbicacion('/habitaciones')).toBe('habitaciones')
        expect(leerPaginaDeUbicacion('/reportes/')).toBe('reportes')
        expect(leerPaginaDeUbicacion('/USUARIOS')).toBe('usuarios')
        expect(leerPaginaDeUbicacion('/auditorias')).toBe('auditorias')
    })

    it('soporta migración desde URLs antiguas con hash (#/ruta)', () => {
        expect(leerPaginaDeUbicacion('/', '#/reportes')).toBe('reportes')
        expect(leerPaginaDeUbicacion('/', '#/menu/')).toBe('menu')
    })

    it('retorna null en raíz o rutas desconocidas y construye rutas limpias', () => {
        expect(leerPaginaDeUbicacion('/')).toBeNull()
        expect(leerPaginaDeUbicacion('/ruta-inexistente')).toBeNull()
        expect(rutaDePagina('habitaciones')).toBe('/habitaciones')
    })
})
