export const formatFecha = (d: string | null | undefined, conDia = false) => {
    if (!d) return '—'
    const partes = d.split('-').map(Number)
    if (partes.length !== 3 || partes.some(Number.isNaN)) return d
    const [y, m, day] = partes
    return new Date(y, m - 1, day).toLocaleDateString('es-PE', {
        weekday: conDia ? 'short' : undefined,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    })
}

export const formatFechaHora = (iso: string | null | undefined) => {
    if (!iso) return '—'
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso
    const fecha = d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })
    const hora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    return `${fecha} · ${hora}`
}

export const formatSoles = (n: number | string) =>
    `S/ ${Number(n).toLocaleString('es-PE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`

export const capitalizar = (s: string) =>
    s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : ''

/** Normaliza texto para búsqueda: sin tildes/diacríticos y en minúsculas. */
export const normalizarTexto = (s: string | null | undefined) =>
    (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
