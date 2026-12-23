import { esSesionExpirada } from '@/lib/esErrorSesion'
import { validarPassword } from '@/lib/password'
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { Modal } from '@/components/Modal'
import { RowAction, FormActions, ErrorBanner, ToolbarActions } from '@/components/ui'
import { IconUsers } from '@/components/Icons'
import {
    usuarioService,
    Usuario,
    UsuarioUpdate,
    LABEL_ROL,
} from '@/services/usuarioService'
import { capitalizar, normalizarTexto } from '@/lib/format'

interface Props {
    onMensaje: (texto: string) => void
    activa?: boolean
}

const ROLES = ['ADMIN', 'RECEPCIONISTA', 'LIMPIEZA'] as const
type RolState = typeof ROLES[number]

type ModalTipo = 'crear' | 'editar' | 'password' | null

const CONST_ROL: Record<RolState, string> = {
    ADMIN: 'bg-brand text-white border-transparent',
    RECEPCIONISTA: 'bg-blue-50 text-blue-700 border-blue-200',
    LIMPIEZA: 'bg-teal-50 text-teal-700 border-teal-200',
}

export function UsuariosPage({ onMensaje, activa = true }: Props) {
    const [usuarios,       setUsuarios]       = useState<Usuario[]>([])
    const [cargadoInicial, setCargadoInicial] = useState(false)
    const [refrescando,    setRefrescando]    = useState(false)
    const [error,          setError]          = useState<string | null>(null)
    const [busqueda,       setBusqueda]       = useState('')

    const [modalTipo, setModalTipo] = useState<ModalTipo>(null)
    const [seleccion, setSeleccion] = useState<Usuario | null>(null)
    const [form,      setForm]      = useState<{ nombre: string; username: string;
                                                 rol: RolState; activo: boolean;
                                                 password: string }>({
        nombre: '', username: '', rol: 'RECEPCIONISTA', activo: true, password: '',
    })
    const [guardando, setGuardando] = useState(false)
    const [errorForm, setErrorForm] = useState<string | null>(null)

    const secuencia = useRef(0)
    const yaCargoRef = useRef(false)
    const prevActivaRef = useRef(activa)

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
        if (activa && !prevActivaRef.current && yaCargoRef.current) {
            void cargar(false)
        }
        prevActivaRef.current = activa
    }, [activa, cargar])

    const filtrados = useMemo(() => {
        const q = normalizarTexto(busqueda).trim()
        if (!q) return usuarios
        return usuarios.filter(u =>
            normalizarTexto(u.nombre).includes(q) ||
            normalizarTexto(u.username).includes(q) ||
            normalizarTexto(u.rol).includes(q) ||
            normalizarTexto(LABEL_ROL[u.rol]).includes(q)
        )
    }, [usuarios, busqueda])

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
        if (!form.nombre.trim()) return 'El nombre es obligatorio'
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
            const actualizado = await usuarioService.actualizar(seleccion.id, dto)
            setUsuarios(prev => prev.map(u => u.id === seleccion.id ? actualizado : u))
            onMensaje('Usuario actualizado')
            setModalTipo(null)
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
            await usuarioService.resetPassword(seleccion.id, form.password)
            onMensaje('Contraseña actualizada')
            setModalTipo(null)
        } catch (e: unknown) {
            if (esSesionExpirada(e)) return
            setErrorForm(e instanceof Error ? e.message : 'Error al actualizar')
        } finally {
            setGuardando(false)
        }
    }

    return (
        <div className="flex flex-col h-full min-h-0 gap-4">

            <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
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

            <div className="flex-1 min-h-0 overflow-auto t-card">
                {!cargadoInicial ? (
                    <div className="flex items-center justify-center h-48 text-gray-400 text-[13px] gap-2">
                        <span className="w-4 h-4 border-2 border-gray-200 border-t-apple t-spin animate-spin" />
                        Cargando usuarios...
                    </div>
                ) : filtrados.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
                        <IconUsers className="w-7 h-7 opacity-25" />
                        <div className="text-[13px]">No hay usuarios</div>
                    </div>
                ) : (
                    <table className="w-full border-collapse text-[13px]">
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-fog/80 backdrop-blur-sm border-b border-gray-200/60">
                                {['Nombre', 'Usuario', 'Rol', 'Estado', '']
                                    .map((col, i) => (
                                        <th key={i} className="t-th">{col}</th>
                                    ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100/80">
                            {filtrados.map(u => (
                                <tr key={u.id}
                                    className="bg-white hover:bg-gray-50/80 transition-colors">
                                    <td className="t-td font-medium whitespace-nowrap text-ink">
                                        {u.nombre}
                                    </td>
                                    <td className="t-td font-mono text-gray-400">
                                        {u.username}
                                    </td>
                                    <td className="t-td">
                                        <span className={`t-badge ${CONST_ROL[u.rol]}`}>
                                            {capitalizar(LABEL_ROL[u.rol])}
                                        </span>
                                    </td>
                                    <td className="t-td">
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
                                    </td>
                                </tr>
                            ))}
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
                />
            </Modal>
        </div>
    )
}

function FormUsuario({
    nombre, username, password, rol, activo,
    onChange, errorForm, guardando, accionTexto,
    onGuardar, onCerrar, mostrarPassword, mostrarActivo, soloPassword,
}: {
    nombre: string
    username: string
    password: string
    rol: RolState
    activo?: boolean
    onChange: (f: { nombre: string; username: string; rol: RolState;
                     activo: boolean; password: string }) => void
    errorForm: string | null
    guardando: boolean
    accionTexto: string
    onGuardar: () => void
    onCerrar: () => void
    mostrarPassword?: boolean
    mostrarActivo?: boolean
    soloPassword?: boolean
}) {
    const set = (p: Partial<{ nombre: string; username: string; rol: RolState;
                               activo: boolean; password: string }>) =>
        onChange({ nombre, username, rol, activo: activo ?? true, password, ...p })

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        onGuardar()
    }

    return (
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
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
                            onChange={e => set({ nombre: e.target.value })}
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
