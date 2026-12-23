import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { AuditoriasPage } from '../AuditoriasPage'
import { auditoriaService } from '@/services/auditoriaService'

describe('AuditoriasPage (QA etiquetas legibles, filtros de categoría y fechas)', () => {
    beforeEach(() => {
        vi.spyOn(auditoriaService, 'listar').mockResolvedValue({
            content: [
                {
                    id: 1,
                    actor: 'recep1',
                    accion: 'LOGIN_FALLIDO',
                    entidad: 'SesionUsuario',
                    entidadId: null,
                    detalles: 'Credenciales inválidas',
                    ip: '192.168.1.10',
                    createdAt: '2026-12-23T14:10:00',
                },
                {
                    id: 2,
                    actor: 'admin',
                    accion: 'ACTUALIZAR_TIPO_HABITACION',
                    entidad: 'TipoHabitacion',
                    entidadId: '2',
                    detalles: 'Tarifa Doble actualizada a S/ 130.00',
                    ip: '127.0.0.1',
                    createdAt: '2026-12-23T14:00:00',
                },
            ],
            number: 0,
            size: 20,
            totalElements: 2,
            totalPages: 1,
            first: true,
            last: true,
        })
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('traduce acciones y módulos a etiquetas legibles y filtra por categoría Seguridad', async () => {
        render(<AuditoriasPage />)

        await waitFor(() => expect(screen.getByText('Login fallido')).toBeInTheDocument())
        const tabla = screen.getByRole('table')
        expect(within(tabla).getByText('Sesiones y acceso')).toBeInTheDocument()
        expect(within(tabla).getByText('Tarifa/tipo editado')).toBeInTheDocument()
        expect(within(tabla).getByText('Tipos de habitación')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }))
        await waitFor(() =>
            expect(auditoriaService.listar).toHaveBeenCalledWith(
                expect.objectContaining({ categoria: 'SEGURIDAD', page: 0 })
            )
        )
    })

    it('muestra alerta si la fecha Desde es posterior a Hasta', async () => {
        render(<AuditoriasPage />)
        await waitFor(() => expect(screen.getByText('Login fallido')).toBeInTheDocument())

        fireEvent.change(screen.getByLabelText('Fecha desde'), { target: { value: '2026-12-25' } })
        fireEvent.change(screen.getByLabelText('Fecha hasta'), { target: { value: '2026-12-20' } })

        expect(await screen.findByRole('alert')).toHaveTextContent(/no puede ser posterior/i)
    })
})
