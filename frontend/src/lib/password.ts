const COMUNES = new Set([
    'password', 'password123', 'password1234', 'contrasena',
    'contrasena123', '123456789012', '1234567890123', 'qwertyuiop123',
    'admin1234567', 'hotel1234567', 'bienvenido123', 'administrador',
    'passwordsegura', 'changeme1234', 'letmein12345',
])

/**
 * Espejo de la política de contraseñas del backend (PasswordPolicy).
 * El backend siempre vuelve a validar; esto mejora la UX en el cliente.
 */
export function validarPassword(password: string): string | null {
    if (password.length < 12) return 'La contraseña debe tener mínimo 12 caracteres'
    if (password.length > 72) return 'La contraseña no puede exceder 72 caracteres'
    if (/\s/.test(password)) return 'La contraseña no debe contener espacios'
    if (!/\p{Lu}/u.test(password)) return 'Debe incluir al menos una mayúscula'
    if (!/\p{Ll}/u.test(password)) return 'Debe incluir al menos una minúscula'
    if (!/[0-9]/.test(password)) return 'Debe incluir al menos un número'
    if (!/[^\p{L}\p{N}]/u.test(password)) return 'Debe incluir al menos un símbolo'
    const normalizada = password.toLowerCase()
    if (
        COMUNES.has(normalizada)
        || /123456|qwerty|password/.test(normalizada)
    ) {
        return 'La contraseña es demasiado común o predecible'
    }
    return null
}
