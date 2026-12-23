import { useEffect, useRef, useState } from 'react'
import type { ComponentType, SVGProps } from 'react'
import { useForm } from 'react-hook-form'
import { authService, LoginForm } from '@/services/authService'
import { useAuthStore } from '@/store/useAuthStore'
import { useThemeStore, esOscuro } from '@/store/useThemeStore'
import {
    IconSun,
    IconMoon,
    IconAlertTriangle,
    IconShieldCheck,
    IconDashboard,
    IconSparkles,
    IconArrowRight,
    IconArrowLeft,
} from '@/components/Icons'

type RolAcceso = 'ADMIN' | 'RECEPCIONISTA' | 'LIMPIEZA'

interface OpcionAcceso {
    rol:    RolAcceso
    titulo: string
    icon:   ComponentType<SVGProps<SVGSVGElement>>
}

type SalidaTransicion =
    | { tipo: 'selector'; rolElegido: RolAcceso }
    | { tipo: 'login'; opcion: OpcionAcceso; username: string }
    | null

const ACCESOS: OpcionAcceso[] = [
    { rol: 'ADMIN',         titulo: 'Administrador', icon: IconShieldCheck },
    { rol: 'RECEPCIONISTA', titulo: 'Recepcionista', icon: IconDashboard   },
    { rol: 'LIMPIEZA',      titulo: 'Limpieza',      icon: IconSparkles    },
]

interface Props {
    onLogin: () => void
}

