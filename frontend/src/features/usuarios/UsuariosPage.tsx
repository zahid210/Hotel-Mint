import { esSesionExpirada } from '@/lib/esErrorSesion'
import { validarPassword } from '@/lib/password'
import { sanitizarNombre, validarNombre } from '@/lib/validacionHuesped'
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { Modal } from '@/components/Modal'
import { RowAction, FormActions, ErrorBanner, ToolbarActions, ConfirmModal } from '@/components/ui'
import { IconUsers } from '@/components/Icons'
import {
    usuarioService,
    Usuario,
    UsuarioUpdate,
    LABEL_ROL,
} from '@/services/usuarioService'
import { useAuthStore } from '@/store/useAuthStore'
import { capitalizar, formatFechaHora, normalizarTexto } from '@/lib/format'

interface Props {
    onMensaje: (texto: string) => void
    refreshSignal?: number
    activa?: boolean
}

const ROLES = ['ADMIN', 'RECEPCIONISTA', 'LIMPIEZA'] as const
type RolState = typeof ROLES[number]
type FiltroRol = 'TODOS' | RolState
type FiltroEstado = 'TODOS' | 'ACTIVOS' | 'INACTIVOS'

type ModalTipo = 'crear' | 'editar' | 'password' | null
type ConfirmAccion =
    | { tipo: 'estado'; usuario: Usuario }
    | { tipo: 'sesiones'; usuario: Usuario }
    | null

const CONST_ROL: Record<RolState, string> = {
    ADMIN:         'bg-brand text-white border-transparent',
    RECEPCIONISTA: 'bg-blue-50 text-blue-700 border-blue-200',
    LIMPIEZA:      'bg-teal-50 text-teal-700 border-teal-200',
}

