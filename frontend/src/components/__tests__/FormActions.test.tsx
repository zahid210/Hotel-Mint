import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FormActions } from '../ui'

describe('FormActions', () => {
    it('actúa como botón submit por defecto cuando no se pasa onGuardar (nunca deja un botón muerto)', () => {
        const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
        render(
            <form onSubmit={onSubmit}>
                <FormActions onCancelar={() => undefined} texto="Agregar" />
            </form>
        )

        const btn = screen.getByRole('button', { name: 'Agregar' })
        expect(btn).toHaveAttribute('type', 'submit')

        fireEvent.click(btn)
        expect(onSubmit).toHaveBeenCalledTimes(1)
    })

    it('invoca onGuardar si se entrega explícitamente y bloquea Cancelar mientras guarda', () => {
        const onGuardar = vi.fn()
        const onCancelar = vi.fn()
        const { rerender } = render(
            <FormActions onCancelar={onCancelar} onGuardar={onGuardar} texto="Guardar" />
        )

        const btn = screen.getByRole('button', { name: 'Guardar' })
        expect(btn).toHaveAttribute('type', 'button')
        fireEvent.click(btn)
        expect(onGuardar).toHaveBeenCalledTimes(1)

        rerender(
            <FormActions
                onCancelar={onCancelar}
                onGuardar={onGuardar}
                guardando
                texto="Guardar"
                textoGuardando="Guardando..."
            />
        )
        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Guardando...' })).toBeDisabled()
    })
})
