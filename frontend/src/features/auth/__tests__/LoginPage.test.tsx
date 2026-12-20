import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { LoginPage } from '../LoginPage'
import { authService } from '@/services/authService'

describe('LoginPage', () => {
    it('usa placeholder genérico sin exponer el correo del admin (H-33)', () => {
        render(<LoginPage onLogin={() => undefined} />)
        const emailInput = screen.getByLabelText(/correo electrónico/i)
        expect(emailInput).toHaveAttribute('placeholder', 'usuario@hotel.com')
    })

    it('muestra alerta accesible role="alert" si fallan las credenciales (H-25)', async () => {
        const spy = vi.spyOn(authService, 'login').mockRejectedValueOnce(new Error('Credenciales inválidas'))
        render(<LoginPage onLogin={() => undefined} />)

        fireEvent.change(screen.getByLabelText(/correo electrónico/i), {
            target: { value: 'test@hotel.com' },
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
})
