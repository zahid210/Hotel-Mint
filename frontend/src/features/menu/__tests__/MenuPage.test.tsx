import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MenuPage } from '../MenuPage'
import { menuService } from '@/services/menuService'
import { useAuthStore } from '@/store/useAuthStore'

describe('MenuPage (QA formulario de productos)', () => {
    beforeEach(() => {
        useAuthStore.getState().setAuth('admin', 'Admin', 'ADMIN')
        vi.spyOn(menuService, 'listar').mockResolvedValue([])
    })

    afterEach(() => {
        vi.restoreAllMocks()
        useAuthStore.getState().logout()
    })

    it('acepta precio 2.30 (trampa IEEE-754) y crea producto correctamente', async () => {
        const crearSpy = vi.spyOn(menuService, 'crear').mockResolvedValueOnce({
            id: 1, nombre: 'Agua mineral', descripcion: null, precio: 2.3, disponible: true,
        })
        const onMensaje = vi.fn()

        render(<MenuPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText(/no hay productos/i)).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: /producto/i }))
        fireEvent.change(screen.getByLabelText(/nombre/i), { target: { value: 'Agua mineral' } })
        fireEvent.change(screen.getByLabelText(/precio/i), { target: { value: '2.30' } })
        fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

        await waitFor(() => expect(crearSpy).toHaveBeenCalledTimes(1))
        expect(crearSpy).toHaveBeenCalledWith({
            nombre: 'Agua mineral',
            descripcion: null,
            precio: 2.3,
            disponible: true,
        })
    })
})
