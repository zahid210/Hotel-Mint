import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MenuPage } from '../MenuPage'
import { menuService, type MenuItem } from '@/services/menuService'
import { useAuthStore } from '@/store/useAuthStore'

const ITEM_CON_STOCK: MenuItem = {
    id: 1,
    nombre: 'Agua mineral',
    descripcion: 'Botella 625ml',
    precio: 2.3,
    disponible: true,
    stock: 12,
    unidadesVendidas: 8,
    ingresosGenerados: 18.4,
}

const ITEM_SIN_STOCK: MenuItem = {
    id: 2,
    nombre: 'Gaseosa personal',
    descripcion: null,
    precio: 4.5,
    disponible: false,
    stock: 0,
    unidadesVendidas: 3,
    ingresosGenerados: 13.5,
}

describe('MenuPage (QA tienda, stock y disponibilidad)', () => {
    beforeEach(() => {
        useAuthStore.getState().setAuth('admin', 'Admin', 'ADMIN')
        vi.spyOn(menuService, 'listar').mockResolvedValue([])
    })

    afterEach(() => {
        vi.restoreAllMocks()
        useAuthStore.getState().logout()
    })

    it('acepta precio 2.30 (trampa IEEE-754) con stock opcional y crea producto correctamente', async () => {
        const crearSpy = vi.spyOn(menuService, 'crear').mockResolvedValueOnce({
            id: 1, nombre: 'Agua mineral', descripcion: null, precio: 2.3,
            disponible: true, stock: null, unidadesVendidas: 0, ingresosGenerados: 0,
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
            stock: null,
        })
    })

    it('permite definir stock numérico y alternar disponibilidad en 1 clic (bloqueando si stock = 0)', async () => {
        vi.spyOn(menuService, 'listar').mockResolvedValueOnce([ITEM_CON_STOCK, ITEM_SIN_STOCK])
        const toggleSpy = vi.spyOn(menuService, 'cambiarDisponibilidad').mockResolvedValueOnce({
            ...ITEM_CON_STOCK,
            disponible: false,
        })
        const onMensaje = vi.fn()

        render(<MenuPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText('Agua mineral')).toBeInTheDocument())

        expect(screen.getByText('12 uds.')).toBeInTheDocument()
        expect(screen.getByText('0 uds.')).toBeInTheDocument()

        // El botón Agotado del ítem con stock=0 debe estar deshabilitado
        const btnAgotadoSinStock = screen.getByRole('button', { name: 'Agotado' })
        expect(btnAgotadoSinStock).toBeDisabled()

        // El botón Disponible del ítem con stock=12 alterna en 1 clic
        fireEvent.click(screen.getByRole('button', { name: 'Disponible' }))
        await waitFor(() => expect(toggleSpy).toHaveBeenCalledWith(1, false))
        expect(onMensaje).toHaveBeenCalledWith('Agua mineral marcado como agotado')
    })

    it('valida stock negativo o decimal y envía stock entero al crear', async () => {
        const crearSpy = vi.spyOn(menuService, 'crear').mockResolvedValueOnce({
            id: 3, nombre: 'Galletas', descripcion: null, precio: 3.5,
            disponible: true, stock: 24, unidadesVendidas: 0, ingresosGenerados: 0,
        })
        const onMensaje = vi.fn()

        render(<MenuPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText(/no hay productos/i)).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: /producto/i }))
        fireEvent.change(screen.getByLabelText(/nombre/i), { target: { value: 'Galletas' } })
        fireEvent.change(screen.getByLabelText(/precio/i), { target: { value: '3.50' } })
        fireEvent.change(screen.getByLabelText(/stock/i), { target: { value: '2.5' } })
        fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

        expect(await screen.findByRole('alert')).toHaveTextContent(/número entero/i)
        expect(crearSpy).not.toHaveBeenCalled()

        fireEvent.change(screen.getByLabelText(/stock/i), { target: { value: '24' } })
        fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

        await waitFor(() => expect(crearSpy).toHaveBeenCalledWith({
            nombre: 'Galletas',
            descripcion: null,
            precio: 3.5,
            disponible: true,
            stock: 24,
        }))
    })
})
