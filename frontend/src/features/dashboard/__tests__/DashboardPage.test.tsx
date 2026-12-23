import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { DashboardPage } from '../DashboardPage'
import { habitacionService, type Habitacion } from '@/services/habitacionService'
import { reservaService, type Reserva } from '@/services/reservaService'
import * as apiModule from '@/services/api'
import { useAuthStore } from '@/store/useAuthStore'

const HABS: Habitacion[] = [
    {
        id: 1, numero: '101', piso: 1, tipoHabitacionId: 1, tipo: 'Suite VIP',
        capacidad: 2, precioNoche: 120, precioBaseTipo: 120, precioPersonalizado: null,
        estado: 'LIBRE', descripcion: null,
    },
    {
        id: 2, numero: '102', piso: 1, tipoHabitacionId: 1, tipo: 'Doble',
        capacidad: 2, precioNoche: 100, precioBaseTipo: 100, precioPersonalizado: null,
        estado: 'OCUPADA', descripcion: null,
    },
]

const RESERVAS: Reserva[] = [
    {
        id: 'res-1', habitacionId: 2, habitacionNumero: '102', habitacionEstado: 'OCUPADA',
        tipoHabitacion: 'Doble', precioNoche: 100, nombreHuesped: 'José', apellidoHuesped: 'Quispe',
        nroDocumento: '12345678', telefonoHuesped: '987654321',
        fechaEntrada: '2026-12-22', fechaSalida: '2026-12-23', numHuespedes: 1,
        estado: 'CHECKIN', notas: null, createdAt: '2026-12-22T15:00:00',
        horaEntradaAcordada: '15:00:00', horaSalidaAcordada: '12:00:00',
        checkinReal: '2026-12-22T15:05:00', checkoutReal: null,
        horasExtra: 0, cargoHorasExtra: 0, noches: 1, totalEstancia: 100,
        totalConsumo: 0, totalPagado: 0, saldoPendiente: 100,
    },
]

describe('DashboardPage (QA walk-in en habitación libre, filtros hoy y buscador)', () => {
    beforeEach(() => {
        useAuthStore.getState().setAuth('recep', 'Recepcionista', 'RECEPCIONISTA')
        vi.spyOn(habitacionService, 'listarTodas').mockResolvedValue(HABS)
        vi.spyOn(reservaService, 'listarActivas').mockResolvedValue(RESERVAS)
        vi.spyOn(apiModule, 'getServerTime').mockResolvedValue({
            fecha: '2026-12-23', fechaHora: '2026-12-23T11:00:00', hora: 11, minuto: 0, zona: 'America/Lima',
        })
    })

    afterEach(() => {
        vi.restoreAllMocks()
        useAuthStore.getState().logout()
    })

    it('permite clic en habitación LIBRE para abrir walk-in preseleccionado y respeta nombre del tipo', async () => {
        const onNuevaReserva = vi.fn()
        render(<DashboardPage onNuevaReserva={onNuevaReserva} onMensaje={vi.fn()} />)

        await waitFor(() => expect(screen.getByText('101')).toBeInTheDocument())
        expect(screen.getByText(/Suite VIP/)).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /habitación 101 libre/i }))
        expect(onNuevaReserva).toHaveBeenCalledWith(1, true)
    })

    it('filtra al pulsar KPI Salidas hoy y con el buscador rápido sin tildes', async () => {
        render(<DashboardPage onNuevaReserva={vi.fn()} onMensaje={vi.fn()} />)
        await waitFor(() => expect(screen.getByText('101')).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: /salidas hoy/i }))
        expect(screen.queryByText('101')).not.toBeInTheDocument()
        expect(screen.getByText('102')).toBeInTheDocument()

        // Volver a todas y buscar "jose" (sin tilde)
        fireEvent.click(screen.getByRole('button', { name: 'Todas' }))
        fireEvent.change(screen.getByLabelText(/buscar habitaciones en tablero/i), {
            target: { value: 'jose' },
        })
        expect(screen.queryByText('101')).not.toBeInTheDocument()
        expect(screen.getByText('102')).toBeInTheDocument()
    })
})
