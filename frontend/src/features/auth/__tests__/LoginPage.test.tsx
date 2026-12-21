import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { LoginPage } from '../LoginPage'
import { authService } from '@/services/authService'

describe('LoginPage', () => {
    it('muestra inicialmente los 3 apartados de acceso y abre el login al elegir uno', () => {
        render(<LoginPage onLogin={() => undefined} />)

        expect(screen.getByRole('button', { name: /administrador/i })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /recepcionista/i })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /limpieza/i })).toBeInTheDocument()
        expect(screen.queryByLabelText(/usuario/i)).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: /recepcionista/i }))

        const usernameInput = screen.getByLabelText(/usuario/i)
        expect(usernameInput).toHaveAttribute('placeholder', 'nombre.usuario')

        fireEvent.click(screen.getByRole('button', { name: /^cambiar$/i }))
        expect(screen.getByRole('button', { name: /administrador/i })).toBeInTheDocument()
    })

    it('muestra alerta accesible role="alert" si fallan las credenciales (H-25)', async () => {
        const spy = vi.spyOn(authService, 'login').mockRejectedValueOnce(new Error('Credenciales inválidas'))
        render(<LoginPage onLogin={() => undefined} />)

        fireEvent.click(screen.getByRole('button', { name: /administrador/i }))
        fireEvent.change(screen.getByLabelText(/usuario/i), {
            target: { value: 'recep.test' },
        })
        fireEvent.change(screen.getByLabelText(/contraseña/i), {
            target: { value: 'incorrecta' },
        })
        fireEvent.click(screen.getByRole('button', { name: /entrar/i }))

        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent('Credenciales inválidas')
        })
        spy.mockRestore()
    })

    it('rechaza acceso y cierra sesión si el rol no coincide con el apartado elegido', async () => {
        const loginSpy = vi.spyOn(authService, 'login').mockResolvedValueOnce({
            username: 'admin',
            nombre: 'Admin',
            rol: 'ADMIN',
        })
        const logoutSpy = vi.spyOn(authService, 'logout').mockResolvedValueOnce(undefined)
        const onLogin = vi.fn()

        render(<LoginPage onLogin={onLogin} />)

        fireEvent.click(screen.getByRole('button', { name: /limpieza/i }))
        fireEvent.change(screen.getByLabelText(/usuario/i), { target: { value: 'admin' } })
        fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: 'admin123' } })
        fireEvent.click(screen.getByRole('button', { name: /entrar/i }))

        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(/no corresponde al acceso de limpieza/i)
        })
        expect(logoutSpy).toHaveBeenCalledTimes(1)
        expect(onLogin).not.toHaveBeenCalled()

        loginSpy.mockRestore()
        logoutSpy.mockRestore()
    })
})
