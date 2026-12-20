export const ESTADO_HAB_CFG = {
    LIBRE: {
        label: 'Libre',
        bg: 'bg-green-50/80', border: 'border-green-200/60',
        dot: 'bg-green-500', text: 'text-green-700',
    },
    OCUPADA: {
        label: 'Ocupada',
        bg: 'bg-red-50/80', border: 'border-red-200/60',
        dot: 'bg-red-500', text: 'text-red-700',
    },
    MANTENIMIENTO: {
        label: 'Mantenimiento',
        bg: 'bg-amber-50/80', border: 'border-amber-200/60',
        dot: 'bg-amber-500', text: 'text-amber-700',
    },
    LIMPIEZA: {
        label: 'Limpieza',
        bg: 'bg-blue-50/80', border: 'border-blue-200/60',
        dot: 'bg-blue-500', text: 'text-blue-700',
    },
} as const
