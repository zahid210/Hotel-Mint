export type CsvCell = string | number | boolean | null | undefined

const FORMULA_PREFIX = /^[=+\-@\t\r]/

export function escaparCeldaCsv(valor: CsvCell): string {
    if (valor === null || valor === undefined) return ''
    let texto = String(valor)
    if (FORMULA_PREFIX.test(texto)) {
        texto = `'${texto}`
    }
    if (/[",\r\n]/.test(texto)) {
        return `"${texto.replace(/"/g, '""')}"`
    }
    return texto
}

export function construirCsv(filas: CsvCell[][]): string {
    const cuerpo = filas
        .map(fila => fila.map(escaparCeldaCsv).join(','))
        .join('\r\n')
    return `\uFEFF${cuerpo}\r\n`
}

export function descargarCsv(nombreArchivo: string, filas: CsvCell[][]): void {
    const contenido = construirCsv(filas)
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = nombreArchivo.endsWith('.csv') ? nombreArchivo : `${nombreArchivo}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
}
