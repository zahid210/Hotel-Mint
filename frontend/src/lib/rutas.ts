export type Pagina =
    | 'dashboard'
    | 'reservas'
    | 'limpieza'
    | 'pedidos'
    | 'habitaciones'
    | 'menu'
    | 'reportes'
    | 'usuarios'
    | 'auditorias'

export const PAGINAS_VALIDAS = new Set<Pagina>([
    'dashboard',
    'reservas',
    'limpieza',
    'pedidos',
    'habitaciones',
    'menu',
    'reportes',
    'usuarios',
    'auditorias',
])

/**
 * Resuelve la página desde una URL limpia (/habitaciones, /reportes)
 * y también soporta enlaces antiguos con hash (#/habitaciones) para migrarlos sin romper favoritos.
 */
export function leerPaginaDeUbicacion(pathname: string, hash = ''): Pagina | null {
    const desdePath = pathname
        .replace(/^\/+|\/+$/g, '')
        .split('/')[0]
        .toLowerCase() as Pagina
    if (desdePath && PAGINAS_VALIDAS.has(desdePath)) {
        return desdePath
    }

    const desdeHash = hash
        .replace(/^#\/?/, '')
        .replace(/\/+$/, '')
        .split('/')[0]
        .toLowerCase() as Pagina
    if (desdeHash && PAGINAS_VALIDAS.has(desdeHash)) {
        return desdeHash
    }

    return null
}

export function rutaDePagina(pagina: Pagina): string {
    return `/${pagina}`
}
