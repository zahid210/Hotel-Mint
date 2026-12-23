import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Modal } from '../Modal'

describe('Modal', () => {
    it('no renderiza nada cuando abierto es false', () => {
        render(
            <Modal abierto={false} titulo="Prueba" onCerrar={() => undefined}>
                <p>Contenido</p>
            </Modal>
        )
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('cierra al hacer clic en el backdrop y al presionar Escape (H-14 / H-25)', () => {
        const onCerrar = vi.fn()
        render(
            <div style={{ transform: 'translateY(0px)' }}>
                <Modal abierto titulo="Modal accesible" onCerrar={onCerrar}>
                    <button type="button">Acción interna</button>
                </Modal>
            </div>
        )

        const dialog = screen.getByRole('dialog')
        expect(dialog).toHaveAttribute('aria-modal', 'true')
        // Montado vía portal directamente en document.body para cubrir header y sidebar
        expect(dialog.parentElement).toBe(document.body)

        const backdrop = dialog.querySelector('[aria-hidden="true"]')
        expect(backdrop).not.toBeNull()
        fireEvent.click(backdrop!)
        expect(onCerrar).toHaveBeenCalledTimes(1)

        fireEvent.keyDown(document, { key: 'Escape' })
        expect(onCerrar).toHaveBeenCalledTimes(2)
    })
})
