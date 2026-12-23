import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { LimpiezaPage } from '../LimpiezaPage'
import { habitacionService, type HabitacionOperacion } from '@/services/habitacionService'
import { useAuthStore } from '@/store/useAuthStore'

const OPS_MOCK: HabitacionOperacion[] = [
    {
        id: 1, numero: '101', piso: 1, tipo: 'Simple', capacidad: 2,
        estado: 'LIMPIEZA', descripcion: 'Cama 2 plazas', notaMantenimiento: null,
        proximaEntrada: null, horaProximaEntrada: null, huespedesProximaEntrada: null,
        entradaHoy: false, salidaHoy: false, excedida: false, horaSalidaPrevista: null,
        prioridad: 'NORMAL',
    },
    {
        id: 2, numero: '405', piso: 4, tipo: 'Suite VIP', capacidad: 4,
        estado: 'LIMPIEZA', descripcion: null, notaMantenimiento: null,
        proximaEntrada: '2026-12-23', horaProximaEntrada: '15:00:00', huespedesProximaEntrada: 3,
        entradaHoy: true, salidaHoy: false, excedida: false, horaSalidaPrevista: null,
        prioridad: 'URGENTE',
    },
    {
        id: 3, numero: '202', piso: 2, tipo: 'Doble', capacidad: 2,
        estado: 'MANTENIMIENTO', descripcion: null, notaMantenimiento: 'Fuga de agua',
        proximaEntrada: null, horaProximaEntrada: null, huespedesProximaEntrada: null,
        entradaHoy: false, salidaHoy: false, excedida: false, horaSalidaPrevista: null,
        prioridad: 'NINGUNA',
    },
]

describe('LimpiezaPage (QA urgentes arriba, reporte de falla con motivo y huéspedes próximos)', () => {
    beforeEach(() => {
        useAuthStore.getState().setAuth('ana', 'Ana Ramos', 'LIMPIEZA')
        vi.spyOn(habitacionService, 'listarOperacion').mockResolvedValue(OPS_MOCK)
    })

    afterEach(() => {
        vi.restoreAllMocks()
        useAuthStore.getState().logout()
    })

    it('destaca arriba las urgentes de pisos altos con cantidad de huéspedes y permite reportar falla con chip rápido', async () => {
        const cambiarSpy = vi.spyOn(habitacionService, 'cambiarEstado').mockResolvedValueOnce({
            id: 2, numero: '405', piso: 4, tipoHabitacionId: 2, tipo: 'Suite VIP',
            capacidad: 4, precioNoche: 250, precioBaseTipo: 250, precioPersonalizado: null,
            estado: 'MANTENIMIENTO', descripcion: null, notaMantenimiento: 'Baño / Ducha',
        })
        const onMensaje = vi.fn()

        render(<LimpiezaPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText('405')).toBeInTheDocument())

        expect(screen.getByText(/prioridad inmediata — entran hoy/i)).toBeInTheDocument()
        expect(screen.getByText(/entrada hoy · 15:00 · 3 huésp\./i)).toBeInTheDocument()
        expect(screen.getByText('Suite VIP · 4 pers.')).toBeInTheDocument()

        // Reportar falla en la habitación urgente (primer botón "Reportar falla")
        const botonesFalla = screen.getAllByRole('button', { name: 'Reportar falla' })
        fireEvent.click(botonesFalla[0])

        const dialog = await screen.findByRole('dialog')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Baño / Ducha' }))
        fireEvent.click(within(dialog).getByRole('button', { name: 'Enviar a mantenimiento' }))

        await waitFor(() => expect(cambiarSpy).toHaveBeenCalledWith(2, 'MANTENIMIENTO', 'Baño / Ducha'))
        expect(onMensaje).toHaveBeenCalledWith('Hab. 405 → Mantenimiento (Baño / Ducha)')
    })
})
