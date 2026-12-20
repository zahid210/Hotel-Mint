/**
 * Espejo de la política de contraseñas del backend (PasswordPolicy).
 * El backend siempre vuelve a validar; esto mejora la UX en el cliente.
 */
export function validarPassword(password: string): string | null {
    if (password.length < 6) return 'La contraseña debe tener mínimo 6 caracteres'
    if (password.length > 72) return 'La contraseña no puede exceder 72 caracteres'
    if (/\s/.test(password)) return 'La contraseña no debe contener espacios'
    return null
}
