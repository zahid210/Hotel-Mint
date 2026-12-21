import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { authService, LoginForm } from '@/services/authService'
import { useAuthStore } from '@/store/useAuthStore'
import { useThemeStore, esOscuro } from '@/store/useThemeStore'
import { IconSun, IconMoon, IconAlertTriangle } from '@/components/Icons'

interface Props {
    onLogin: () => void
}

export function LoginPage({ onLogin }: Props) {
    const [error,    setError]    = useState<string | null>(null)
    const [cargando, setCargando] = useState(false)
    const setAuth = useAuthStore(s => s.setAuth)
    const { tema, toggle } = useThemeStore()

    const { register, handleSubmit, formState: { errors } } = useForm<LoginForm>()

    const onSubmit = async (data: LoginForm) => {
        setCargando(true)
        setError(null)
        try {
            const res = await authService.login({
                username: data.username.trim(),
                password: data.password,
            })
            setAuth(res.username, res.nombre, res.rol)
            onLogin()
        } catch (e: unknown) {
            if (e instanceof Error) {
                setError(e.message)
            } else {
                setError('Ocurrió un error inesperado')
            }
        } finally {
            setCargando(false)
        }
    }

    const lbl = 't-label'
    const campo = 't-input'

    return (
        <div className="min-h-screen flex items-center justify-center p-5 antialiased relative">

            {/* Toggle de tema */}
            <button
                type="button"
                onClick={toggle}
                aria-label="Cambiar tema"
                title="Cambiar tema"
                className="absolute top-5 right-5 w-8 h-8 flex items-center justify-center
                           rounded-md text-gray-500 hover:text-ink
                           hover:bg-gray-100 transition-colors z-10"
            >
                {esOscuro(tema) ? <IconSun className="w-4 h-4" /> : <IconMoon className="w-4 h-4" />}
            </button>

            <div className="w-full max-w-sm relative z-10">
                {/* Logo y título */}
                <div className="mb-8 text-center">
                    <h1 className="text-[22px] font-semibold tracking-tight text-ink">
                        Hotel Mint
                    </h1>
                    <p className="text-[13px] text-gray-500 mt-1">
                        Panel de recepción
                    </p>
                </div>

                {/* Card de login */}
                <div className="t-card p-8">
                    <h2 className="text-[15px] font-semibold text-ink mb-6">
                        Iniciar sesión
                    </h2>

                    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">

                        {error && (
                            <div
                                role="alert"
                                className="flex items-center gap-2 p-3 rounded-md
                              bg-red-50 border border-red-200 text-red-700 text-[12px]"
                            >
                                <IconAlertTriangle className="w-4 h-4 flex-shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <div>
                            <label htmlFor="username" className={lbl}>
                                Usuario
                            </label>
                            <input
                                id="username"
                                {...register('username', {
                                    required: 'El usuario es obligatorio',
                                })}
                                type="text"
                                placeholder="nombre.usuario"
                                className={campo}
                                autoComplete="username"
                            />
                            {errors.username && (
                                <p className="text-[11px] text-red-500 mt-1.5">{errors.username.message}</p>
                            )}
                        </div>

                        <div>
                            <label htmlFor="password" className={lbl}>
                                Contraseña
                            </label>
                            <input
                                id="password"
                                {...register('password', {
                                    required: 'La contraseña es obligatoria',
                                })}
                                type="password"
                                placeholder="••••••••"
                                className={campo}
                                autoComplete="current-password"
                            />
                            {errors.password && (
                                <p className="text-[11px] text-red-500 mt-1.5">{errors.password.message}</p>
                            )}
                        </div>

                        <button
                            type="submit"
                            disabled={cargando}
                            className="t-btn-primary w-full py-2.5 mt-1"
                        >
                            {cargando ? (
                                <span className="flex items-center justify-center gap-2">
                  <span className="w-3.5 h-3.5 border-2 border-white/30
                                   border-t-white t-spin animate-spin" />
                  Verificando...
                </span>
                            ) : 'Entrar'}
                        </button>
                    </form>
                </div>

                <p className="text-center text-[11px] text-gray-400 mt-6">
                    © {new Date().getFullYear()} Hotel Mint
                </p>
            </div>
        </div>
    )
}
