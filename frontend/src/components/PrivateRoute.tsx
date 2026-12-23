import { useEffect, useState } from 'react'
import { useAuthStore } from '@/store/useAuthStore'
import { LoginPage } from '@/features/auth/LoginPage'
import { authService } from '@/services/authService'

interface Props {
    children: React.ReactNode
    onLogin: () => void
}

export function PrivateRoute({ children, onLogin }: Props) {
    const isAuth = useAuthStore(s => s.isAuth)
    // Si no hay sesión en memoria (p. ej. tras recargar), se comprueba una vez
    // si las cookies HttpOnly permiten restaurarla sin volver a pedir login.
    const [comprobando, setComprobando] = useState(() => !isAuth)

    useEffect(() => {
        // Solo al montar sin sesión. Las cookies son la única fuente de verdad;
        // el estado en memoria no se persiste nunca.
        if (useAuthStore.getState().isAuth) return

        let activo = true
        authService.refresh()
            .catch(() => {
                // Sin refresh válido: se muestra el login.
            })
            .finally(() => {
                if (activo) setComprobando(false)
            })

        return () => { activo = false }
    }, [])

    useEffect(() => {
        if (!comprobando && !isAuth && (window.location.pathname !== '/' || window.location.hash)) {
            window.history.replaceState(null, '', '/')
        }
    }, [comprobando, isAuth])

    if (comprobando) {
        return (
            <div className="min-h-screen flex items-center justify-center text-gray-400 text-[13px] gap-2">
                <span className="w-4 h-4 border-2 border-gray-200 border-t-apple
                                 t-spin animate-spin" />
                Restaurando sesión...
            </div>
        )
    }

    if (!isAuth) {
        return <LoginPage onLogin={onLogin} />
    }

    return <div className="animate-fadeIn">{children}</div>
}
