/**
 * Espejo de la política de contraseñas del backend (PasswordPolicy).
 * El backend siempre vuelve a validar; esto solo mejora la UX.
 */
export function validarPassword(password: string): string | null {
    if (password.length < 12) return 'La contraseña debe tener mínimo 12 caracteres'
    if (/\s/.test(password)) return 'La contraseña no debe contener espacios'
    if (!/[A-Z]/.test(password)) return 'Debe incluir al menos una mayúscula'
    if (!/[a-z]/.test(password)) return 'Debe incluir al menos una minúscula'
    if (!/[0-9]/.test(password)) return 'Debe incluir al menos un número'
    if (!/[^A-Za-z0-9]/.test(password)) return 'Debe incluir al menos un símbolo'
    if (/123456|qwerty|password/i.test(password)) return 'La contraseña es demasiado predecible'
    return null
}
