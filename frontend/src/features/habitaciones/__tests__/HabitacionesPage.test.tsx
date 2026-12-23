import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { HabitacionesPage } from '../HabitacionesPage'
import { habitacionService, type Habitacion } from '@/services/habitacionService'
import { tipoHabitacionService, type TipoHabitacionItem } from '@/services/tipoHabitacionService'

const TIPOS_MOCK: TipoHabitacionItem[] = [
    { id: 1, nombre: 'Simple', capacidad: 2, precioBase: 80, descripcion: 'Estándar', totalHabitaciones: 1 },
    { id: 2, nombre: 'Suite',  capacidad: 2, precioBase: 250, descripcion: 'Superior', totalHabitaciones: 1 },
]

const HABS_MOCK: Habitacion[] = [
    {
        id: 10, numero: '101', piso: 1, tipoHabitacionId: 1, tipo: 'Simple',
        capacidad: 2, precioNoche: 80, precioBaseTipo: 80, precioPersonalizado: null,
        estado: 'LIBRE', descripcion: null,
    },
    {
        id: 11, numero: '501', piso: 5, tipoHabitacionId: 2, tipo: 'Suite',
        capacidad: 2, precioNoche: 280, precioBaseTipo: 250, precioPersonalizado: 280,
        estado: 'LIBRE', descripcion: 'Vista panorámica',
    },
]

describe('HabitacionesPage (QA flujo completo de botones y formularios)', () => {
    beforeEach(() => {
        vi.spyOn(habitacionService, 'listarTodas').mockResolvedValue(HABS_MOCK)
        vi.spyOn(tipoHabitacionService, 'listar').mockResolvedValue(TIPOS_MOCK)
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('abre modal + Habitación, valida errores y envía correctamente al pulsar Agregar', async () => {
        const crearSpy = vi.spyOn(habitacionService, 'crear').mockResolvedValueOnce({
            id: 12, numero: '601', piso: 6, tipoHabitacionId: 1, tipo: 'Simple',
            capacidad: 2, precioNoche: 80, precioBaseTipo: 80, precioPersonalizado: null,
            estado: 'LIBRE', descripcion: 'Nuevo cuarto',
        })
        const onMensaje = vi.fn()

        render(<HabitacionesPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText('101')).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: /^habitación$/i }))

        // Envío vacío debe mostrar error en español
        fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))
        expect(await screen.findByRole('alert')).toHaveTextContent(/número de habitación es obligatorio/i)
        expect(crearSpy).not.toHaveBeenCalled()

        // Llenar formulario válido y pulsar Agregar
        fireEvent.change(screen.getByLabelText(/número/i), { target: { value: '601' } })
        fireEvent.change(screen.getByLabelText(/piso/i), { target: { value: '6' } })
        fireEvent.change(screen.getByLabelText(/nota física/i), { target: { value: 'Nuevo cuarto' } })
        fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))

        await waitFor(() => expect(crearSpy).toHaveBeenCalledTimes(1))
        expect(crearSpy).toHaveBeenCalledWith({
            numero: '601',
            piso: 6,
            tipoHabitacionId: 1,
            precioPersonalizado: null,
            descripcion: 'Nuevo cuarto',
        })
        expect(onMensaje).toHaveBeenCalledWith('Habitación 601 agregada al piso 6')
    })

    it('crea habitaciones en lote al pulsar Crear lote', async () => {
        const loteSpy = vi.spyOn(habitacionService, 'crearEnLote').mockResolvedValueOnce([
            {
                id: 20, numero: '601', piso: 6, tipoHabitacionId: 1, tipo: 'Simple',
                capacidad: 2, precioNoche: 80, precioBaseTipo: 80, precioPersonalizado: null,
                estado: 'LIBRE', descripcion: null,
            },
            {
                id: 21, numero: '602', piso: 6, tipoHabitacionId: 1, tipo: 'Simple',
                capacidad: 2, precioNoche: 80, precioBaseTipo: 80, precioPersonalizado: null,
                estado: 'LIBRE', descripcion: null,
            },
        ])
        const onMensaje = vi.fn()

        render(<HabitacionesPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText('101')).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: /\+ en lote/i }))
        fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: '2' } })
        fireEvent.click(screen.getByRole('button', { name: 'Crear lote' }))

        await waitFor(() => expect(loteSpy).toHaveBeenCalledTimes(1))
        expect(loteSpy).toHaveBeenCalledWith({
            piso: 6,
            prefijo: '',
            numeroInicial: 601,
            cantidad: 2,
            tipoHabitacionId: 1,
            precioPersonalizado: null,
            descripcion: null,
        })
    })

    it('crea un nuevo tipo con precio decimal IEEE-754 (115.15) al pulsar Crear tipo', async () => {
        const crearTipoSpy = vi.spyOn(tipoHabitacionService, 'crear').mockResolvedValueOnce({
            id: 3, nombre: 'Matrimonial', capacidad: 2, precioBase: 115.15,
            descripcion: 'Cama 2 plazas', totalHabitaciones: 0,
        })
        const onMensaje = vi.fn()

        render(<HabitacionesPage onMensaje={onMensaje} />)
        await waitFor(() => expect(screen.getByText('101')).toBeInTheDocument())

        fireEvent.click(screen.getByRole('button', { name: /tipos y tarifas/i }))
        fireEvent.click(screen.getByRole('button', { name: /nuevo tipo/i }))

        fireEvent.change(screen.getByLabelText(/nombre del tipo/i), { target: { value: 'Matrimonial' } })
        fireEvent.change(screen.getByLabelText(/tarifa base/i), { target: { value: '115.15' } })
        fireEvent.change(screen.getByLabelText(/descripción/i), { target: { value: 'Cama 2 plazas' } })
        fireEvent.click(screen.getByRole('button', { name: 'Crear tipo' }))

        await waitFor(() => expect(crearTipoSpy).toHaveBeenCalledTimes(1))
        expect(crearTipoSpy).toHaveBeenCalledWith({
            nombre: 'Matrimonial',
            capacidad: 2,
            precioBase: 115.15,
            descripcion: 'Cama 2 plazas',
        })
    })
})