export function LoginPage({ onLogin }: Props) {
    const [accesoSel, setAccesoSel] = useState<OpcionAcceso | null>(null)
    const [volviendo, setVolviendo] = useState(false)
    const [saliendo,  setSaliendo]  = useState<SalidaTransicion>(null)
    const [error,     setError]     = useState<string | null>(null)
    const [cargando,  setCargando]  = useState(false)
    const timerSalida = useRef<ReturnType<typeof setTimeout> | null>(null)
    const setAuth = useAuthStore(s => s.setAuth)
    const { tema, toggle } = useThemeStore()

    const { register, handleSubmit, reset, getValues, formState: { errors } } = useForm<LoginForm>()

    useEffect(() => () => {
        if (timerSalida.current) clearTimeout(timerSalida.current)
    }, [])

    const programarLimpiezaSalida = (ms: number) => {
        if (timerSalida.current) clearTimeout(timerSalida.current)
        timerSalida.current = setTimeout(() => {
            setSaliendo(null)
            timerSalida.current = null
        }, ms)
    }

    const elegirAcceso = (opcion: OpcionAcceso) => {
        setError(null)
        setVolviendo(false)
        setSaliendo({ tipo: 'selector', rolElegido: opcion.rol })
        programarLimpiezaSalida(310)
        reset({ username: '', password: '' })
        setAccesoSel(opcion)
    }

    const volver = () => {
        if (!accesoSel) return
        setError(null)
        setVolviendo(true)
        setSaliendo({
            tipo: 'login',
            opcion: accesoSel,
            username: getValues('username') ?? '',
        })
        programarLimpiezaSalida(260)
        reset({ username: '', password: '' })
        setAccesoSel(null)
    }

    const onSubmit = async (data: LoginForm) => {
        if (!accesoSel) return
        setCargando(true)
        setError(null)
        try {
            const res = await authService.login({
                username: data.username.trim(),
                password: data.password,
            })
            if (res.rol !== accesoSel.rol) {
                let logoutOk = false
                for (let intento = 0; intento < 2 && !logoutOk; intento++) {
                    try {
                        await authService.logout()
                        logoutOk = true
                    } catch {
                        // Reintenta una vez en caso de fallo transitorio
                    }
                }
                setError(
                    logoutOk
                        ? `Esta cuenta no corresponde al acceso de ${accesoSel.titulo}.`
                        : `Esta cuenta no corresponde al acceso de ${accesoSel.titulo}. No se pudo cerrar la sesión remota; recarga la página antes de reintentar.`
                )
                return
            }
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
    const IconActivo = accesoSel?.icon
    const IconSaliendo = saliendo?.tipo === 'login' ? saliendo.opcion.icon : null

    return (
        <div className="min-h-[100dvh] flex items-center justify-center p-4 sm:p-5 antialiased relative overflow-x-clip">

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
                <div className="mb-8 text-center animate-fadeIn">
                    <h1 className="text-[22px] font-semibold tracking-tight text-ink">
                        Hotel Mint
                    </h1>
                    <p
                        key={accesoSel ? accesoSel.rol : 'selector'}
                        className="text-[13px] text-gray-500 mt-1 animate-fadeIn"
                    >
                        {accesoSel ? accesoSel.titulo : 'Selecciona tu acceso'}
                    </p>
                </div>

                <div className="relative min-h-[340px]">
                    {/* Capa saliente: se desvanece en la dirección del movimiento */}
                    {saliendo?.tipo === 'selector' && (
                        <div
                            aria-hidden="true"
                            className="absolute inset-x-0 top-0 space-y-2.5 pointer-events-none select-none z-20"
                        >
                            {ACCESOS.map((opcion, idx) => {
                                const Icon = opcion.icon
                                const elegido = opcion.rol === saliendo.rolElegido
                                return (
                                    <div
                                        key={opcion.rol}
                                        style={{ animationDelay: `${idx * 25}ms` }}
                                        className={`t-card w-full px-5 py-4 flex items-center gap-3.5 text-left
                                                   animate-exit-right ${elegido ? 'border-brand/40' : ''}`}
                                    >
                                        <span className={`w-9 h-9 rounded-md flex items-center justify-center flex-shrink-0
                                                         ${elegido
                                                             ? 'bg-brand-soft text-brand'
                                                             : 'bg-gray-100 text-gray-500'}`}>
                                            <Icon className="w-4 h-4" />
                                        </span>
                                        <span className="text-[14px] font-medium text-ink flex-1">
                                            {opcion.titulo}
                                        </span>
                                        <IconArrowRight className={`w-4 h-4 ${elegido ? 'text-brand translate-x-0.5' : 'text-gray-300'}`} />
                                    </div>
                                )
                            })}
                        </div>
                    )}

                    {saliendo?.tipo === 'login' && (
                        <div
                            aria-hidden="true"
                            className="absolute inset-x-0 top-0 t-card p-6 sm:p-8 pointer-events-none select-none z-20 animate-exit-left"
                        >
                            <div className="flex items-center justify-between mb-6">
                                <div className="flex items-center gap-2.5">
                                    {IconSaliendo && (
                                        <span className="w-7 h-7 rounded-md flex items-center justify-center
                                                         bg-brand-soft text-brand">
                                            <IconSaliendo className="w-4 h-4" />
                                        </span>
                                    )}
                                    <span className="text-[15px] font-semibold text-ink">
                                        Iniciar sesión
                                    </span>
                                </div>
                                <span className="inline-flex items-center gap-1 text-[12px] text-ink">
                                    <IconArrowLeft className="w-3.5 h-3.5" />
                                    Cambiar
                                </span>
                            </div>

                            <div className="space-y-5">
                                <div>
                                    <span className={lbl}>Usuario</span>
                                    <div className={`${campo} text-gray-400`}>
                                        {saliendo.username || 'nombre.usuario'}
                                    </div>
                                </div>
                                <div>
                                    <span className={lbl}>Contraseña</span>
                                    <div className={`${campo} text-gray-400`}>••••••••</div>
                                </div>
                                <div className="t-btn-primary w-full py-2.5 mt-1 text-center">
                                    Entrar
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Capa activa entrante */}
                    {!accesoSel ? (
                        <div key="selector" className="relative z-10 space-y-2.5">
                            {ACCESOS.map((opcion, idx) => {
                                const Icon = opcion.icon
                                return (
                                    <button
                                        key={opcion.rol}
                                        type="button"
                                        onClick={() => elegirAcceso(opcion)}
                                        style={{ animationDelay: volviendo ? `${65 + idx * 40}ms` : `${90 + idx * 110}ms` }}
                                        className={`group t-card t-card-hover w-full px-5 py-4 flex items-center gap-3.5 text-left
                                                   ${volviendo ? 'animate-enter-from-right' : 'animate-card-reveal'}
                                                   hover:border-brand/40
                                                   focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`}
                                    >
                                        <span className="w-9 h-9 rounded-md flex items-center justify-center flex-shrink-0
                                                         bg-gray-100 text-gray-500
                                                         group-hover:bg-brand-soft group-hover:text-brand
                                                         transition-colors duration-200 ease-out">
                                            <Icon className="w-4 h-4" />
                                        </span>
                                        <span className="text-[14px] font-medium text-ink flex-1">
                                            {opcion.titulo}
                                        </span>
                                        <IconArrowRight className="w-4 h-4 text-gray-300 group-hover:text-brand
                                                                   group-hover:translate-x-0.5
                                                                   transition-[color,transform] duration-200 ease-out" />
                                    </button>
                                )
                            })}
                        </div>
                    ) : (
                        <div
                            key={accesoSel.rol}
                            style={{ animationDelay: '65ms' }}
                            className="relative z-10 t-card p-6 sm:p-8 animate-enter-from-left"
                        >
                            <div className="flex items-center justify-between mb-6">
                                <div className="flex items-center gap-2.5">
                                    {IconActivo && (
                                        <span className="w-7 h-7 rounded-md flex items-center justify-center
                                                         bg-brand-soft text-brand">
                                            <IconActivo className="w-4 h-4" />
                                        </span>
                                    )}
                                    <h2 className="text-[15px] font-semibold text-ink">
                                        Iniciar sesión
                                    </h2>
                                </div>
                                <button
                                    type="button"
                                    onClick={volver}
                                    className="inline-flex items-center gap-1 text-[12px] text-gray-400
                                               hover:text-ink transition-colors"
                                >
                                    <IconArrowLeft className="w-3.5 h-3.5" />
                                    Cambiar
                                </button>
                            </div>

                            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">

                                {error && (
                                    <div
                                        role="alert"
                                        className="flex items-center gap-2 p-3 rounded-md animate-fadeIn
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
                                            validate: v => v.trim().length > 0 || 'El usuario es obligatorio',
                                        })}
                                        type="text"
                                        placeholder="nombre.usuario"
                                        className={campo}
                                        autoComplete="username"
                                        autoFocus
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
                    )}
                </div>

                <p className="text-center text-[11px] text-gray-400 mt-6">
                    © {new Date().getFullYear()} Hotel Mint
                </p>
            </div>
        </div>
    )
}
