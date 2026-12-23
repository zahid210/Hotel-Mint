import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { UsuariosPage } from '../UsuariosPage'
import { usuarioService, type Usuario } from '@/services/usuarioService'
import { useAuthStore } from '@/store/useAuthStore'

const USUARIOS_MOCK: Usuario[] = [
    {
        id: 'u-1',
        nombre: 'Carlos Mendoza',
        username: 'admin',
        rol: 'ADMIN',
        activo: true,
        createdAt: '2026-01-01T10:00:00',
        ultimoAcceso: '2026-12-23T14:00:00',
        sesionesActivas: 1,
    },
    {
        id: 'u-2',
        nombre: 'Lucia Paredes',
        username: 'lucia',
        rol: 'RECEPCIONISTA',
        activo: true,
        createdAt: '2026-02-01T10:00:00',
        ultimoAcceso: '2026-12-23T13:30:00',
        sesionesActivas: 2,
    },
]

describe('UsuariosPage (QA sesiones, KPIs y validación)', () => {
    beforeEach(() => {
        useAuthStore.getState().setAuth('admin', 'Carlos Mendoza', 'ADMIN')
        vi.spyOn(usuarioService, 'listar').mockResolvedValue(USUARIOS_MOCK)
    })

    afterEach(() => {
        vi.restoreAllMocks()
        useAuthStore.getState().logout()
    })

    it('muestra insignia Tú, sesiones activas y permite cerrar sesiones con confirmación', async () => {
        const cerrarSpy = vi.spyOn(usuarioService, 'cerrarSesiones').mockResolvedValueOnce({ revocadas: 2 })
        const onMensaje = vi.fn()

        render(<UsuariosPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText('Carlos Mendoza')).toBeInTheDocument())

        expect(screen.getByText('Tú')).toBeInTheDocument()
        expect(screen.getByText('2 activas')).toBeInTheDocument()

        // Cerrar sesiones de Lucia Paredes (segundo botón "Cerrar sesiones")
        const botonesCerrar = screen.getAllByRole('button', { name: 'Cerrar sesiones' })
        fireEvent.click(botonesCerrar[1])

        // Confirmar en modal
        const dialog = await screen.findByRole('dialog')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar sesiones' }))

        await waitFor(() => expect(cerrarSpy).toHaveBeenCalledWith('u-2'))
        expect(onMensaje).toHaveBeenCalledWith('Se cerraron 2 sesiones de Lucia Paredes')
    })

    it('impide ingresar números en el nombre al crear usuario', async () => {
        const onMensaje = vi.fn()

        render(<UsuariosPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText('Carlos Mendoza')).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: 'Usuario' }))
        const inputNombre = screen.getByLabelText(/nombre completo/i) as HTMLInputElement
        fireEvent.change(inputNombre, { target: { value: 'Maria 1234' } })

        expect(inputNombre.value).toBe('Maria ')
    })
})