export function UsuariosPage({ onMensaje, refreshSignal = 0, activa = true }: Props) {
    const miUsername = useAuthStore(s => s.username)
    const logout = useAuthStore(s => s.logout)

    const [usuarios,       setUsuarios]       = useState<Usuario[]>([])
    const [cargadoInicial, setCargadoInicial] = useState(false)
    const [refrescando,    setRefrescando]    = useState(false)
    const [error,          setError]          = useState<string | null>(null)
    const [busqueda,       setBusqueda]       = useState('')
    const [filtroRol,      setFiltroRol]      = useState<FiltroRol>('TODOS')
    const [filtroEstado,   setFiltroEstado]   = useState<FiltroEstado>('TODOS')

    const [modalTipo, setModalTipo] = useState<ModalTipo>(null)
    const [seleccion, setSeleccion] = useState<Usuario | null>(null)
    const [form,      setForm]      = useState<{
        nombre: string
        username: string
        rol: RolState
        activo: boolean
        password: string
    }>({
        nombre: '', username: '', rol: 'RECEPCIONISTA', activo: true, password: '',
    })
    const [guardando, setGuardando] = useState(false)
    const [errorForm, setErrorForm] = useState<string | null>(null)

    const [confirmAccion, setConfirmAccion] = useState<ConfirmAccion>(null)
    const [procesandoConfirm, setProcesandoConfirm] = useState(false)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)
    const prevSignalRef = useRef(refreshSignal)

    const esMiCuenta = useCallback(
        (u: Usuario | null) => Boolean(u && miUsername && u.username.toLowerCase() === miUsername.toLowerCase()),
        [miUsername]
    )

    const cargar = useCallback(async (manual = false): Promise<boolean> => {
        const id = ++secuencia.current
        try {
            if (manual) setRefrescando(true)
            setError(null)
            const data = await usuarioService.listar()
            if (id !== secuencia.current) return false
            setUsuarios(data)
            yaCargoRef.current = true
            setCargadoInicial(true)
            return true
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return false
            if (id !== secuencia.current) return false
            setError(e instanceof Error ? e.message : 'Error de conexión')
            yaCargoRef.current = true
            setCargadoInicial(true)
            return false
        } finally {
            if (id === secuencia.current && manual) setRefrescando(false)
        }
    }, [])

    useEffect(() => { void cargar(false) }, [cargar])

    useEffect(() => {
        if (refreshSignal === prevSignalRef.current) return
        prevSignalRef.current = refreshSignal
        if (activa) void cargar(false)
    }, [refreshSignal, activa, cargar])

    useEffect(() => {
        if (activa && !prevActivaRef.current && yaCargoRef.current) {
            void cargar(false)
        }
        prevActivaRef.current = activa
    }, [activa, cargar])

    const stats = useMemo(() => {
        let activos = 0
        let admins = 0
        let adminsActivos = 0
        let recepcion = 0
        let limpieza = 0
        let sesiones = 0
        for (const u of usuarios) {
            if (u.activo) activos++
            if (u.rol === 'ADMIN') {
                admins++
                if (u.activo) adminsActivos++
            } else if (u.rol === 'RECEPCIONISTA') {
                recepcion++
            } else if (u.rol === 'LIMPIEZA') {
                limpieza++
            }
            sesiones += u.sesionesActivas ?? 0
        }
        return { total: usuarios.length, activos, admins, adminsActivos, recepcion, limpieza, sesiones }
    }, [usuarios])

    const filtrados = useMemo(() => {
        const q = normalizarTexto(busqueda).trim()
        return usuarios.filter(u => {
            if (filtroRol !== 'TODOS' && u.rol !== filtroRol) return false
            if (filtroEstado === 'ACTIVOS' && !u.activo) return false
            if (filtroEstado === 'INACTIVOS' && u.activo) return false
            if (!q) return true
            return (
                normalizarTexto(u.nombre).includes(q) ||
                normalizarTexto(u.username).includes(q) ||
                normalizarTexto(u.rol).includes(q) ||
                normalizarTexto(LABEL_ROL[u.rol]).includes(q)
            )
        })
    }, [usuarios, busqueda, filtroRol, filtroEstado])

    const abrirCrear = () => {
        setSeleccion(null)
        setForm({ nombre: '', username: '', rol: 'RECEPCIONISTA', activo: true, password: '' })
        setErrorForm(null)
        setModalTipo('crear')
    }

    const abrirEditar = (u: Usuario) => {
        setSeleccion(u)
        setForm({ nombre: u.nombre, username: u.username, rol: u.rol, activo: u.activo, password: '' })
        setErrorForm(null)
        setModalTipo('editar')
    }

    const abrirPassword = (u: Usuario) => {
        setSeleccion(u)
        setForm({ nombre: u.nombre, username: u.username, rol: u.rol, activo: u.activo, password: '' })
        setErrorForm(null)
        setModalTipo('password')
    }

    const validarBase = (): string | null => {
        const errNombre = validarNombre(form.nombre, 'nombre')
        if (errNombre) return errNombre
        if (!/^[a-zA-Z0-9._-]{3,50}$/.test(form.username.trim())) {
            return 'El usuario debe tener entre 3 y 50 caracteres (letras, números, . _ -)'
        }
        return null
    }

    const crear = async () => {
        if (guardando) return
        const err = validarBase()
        if (err) return setErrorForm(err)
        const errPass = validarPassword(form.password)
        if (errPass) return setErrorForm(errPass)

        setGuardando(true)
        setErrorForm(null)
        try {
            const creado = await usuarioService.crear({
                nombre: form.nombre.trim(),
                username: form.username.trim().toLowerCase(),
                password: form.password,
                rol: form.rol,
            })
            setUsuarios(prev => [...prev, creado])
            onMensaje('Usuario creado')
            setModalTipo(null)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setErrorForm(e instanceof Error ? e.message : 'Error al crear')
        } finally {
            setGuardando(false)
        }
    }

    const actualizar = async () => {
        if (guardando || !seleccion) return
        const err = validarBase()
        if (err) return setErrorForm(err)

        setGuardando(true)
        setErrorForm(null)
        try {
            const dto: UsuarioUpdate = {
                nombre: form.nombre.trim(),
                username: form.username.trim().toLowerCase(),
                rol: form.rol,
                activo: form.activo,
            }
            const eraMiCuenta = esMiCuenta(seleccion)
            const cambioCredencialPropia = eraMiCuenta && (
                dto.username !== seleccion.username.toLowerCase() ||
                dto.rol !== seleccion.rol ||
                !dto.activo
            )

            const actualizado = await usuarioService.actualizar(seleccion.id, dto)
            setUsuarios(prev => prev.map(u => u.id === seleccion.id ? actualizado : u))
            setModalTipo(null)

            if (cambioCredencialPropia) {
                logout()
                return
            }
            onMensaje('Usuario actualizado')
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setErrorForm(e instanceof Error ? e.message : 'Error al actualizar')
        } finally {
            setGuardando(false)
        }
    }

    const resetPassword = async () => {
        if (guardando || !seleccion) return
        const errPass = validarPassword(form.password)
        if (errPass) return setErrorForm(errPass)

        setGuardando(true)
        setErrorForm(null)
        try {
            const eraMiCuenta = esMiCuenta(seleccion)
            const actualizado = await usuarioService.resetPassword(seleccion.id, form.password)
            setUsuarios(prev => prev.map(u => u.id === seleccion.id ? actualizado : u))
            setModalTipo(null)

            if (eraMiCuenta) {
                logout()
                return
            }
            onMensaje('Contraseña actualizada y sesiones cerradas')
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setErrorForm(e instanceof Error ? e.message : 'Error al actualizar')
        } finally {
            setGuardando(false)
        }
    }

    const ejecutarConfirmacion = async () => {
        if (!confirmAccion || procesandoConfirm) return
        setProcesandoConfirm(true)
        setError(null)
        try {
            if (confirmAccion.tipo === 'estado') {
                const u = confirmAccion.usuario
                const nuevoActivo = !u.activo
                const actualizado = await usuarioService.actualizar(u.id, {
                    nombre: u.nombre,
                    username: u.username,
                    rol: u.rol,
                    activo: nuevoActivo,
                })
                setUsuarios(prev => prev.map(item => item.id === u.id ? actualizado : item))
                onMensaje(nuevoActivo ? `${u.nombre} activado` : `${u.nombre} desactivado`)
                setConfirmAccion(null)
            } else {
                const u = confirmAccion.usuario
                const eraMiCuenta = esMiCuenta(u)
                const { revocadas } = await usuarioService.cerrarSesiones(u.id)
                setUsuarios(prev => prev.map(item =>
                    item.id === u.id ? { ...item, sesionesActivas: 0 } : item
                ))
                setConfirmAccion(null)
                if (eraMiCuenta) {
                    logout()
                    return
                }
                onMensaje(
                    revocadas > 0
                        ? `Se cerraron ${revocadas} ${revocadas === 1 ? 'sesión' : 'sesiones'} de ${u.nombre}`
                        : `${u.nombre} no tenía sesiones activas`
                )
            }
        } catch (e: unknown) {
            if (!esSesionExpirada(e)) {
                setError(e instanceof Error ? e.message : 'No se pudo completar la acción')
            }
            setConfirmAccion(null)
        } finally {
            setProcesandoConfirm(false)
        }
    }

    const puedeDesactivar = (u: Usuario) => {
        if (!u.activo) return true
        if (esMiCuenta(u)) return false
        if (u.rol === 'ADMIN' && stats.adminsActivos <= 1) return false
        return true
    }

    return (
        <div className="flex flex-col lg:h-full lg:min-h-0 gap-4">

            {/* ── KPIs del equipo ─────────────────────────────────── */}
            {cargadoInicial && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 flex-shrink-0">
                    <div className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="t-label">Equipo activo</div>
                        <div className="text-[18px] sm:text-[20px] font-semibold font-mono text-ink mt-0.5">
                            {stats.activos}
                            <span className="text-[12px] font-normal text-gray-400"> / {stats.total}</span>
                        </div>
                    </div>
                    <div className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="t-label">Administradores</div>
                        <div className="text-[18px] sm:text-[20px] font-semibold font-mono text-ink mt-0.5">
                            {stats.admins}
                        </div>
                    </div>
                    <div className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="t-label">Operación diaria</div>
                        <div className="text-[12px] sm:text-[13px] font-medium text-ink mt-1.5">
                            {stats.recepcion} recepción · {stats.limpieza} limpieza
                        </div>
                    </div>
                    <div className="t-card px-3 sm:px-4 py-2.5 sm:py-3">
                        <div className="t-label">Sesiones activas</div>
                        <div className={`text-[18px] sm:text-[20px] font-semibold font-mono mt-0.5 ${
                            stats.sesiones > 0 ? 'text-emerald-600' : 'text-gray-400'
                        }`}>
                            {stats.sesiones}
                        </div>
                    </div>
                </div>
            )}

            {/* ── Filtros y barra de acciones ─────────────────────── */}
            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                <div className="t-seg">
                    {([
                        { id: 'TODOS',         label: 'Todos'     },
                        { id: 'ADMIN',         label: 'Admin'     },
                        { id: 'RECEPCIONISTA', label: 'Recepción' },
                        { id: 'LIMPIEZA',      label: 'Limpieza'  },
                    ] as { id: FiltroRol; label: string }[]).map(f => (
                        <button
                            key={f.id}
                            type="button"
                            onClick={() => setFiltroRol(f.id)}
                            className={`t-seg-btn ${filtroRol === f.id ? 't-seg-btn--active' : ''}`}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>

                <select
                    aria-label="Filtrar por estado"
                    value={filtroEstado}
                    onChange={e => setFiltroEstado(e.target.value as FiltroEstado)}
                    className="t-input w-full sm:w-auto sm:min-w-[125px]"
                >
                    <option value="TODOS">Todos</option>
                    <option value="ACTIVOS">Solo activos</option>
                    <option value="INACTIVOS">Solo inactivos</option>
                </select>

                <input
                    type="text"
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                    placeholder="Buscar por nombre, usuario o rol..."
                    aria-label="Buscar usuarios"
                    autoComplete="off"
                    name="buscar-usuarios"
                    className="t-input flex-1 min-w-40"
                />

                <ToolbarActions
                    onRefresh={() => cargar(true).then(ok => { if (ok) onMensaje('Usuarios actualizados') })}
                    cargando={refrescando}
                    refreshAriaLabel="Actualizar usuarios"
                    crear={{ onClick: abrirCrear, label: '+ Usuario' }}
                />
            </div>

            {error && (
                <ErrorBanner onRetry={() => void cargar(false)}>{error}</ErrorBanner>
            )}

            <div className="overflow-x-auto lg:flex-1 lg:min-h-0 lg:overflow-auto t-card">
                {!cargadoInicial ? (
                    <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                        <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                        Cargando usuarios...
                    </div>
                ) : filtrados.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <IconUsers className="w-7 h-7 opacity-25" />
                        <div className="text-[13px]">No hay usuarios que coincidan</div>
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-fog/80 backdrop-blur-sm border-b border-gray-200/60">
                                {['Nombre', 'Usuario', 'Rol', 'Último acceso', 'Estado', '']
                                    .map((col, i) => (
                                        <th key={i} className="t-th">{col}</th>
                                    ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                            {filtrados.map(u => {
                                const propio = esMiCuenta(u)
                                const permitirToggle = puedeDesactivar(u)
                                return (
                                    <tr key={u.id}
                                        className="bg-white hover:bg-gray-50/80 transition-colors">
                                        <td className="t-td font-medium whitespace-nowrap text-ink">
                                            <span className="inline-flex items-center gap-1.5">
                                                <span>{u.nombre}</span>
                                                {propio && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand/10 text-brand font-semibold">
                                                        Tú
                                                    </span>
                                                )}
                                            </span>
                                        </td>
                                        <td className="t-td font-mono text-gray-400 whitespace-nowrap">
                                            {u.username}
                                        </td>
                                        <td className="t-td whitespace-nowrap">
                                            <span className={`t-badge ${CONST_ROL[u.rol]}`}>
                                                {capitalizar(LABEL_ROL[u.rol])}
                                            </span>
                                        </td>
                                        <td className="t-td whitespace-nowrap">
                                            <div className="flex items-center gap-2">
                                                <span className="font-mono text-[12px] text-gray-500">
                                                    {u.ultimoAcceso ? formatFechaHora(u.ultimoAcceso) : 'Sin accesos'}
                                                </span>
                                                {u.sesionesActivas > 0 && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                                                        {u.sesionesActivas} activa{u.sesionesActivas === 1 ? '' : 's'}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="t-td whitespace-nowrap">
                                            {u.activo ? (
                                                <span className="text-[11px] text-green-600 font-medium flex items-center gap-1.5">
                                                    <span className="w-1.5 h-1.5 t-dot bg-green-500" />
                                                    Activo
                                                </span>
                                            ) : (
                                                <span className="text-[11px] text-red-500 font-medium flex items-center gap-1.5">
                                                    <span className="w-1.5 h-1.5 t-dot bg-red-500" />
                                                    Inactivo
                                                </span>
                                            )}
                                        </td>
                                        <td className="t-td text-right whitespace-nowrap">
                                            <RowAction
                                                onClick={() => abrirEditar(u)}
                                                title="Editar usuario"
                                            >
                                                Editar
                                            </RowAction>
                                            <RowAction
                                                onClick={() => abrirPassword(u)}
                                                title="Cambiar contraseña"
                                            >
                                                Contraseña
                                            </RowAction>
                                            {u.sesionesActivas > 0 && (
                                                <RowAction
                                                    onClick={() => setConfirmAccion({ tipo: 'sesiones', usuario: u })}
                                                    color="gris"
                                                    title="Cerrar todas las sesiones activas de este usuario"
                                                >
                                                    Cerrar sesiones
                                                </RowAction>
                                            )}
                                            <RowAction
                                                onClick={() => setConfirmAccion({ tipo: 'estado', usuario: u })}
                                                disabled={!permitirToggle}
                                                color={u.activo ? 'gris' : 'verde'}
                                                title={
                                                    !permitirToggle
                                                        ? 'No puedes desactivar tu propia cuenta ni al último administrador'
                                                        : u.activo
                                                            ? 'Desactivar cuenta'
                                                            : 'Reactivar cuenta'
                                                }
                                            >
                                                {u.activo ? 'Desactivar' : 'Activar'}
                                            </RowAction>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="text-[11px] text-gray-400 text-right flex-shrink-0">
                {filtrados.length} de {usuarios.length} usuarios
            </div>

            <Modal abierto={modalTipo === 'crear'} titulo="Nuevo usuario"
                   onCerrar={() => { if (!guardando) setModalTipo(null) }}>
                <FormUsuario
                    nombre={form.nombre} username={form.username}
                    password={form.password} rol={form.rol}
                    onChange={setForm}
                    errorForm={errorForm}
                    guardando={guardando}
                    accionTexto="Crear usuario"
                    onGuardar={crear}
                    onCerrar={() => setModalTipo(null)}
                    mostrarPassword
                />
            </Modal>

            <Modal abierto={modalTipo === 'editar'} titulo="Editar usuario"
                   onCerrar={() => { if (!guardando) setModalTipo(null) }}>
                <FormUsuario
                    nombre={form.nombre} username={form.username}
                    password={form.password} rol={form.rol} activo={form.activo}
                    onChange={setForm}
                    errorForm={errorForm}
                    guardando={guardando}
                    accionTexto="Guardar cambios"
                    onGuardar={actualizar}
                    onCerrar={() => setModalTipo(null)}
                    mostrarActivo
                    avisoPropio={esMiCuenta(seleccion)}
                />
            </Modal>

            <Modal abierto={modalTipo === 'password'}
                   titulo={seleccion ? `Contraseña de ${seleccion.nombre}` : 'Cambiar contraseña'}
                   onCerrar={() => { if (!guardando) setModalTipo(null) }}>
                <FormUsuario
                    nombre={seleccion?.nombre ?? ''}
                    username={seleccion?.username ?? ''}
                    password={form.password} rol={seleccion?.rol ?? 'RECEPCIONISTA'}
                    onChange={setForm}
                    errorForm={errorForm}
                    guardando={guardando}
                    soloPassword
                    accionTexto="Guardar contraseña"
                    onGuardar={resetPassword}
                    onCerrar={() => setModalTipo(null)}
                    avisoPropio={esMiCuenta(seleccion)}
                />
            </Modal>

            <ConfirmModal
                abierto={confirmAccion !== null}
                titulo={
                    confirmAccion?.tipo === 'sesiones'
                        ? `Cerrar sesiones de ${confirmAccion.usuario.nombre}`
                        : confirmAccion?.usuario.activo
                            ? `Desactivar a ${confirmAccion.usuario.nombre}`
                            : `Reactivar a ${confirmAccion?.usuario.nombre ?? ''}`
                }
                mensaje={
                    confirmAccion?.tipo === 'sesiones'
                        ? esMiCuenta(confirmAccion.usuario)
                            ? 'Se cerrarán todas tus sesiones activas, incluyendo esta. Deberás iniciar sesión nuevamente.'
                            : `Se revocarán las ${confirmAccion.usuario.sesionesActivas} sesiones activas de ${confirmAccion.usuario.nombre}. Deberá volver a ingresar con su usuario y contraseña.`
                        : confirmAccion?.usuario.activo
                            ? `${confirmAccion.usuario.nombre} perderá acceso inmediatamente y todas sus sesiones abiertas serán cerradas.`
                            : `${confirmAccion?.usuario.nombre ?? ''} podrá volver a iniciar sesión en el sistema.`
                }
                textoConfirmar={
                    confirmAccion?.tipo === 'sesiones'
                        ? 'Cerrar sesiones'
                        : confirmAccion?.usuario.activo
                            ? 'Desactivar'
                            : 'Activar'
                }
                peligro={confirmAccion?.tipo === 'sesiones' || Boolean(confirmAccion?.usuario.activo)}
                procesando={procesandoConfirm}
                onConfirmar={ejecutarConfirmacion}
                onCancelar={() => setConfirmAccion(null)}
            />
        </div>
    )
}

function FormUsuario({
    nombre, username, password, rol, activo,
    onChange, errorForm, guardando, accionTexto,
    onGuardar, onCerrar, mostrarPassword, mostrarActivo, soloPassword, avisoPropio,
}: {
    nombre: string
    username: string
    password: string
    rol: RolState
    activo?: boolean
    onChange: (f: {
        nombre: string
        username: string
        rol: RolState
        activo: boolean
        password: string
    }) => void
    errorForm: string | null
    guardando: boolean
    accionTexto: string
    onGuardar: () => void
    onCerrar: () => void
    mostrarPassword?: boolean
    mostrarActivo?: boolean
    soloPassword?: boolean
    avisoPropio?: boolean
}) {
    const set = (p: Partial<{
        nombre: string
        username: string
        rol: RolState
        activo: boolean
        password: string
    }>) => onChange({ nombre, username, rol, activo: activo ?? true, password, ...p })

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        onGuardar()
    }

    return (
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
            {avisoPropio && (
                <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[12px]">
                    {soloPassword
                        ? 'Estás cambiando tu propia contraseña. Al guardar se cerrará tu sesión actual.'
                        : 'Si cambias tu usuario, rol o estado, tu sesión se cerrará automáticamente.'}
                </div>
            )}

            {!soloPassword && (
                <>
                    <div>
                        <label className="t-label" htmlFor="us-nombre">
                            Nombre completo *
                        </label>
                        <input
                            id="us-nombre"
                            maxLength={100}
                            value={nombre}
                            onChange={e => set({ nombre: sanitizarNombre(e.target.value) })}
                            autoComplete="off"
                            autoFocus
                            className="t-input"
                        />
                    </div>

                    <div>
                        <label className="t-label" htmlFor="us-username">
                            Usuario *
                        </label>
                        <input
                            id="us-username"
                            type="text"
                            maxLength={50}
                            value={username}
                            onChange={e => set({ username: e.target.value })}
                            autoComplete="off"
                            className="t-input"
                        />
                    </div>

                    <div>
                        <label className="t-label" htmlFor="us-rol">
                            Rol *
                        </label>
                        <select
                            id="us-rol"
                            value={rol}
                            onChange={e => set({ rol: e.target.value as RolState })}
                            className="t-input"
                        >
                            {ROLES.map(r => (
                                <option key={r} value={r}>{LABEL_ROL[r]}</option>
                            ))}
                        </select>
                    </div>
                </>
            )}

            {mostrarActivo && (
                <label className="flex items-center gap-2 text-[13px] text-gray-600 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={activo ?? true}
                        onChange={e => set({ activo: e.target.checked })}
                        className="w-4 h-4 accent-apple"
                    />
                    Usuario activo (puede iniciar sesión)
                </label>
            )}

            {(mostrarPassword || soloPassword) && (
                <div>
                    <label className="t-label" htmlFor="us-pass">
                        Contraseña nueva * (mín. 6 caracteres)
                    </label>
                    <input
                        id="us-pass"
                        type="password"
                        maxLength={72}
                        value={password}
                        onChange={e => set({ password: e.target.value })}
                        autoComplete="new-password"
                        name="nueva-password"
                        autoFocus={soloPassword}
                        className="t-input"
                    />
                </div>
            )}

            {errorForm && (
                <ErrorBanner variante="sm">{errorForm}</ErrorBanner>
            )}

            <FormActions
                onCancelar={onCerrar}
                guardando={guardando}
                texto={accionTexto}
                textoGuardando="Guardando..."
                minAncho="min-w-[110px]"
                submit
            />
        </form>
    )
}
