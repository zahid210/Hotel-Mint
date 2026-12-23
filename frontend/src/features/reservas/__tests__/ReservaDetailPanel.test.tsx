import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { ReservaDetailPanel } from '../components/ReservaDetailPanel'
import { pagoService } from '@/services/pagoService'
import { habitacionService } from '@/services/habitacionService'
import type { Reserva } from '@/services/reservaService'

const RESERVA_ACTIVA: Reserva = {
    id: 'res-abc-1234',
    habitacionId: 10,
    habitacionNumero: '201',
    habitacionEstado: 'OCUPADA',
    tipoHabitacion: 'Suite VIP',
    precioNoche: 150,
    nombreHuesped: 'Elena',
    apellidoHuesped: 'Quispe',
    nroDocumento: '87654321',
    telefonoHuesped: '999888777',
    fechaEntrada: '2026-12-23',
    fechaSalida: '2026-12-24',
    numHuespedes: 2,
    estado: 'CHECKIN',
    notas: null,
    createdAt: '2026-12-23T14:00:00',
    horaEntradaAcordada: '15:00:00',
    horaSalidaAcordada: '12:00:00',
    checkinReal: '2026-12-23T14:05:00',
    checkoutReal: null,
    horasExtra: 0,
    cargoHorasExtra: 0,
    noches: 1,
    totalEstancia: 150,
    totalConsumo: 0,
    totalPagado: 0,
    saldoPendiente: 150,
}

describe('ReservaDetailPanel (QA extender estancia, cambiar habitación, teléfono y cobro rápido)', () => {
    beforeEach(() => {
        vi.spyOn(pagoService, 'obtenerCuenta').mockResolvedValue({
            reservaId: RESERVA_ACTIVA.id,
            habitacionNumero: '201',
            huespedNombreCompleto: 'Elena Quispe',
            estadoReserva: 'CHECKIN',
            totalEstancia: 150,
            totalConsumo: 0,
            totalPagado: 0,
            saldoPendiente: 150,
            pagadoCompletamente: false,
            pagos: [],
        })
        vi.spyOn(habitacionService, 'listarTodas').mockResolvedValue([
            {
                id: 10, numero: '201', piso: 2, tipoHabitacionId: 2, tipo: 'Suite VIP',
                capacidad: 2, precioNoche: 150, precioBaseTipo: 150, precioPersonalizado: null,
                estado: 'OCUPADA', descripcion: null,
            },
            {
                id: 11, numero: '202', piso: 2, tipoHabitacionId: 2, tipo: 'Suite VIP',
                capacidad: 2, precioNoche: 180, precioBaseTipo: 180, precioPersonalizado: null,
                estado: 'LIBRE', descripcion: null,
            },
        ])
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('muestra teléfono, botón + Pedido y permite extender estancia', async () => {
        const onExtender = vi.fn().mockResolvedValue({ ...RESERVA_ACTIVA, fechaSalida: '2026-12-26', noches: 3, totalEstancia: 450 })
        const onNuevoPedido = vi.fn()

        render(
            <ReservaDetailPanel
                reserva={RESERVA_ACTIVA}
                procesando={null}
                hoy="2026-12-23"
                onClose={vi.fn()}
                onCheckIn={vi.fn()}
                onCheckOut={vi.fn()}
                onCancelar={vi.fn()}
                onExtender={onExtender}
                onCambiarHabitacion={vi.fn()}
                onNuevoPedido={onNuevoPedido}
                onMensaje={vi.fn()}
            />
        )

        expect(screen.getByText('Tel: 999888777')).toBeInTheDocument()
        expect(screen.getByText('Suite VIP')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /pedido/i }))
        expect(onNuevoPedido).toHaveBeenCalledWith(RESERVA_ACTIVA)

        fireEvent.click(screen.getByRole('button', { name: 'Extender' }))
        const dialog = await screen.findByRole('dialog')
        fireEvent.change(within(dialog).getByLabelText(/nueva fecha de salida/i), {
            target: { value: '2026-12-26' },
        })
        expect(within(dialog).getByText(/\+2 noches adicionales/i)).toBeInTheDocument()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar extensión' }))

        await waitFor(() => expect(onExtender).toHaveBeenCalledWith(RESERVA_ACTIVA.id, {
            nuevaFechaSalida: '2026-12-26',
        }))
    })

    it('permite cobrar el saldo completo en 1 flujo rápido sin ingresar monto manual', async () => {
        const pagarSpy = vi.spyOn(pagoService, 'registrarPago').mockResolvedValueOnce({
            id: 'p-1', reservaId: RESERVA_ACTIVA.id, monto: 150, metodoPago: 'EFECTIVO',
            estadoPago: 'PAGADO', referencia: null, fechaPago: '2026-12-23T15:00:00', registradoPor: 'recep',
        })
        const onMensaje = vi.fn()

        render(
            <ReservaDetailPanel
                reserva={RESERVA_ACTIVA}
                procesando={null}
                hoy="2026-12-23"
                onClose={vi.fn()}
                onCheckIn={vi.fn()}
                onCheckOut={vi.fn()}
                onCancelar={vi.fn()}
                onMensaje={onMensaje}
            />
        )

        const btnCobrarTodo = await screen.findByRole('button', { name: /cobrar todo/i })
        fireEvent.click(btnCobrarTodo)
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

        await waitFor(() => expect(pagarSpy).toHaveBeenCalledTimes(1))
        expect(pagarSpy).toHaveBeenCalledWith(
            RESERVA_ACTIVA.id,
            { monto: 150, referencia: undefined },
            expect.any(String)
        )
    })
})
