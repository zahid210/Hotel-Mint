import { useState, useCallback, useRef, useEffect, lazy, Suspense } from 'react'
import type { ComponentType, SVGProps } from 'react'
import { useAuthStore } from '@/store/useAuthStore'
import { authService } from '@/services/authService'
import { useThemeStore, aplicarTema, esOscuro } from '@/store/useThemeStore'
import { PrivateRoute } from '@/components/PrivateRoute'
import { Modal } from '@/components/Modal'
import { type Pagina, leerPaginaDeUbicacion, rutaDePagina } from '@/lib/rutas'
import { useEventosTiempoReal, type TemaTiempoReal } from '@/lib/useEventosTiempoReal'
import type { Reserva } from '@/services/reservaService'
import {
    IconDashboard, IconCalendar, IconSparkles, IconBell,
    IconBarChart, IconBed, IconStore, IconUsers, IconShieldCheck,
    IconPlus, IconLogOut, IconMenu, IconSun, IconMoon,
} from '@/components/Icons'
const DashboardPage = lazy(() =>
    import('@/features/dashboard/DashboardPage').then(m => ({ default: m.DashboardPage }))
)
const ReservasPage = lazy(() =>
    import('@/features/reservas/ReservasPage').then(m => ({ default: m.ReservasPage }))
)
const NuevaReservaForm = lazy(() =>
    import('@/features/reservas/NuevaReservaForm').then(m => ({ default: m.NuevaReservaForm }))
)
const NuevoPedidoModal = lazy(() =>
    import('@/features/pedidos/components/NuevoPedidoModal').then(m => ({ default: m.NuevoPedidoModal }))
)

const LimpiezaPage = lazy(() =>
    import('@/features/limpieza/LimpiezaPage').then(m => ({ default: m.LimpiezaPage }))
)
const ReportesPage = lazy(() =>
    import('@/features/reportes/ReportesPage').then(m => ({ default: m.ReportesPage }))
)
const PedidosPage = lazy(() =>
    import('@/features/pedidos/PedidosPage').then(m => ({ default: m.PedidosPage }))
)
const MenuPage = lazy(() =>
    import('@/features/menu/MenuPage').then(m => ({ default: m.MenuPage }))
)
const HabitacionesPage = lazy(() =>
    import('@/features/habitaciones/HabitacionesPage').then(m => ({ default: m.HabitacionesPage }))
)
const UsuariosPage = lazy(() =>
    import('@/features/usuarios/UsuariosPage').then(m => ({ default: m.UsuariosPage }))
)
const AuditoriasPage = lazy(() =>
    import('@/features/auditorias/AuditoriasPage').then(m => ({ default: m.AuditoriasPage }))
)

type Rol = 'ADMIN' | 'RECEPCIONISTA' | 'LIMPIEZA'

interface NavItem {
    id:    Pagina
    icon:  ComponentType<SVGProps<SVGSVGElement>>
    label: string
    roles: Rol[]
}

const TITULOS: Record<Pagina, string> = {
    dashboard:    'Estado de habitaciones',
    reservas:     'Reservas',
    limpieza:     'Control de limpieza',
    pedidos:      'Pedidos y consumo',
    habitaciones: 'Habitaciones',
    menu:         'Tienda del hotel',
    reportes:     'Reportes',
    usuarios:     'Usuarios',
    auditorias:   'Auditoría',
}

const LABEL_ROL: Record<Rol, string> = {
    ADMIN:         'Administrador',
    RECEPCIONISTA: 'Recepcionista',
    LIMPIEZA:      'Limpieza',
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard',    icon: IconDashboard,   label: 'Dashboard',    roles: ['RECEPCIONISTA'] },
  { id: 'reservas',     icon: IconCalendar,    label: 'Reservas',     roles: ['RECEPCIONISTA'] },
  { id: 'limpieza',     icon: IconSparkles,    label: 'Limpieza',     roles: ['RECEPCIONISTA', 'LIMPIEZA'] },
  { id: 'pedidos',      icon: IconBell,        label: 'Pedidos',      roles: ['RECEPCIONISTA'] },
  { id: 'reportes',     icon: IconBarChart,    label: 'Reportes',     roles: ['ADMIN'] },
  { id: 'habitaciones', icon: IconBed,         label: 'Habitaciones', roles: ['ADMIN'] },
  { id: 'menu',         icon: IconStore,       label: 'Tienda',       roles: ['ADMIN'] },
  { id: 'usuarios',     icon: IconUsers,       label: 'Usuarios',     roles: ['ADMIN'] },
  { id: 'auditorias',   icon: IconShieldCheck, label: 'Auditoría',    roles: ['ADMIN'] },
]

function leerPaginaDeRuta(): Pagina {
  if (typeof window === 'undefined') return 'dashboard'
  return leerPaginaDeUbicacion(window.location.pathname, window.location.hash) ?? 'dashboard'
}

// ── App principal ─────────────────────────────────────────────
export default function App() {
  const { nombre, rol, isAuth, logout } = useAuthStore()
  const { tema, toggle } = useThemeStore()
  const [pagina,          setPagina]          = useState<Pagina>(leerPaginaDeRuta)
  const [visitadas,       setVisitadas]       = useState<Set<Pagina>>(() => new Set([leerPaginaDeRuta()]))
  const [modalAbierto,    setModalAbierto]    = useState(false)
  const [habInicialRes,   setHabInicialRes]   = useState<number | null>(null)
  const [walkInInicial,   setWalkInInicial]   = useState(false)
  const [pedidoReserva,   setPedidoReserva]   = useState<Reserva | null>(null)
  const [mensaje,         setMensaje]         = useState<string | null>(null)
  const [sidebarAbierto,  setSidebarAbierto]  = useState(false)
  const [senales, setSenales] = useState({
    habitaciones: 0,
    reservas:     0,
    pedidos:      0,
    menu:         0,
    usuarios:     0,
    reportes:     0,
    auditorias:   0,
  })

  const timerToast = useRef<number | undefined>(undefined)
  const prevAuthRef = useRef(isAuth)

  const mostrarMensaje = useCallback((texto: string) => {
    setMensaje(texto)
    if (timerToast.current !== undefined) window.clearTimeout(timerToast.current)
    timerToast.current = window.setTimeout(() => {
      setMensaje(null)
      timerToast.current = undefined
    }, 3000)
  }, [])

  // Sincroniza navegación con History API (soporta recarga y botón Atrás/Adelante).
  useEffect(() => {
    const onPopState = () => setPagina(leerPaginaDeRuta())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Re-aplica el tema cuando cambia la preferencia del sistema.
  useEffect(() => {
    aplicarTema(tema)
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => { if (useThemeStore.getState().tema === 'system') aplicarTema('system') }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [tema])

  useEffect(() => () => {
    if (timerToast.current !== undefined) window.clearTimeout(timerToast.current)
  }, [])

  const abrirModal = useCallback((habitacionId?: number, walkIn = false) => {
    setHabInicialRes(typeof habitacionId === 'number' ? habitacionId : null)
    setWalkInInicial(Boolean(walkIn))
    setModalAbierto(true)
  }, [])
  const cerrarModal = useCallback(() => {
    setModalAbierto(false)
    setHabInicialRes(null)
    setWalkInInicial(false)
  }, [])
  const abrirPedidoParaReserva = useCallback((reserva: Reserva) => {
    setPedidoReserva(reserva)
  }, [])
  const notificarCambioReservas = useCallback(() => {
    setSenales(prev => ({
      ...prev,
      habitaciones: prev.habitaciones + 1,
      reservas:     prev.reservas + 1,
      pedidos:      prev.pedidos + 1,
    }))
  }, [])
  const handleTemasRealtime = useCallback((temas: TemaTiempoReal[]) => {
    setSenales(prev => {
      const next = { ...prev }
      let cambio = false
      for (const t of temas) {
        if (t === 'habitaciones') { next.habitaciones += 1; cambio = true }
        else if (t === 'reservas' || t === 'pagos') { next.reservas += 1; cambio = true }
        else if (t === 'pedidos') { next.pedidos += 1; cambio = true }
        else if (t === 'menu') { next.menu += 1; cambio = true }
        else if (t === 'usuarios') { next.usuarios += 1; cambio = true }
        else if (t === 'reportes') { next.reportes += 1; cambio = true }
        else if (t === 'auditorias') { next.auditorias += 1; cambio = true }
      }
      return cambio ? next : prev
    })
  }, [])
  useEventosTiempoReal(isAuth, handleTemasRealtime)
  const onLoginExitoso = useCallback(() => mostrarMensaje('Sesión iniciada'), [mostrarMensaje])

  const handleLogout = useCallback(async () => {
    try {
      await authService.logout()
    } catch {
      // Aunque falle la red, se limpia el estado local.
    } finally {
      setVisitadas(new Set())
      setModalAbierto(false)
      setPedidoReserva(null)
      setSidebarAbierto(false)
      setMensaje(null)
      if (window.location.pathname !== '/' || window.location.hash) {
        window.history.replaceState(null, '', '/')
      }
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const canal = new BroadcastChannel('hotel-mint-auth')
          canal.postMessage({ tipo: 'LOGOUT' })
          canal.close()
        } catch {
          // Navegador sin soporte completo
        }
      }
      logout()
    }
  }, [logout])

  // Sincroniza cierre de sesión entre pestañas del mismo navegador
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const canal = new BroadcastChannel('hotel-mint-auth')
    canal.onmessage = (ev: MessageEvent<{ tipo?: string }>) => {
      if (ev.data?.tipo === 'LOGOUT') {
        setModalAbierto(false)
        setSidebarAbierto(false)
        setMensaje(null)
        setVisitadas(new Set())
        logout()
      }
    }
    return () => canal.close()
  }, [logout])

  // Cierra drawer móvil con Escape
  useEffect(() => {
    if (!sidebarAbierto) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarAbierto(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [sidebarAbierto])

  const rolEfectivo = rol as Rol | null
  const paginaEfectiva: Pagina = rolEfectivo
      ? (NAV_ITEMS.some(item => item.id === pagina && item.roles.includes(rolEfectivo))
          ? pagina
          : (NAV_ITEMS.find(item => item.roles.includes(rolEfectivo))?.id ?? 'dashboard'))
      : pagina

  useEffect(() => {
    if (!isAuth || !rolEfectivo) {
      setVisitadas(prev => (prev.size === 0 ? prev : new Set()))
      return
    }
    setVisitadas(prev => {
      if (prev.has(paginaEfectiva)) return prev
      const siguiente = new Set(prev)
      siguiente.add(paginaEfectiva)
      return siguiente
    })
  }, [isAuth, rolEfectivo, paginaEfectiva])

  useEffect(() => {
    const cerroSesion = prevAuthRef.current && !isAuth
    prevAuthRef.current = isAuth
    if (!isAuth || !rolEfectivo) {
      document.title = 'Hotel Mint — Back-office'
      if (cerroSesion) {
        setModalAbierto(false)
        setSidebarAbierto(false)
        setMensaje(null)
        if (window.location.pathname !== '/' || window.location.hash) {
          window.history.replaceState(null, '', '/')
        }
      }
      return
    }
    document.title = `${TITULOS[paginaEfectiva]} — Hotel Mint`
    const esperado = rutaDePagina(paginaEfectiva)
    if (window.location.pathname !== esperado || window.location.hash) {
      window.history.replaceState({ pagina: paginaEfectiva }, '', esperado)
    }
  }, [isAuth, rolEfectivo, paginaEfectiva])

  const handleNavClick = (id: Pagina) => {
    setPagina(id)
    const destino = rutaDePagina(id)
    if (window.location.pathname !== destino || window.location.hash) {
      window.history.pushState({ pagina: id }, '', destino)
    }
    setSidebarAbierto(false)
  }

  const esAdmin = rol === 'ADMIN'
  const esRecepcionista = rol === 'RECEPCIONISTA'
  const navVisibles = NAV_ITEMS.filter(item => rolEfectivo ? item.roles.includes(rolEfectivo) : false)
  const tieneSidebar = navVisibles.length > 1
  const montada = (id: Pagina) => paginaEfectiva === id || visitadas.has(id)

  return (
      <PrivateRoute onLogin={onLoginExitoso}>

        <div className="flex h-[100dvh] overflow-hidden">

          {/* Overlay oscuro del sidebar en móvil */}
          {tieneSidebar && sidebarAbierto && (
              <div
                  aria-hidden="true"
                  className="lg:hidden fixed inset-0 z-30 animate-backdrop-enter"
                  onClick={() => setSidebarAbierto(false)}
              />
          )}

          {/* ── Sidebar (solo roles con más de 1 módulo) ──────── */}
          {tieneSidebar && (
          <aside className={[
            'w-60 flex-shrink-0 glass border-r shadow-none',
            'flex flex-col',
            'fixed inset-y-0 left-0 z-40 transition-transform duration-200 ease-out',
            'lg:relative lg:translate-x-0',
            'lg:border-r',
            sidebarAbierto ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
          ].join(' ')}>

            {/* Logo */}
            <div className="px-5 pt-6 pb-5">
              <div>
                <div className="text-[13px] font-semibold tracking-tight text-ink leading-tight">
                  Hotel Mint
                </div>
                <div className="text-[11px] text-gray-400 font-medium">
                  Back-office
                </div>
              </div>
            </div>

            {/* Navegación */}
            <nav aria-label="Navegación principal" className="px-3 flex-1 overflow-y-auto">
              <div className="text-[10px] font-semibold uppercase tracking-wider
                              text-gray-400 px-3 pt-2 pb-1">
                Menú
              </div>
              {navVisibles.map(item => {
                    const on = paginaEfectiva === item.id
                    const Icon = item.icon
                    return (
                      <button
                          key={item.id}
                          type="button"
                          aria-current={on ? 'page' : undefined}
                          onClick={() => handleNavClick(item.id)}
                          className={`group w-full text-left pl-3 pr-3 py-2 rounded-md text-[13px] mb-0.5
                               flex items-center gap-2.5 transition-colors duration-200 ease-out relative
                               ${on
                                  ? 'bg-brand-soft text-brand font-medium'
                                  : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'}`}
                      >
                        {on && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2
                                           w-[3px] h-4 rounded-full bg-brand" />
                        )}
                        <Icon className={`w-4 h-4 flex-shrink-0
                                         ${on ? 'text-brand' : 'text-gray-400 group-hover:text-gray-600'}`} />
                        {item.label}
                      </button>
                    )
                  })}

              {esRecepcionista && (
                  <button
                      type="button"
                      onClick={() => { abrirModal(); setSidebarAbierto(false) }}
                      className="t-btn-primary w-full mt-3"
                  >
                    <IconPlus className="w-3.5 h-3.5" /> Nueva reserva
                  </button>
              )}
            </nav>

            {/* Usuario */}
            <div className="p-4 border-t border-gray-200">
              <div className="min-w-0 mb-3">
                <div className="text-[12px] font-medium truncate text-ink">{nombre}</div>
                <div className="text-[11px] text-gray-400">
                  {rolEfectivo ? LABEL_ROL[rolEfectivo] : ''}
                </div>
              </div>
              <button
                  type="button"
                  onClick={() => { void handleLogout() }}
                  className="inline-flex items-center gap-1.5 text-[12px] text-gray-400 hover:text-brand transition-colors"
              >
                <IconLogOut className="w-3.5 h-3.5" />
                Cerrar sesión
              </button>
            </div>
          </aside>
          )}

          {/* ── Main ──────────────────────────────────────────── */}
          <main className="flex-1 flex flex-col overflow-hidden min-w-0">
            <header className="bg-white border-b border-gray-200
                             px-4 lg:px-7 py-3.5 flex items-center justify-between flex-shrink-0 gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {tieneSidebar ? (
                  <button
                      type="button"
                      className="lg:hidden text-gray-500 hover:text-ink p-1 -ml-1 rounded-md"
                      onClick={() => setSidebarAbierto(!sidebarAbierto)}
                      aria-label={sidebarAbierto ? 'Cerrar menú' : 'Abrir menú'}
                      aria-expanded={sidebarAbierto}
                  >
                    <IconMenu className="w-5 h-5" />
                  </button>
                ) : (
                  <span className="text-[12px] font-semibold text-brand bg-brand-soft px-2 py-0.5 rounded-md flex-shrink-0">
                    Hotel Mint
                  </span>
                )}
                <h1
                    key={paginaEfectiva}
                    className="text-[17px] font-semibold tracking-tight text-ink truncate animate-fadeIn"
                >
                  {TITULOS[paginaEfectiva] ?? 'Back-office'}
                </h1>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {!tieneSidebar && (
                  <>
                    <span className="hidden sm:inline text-[12px] text-gray-500 font-medium truncate max-w-[140px]">
                      {nombre}
                    </span>
                    <button
                        type="button"
                        onClick={() => { void handleLogout() }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12px] text-gray-500 hover:text-brand hover:bg-gray-100 transition-colors"
                    >
                      <IconLogOut className="w-3.5 h-3.5" />
                      <span>Salir</span>
                    </button>
                  </>
                )}
                <button
                    type="button"
                    onClick={toggle}
                    aria-label="Cambiar tema"
                    title="Cambiar tema"
                    className="w-8 h-8 flex items-center justify-center rounded-md
                               text-gray-500 hover:text-ink
                               hover:bg-gray-100 transition-colors flex-shrink-0"
                >
                  {esOscuro(tema) ? <IconSun className="w-4 h-4" /> : <IconMoon className="w-4 h-4" />}
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto lg:overflow-hidden p-3.5 sm:p-4 lg:p-6">
              {esRecepcionista && montada('dashboard') && (
                  <div className={paginaEfectiva === 'dashboard' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando habitaciones..." />}>
                      <DashboardPage
                          onNuevaReserva={abrirModal}
                          onNuevoPedido={abrirPedidoParaReserva}
                          onMensaje={mostrarMensaje}
                          refreshSignal={senales.habitaciones + senales.reservas + senales.pedidos}
                          activa={paginaEfectiva === 'dashboard'}
                      />
                    </Suspense>
                  </div>
              )}
              {!esAdmin && montada('limpieza') && (
                  <div className={paginaEfectiva === 'limpieza' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando limpieza..." />}>
                      <LimpiezaPage
                          onMensaje={mostrarMensaje}
                          refreshSignal={senales.habitaciones + senales.reservas}
                          activa={paginaEfectiva === 'limpieza'}
                      />
                    </Suspense>
                  </div>
              )}
              {esRecepcionista && montada('reservas') && (
                  <div className={paginaEfectiva === 'reservas' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando reservas..." />}>
                      <ReservasPage
                          onNuevaReserva={() => abrirModal()}
                          onNuevoPedido={abrirPedidoParaReserva}
                          onMensaje={mostrarMensaje}
                          refreshSignal={senales.reservas + senales.habitaciones + senales.pedidos}
                          activa={paginaEfectiva === 'reservas'}
                      />
                    </Suspense>
                  </div>
              )}
              {esRecepcionista && montada('pedidos') && (
                  <div className={paginaEfectiva === 'pedidos' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando pedidos..." />}>
                      <PedidosPage
                          onMensaje={mostrarMensaje}
                          onCambio={notificarCambioReservas}
                          refreshSignal={senales.pedidos + senales.menu + senales.reservas}
                          activa={paginaEfectiva === 'pedidos'}
                      />
                    </Suspense>
                  </div>
              )}
              {esAdmin && montada('reportes') && (
                  <div className={paginaEfectiva === 'reportes' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando reportes..." />}>
                      <ReportesPage
                          refreshSignal={senales.reportes}
                          activa={paginaEfectiva === 'reportes'}
                      />
                    </Suspense>
                  </div>
              )}
              {esAdmin && montada('habitaciones') && (
                  <div className={paginaEfectiva === 'habitaciones' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando habitaciones..." />}>
                      <HabitacionesPage
                          onMensaje={mostrarMensaje}
                          onCambio={notificarCambioReservas}
                          refreshSignal={senales.habitaciones}
                          activa={paginaEfectiva === 'habitaciones'}
                      />
                    </Suspense>
                  </div>
              )}
              {esAdmin && montada('menu') && (
                  <div className={paginaEfectiva === 'menu' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando tienda..." />}>
                      <MenuPage
                          onMensaje={mostrarMensaje}
                          refreshSignal={senales.menu + senales.pedidos}
                          activa={paginaEfectiva === 'menu'}
                      />
                    </Suspense>
                  </div>
              )}
              {esAdmin && montada('usuarios') && (
                  <div className={paginaEfectiva === 'usuarios' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando usuarios..." />}>
                      <UsuariosPage
                          onMensaje={mostrarMensaje}
                          refreshSignal={senales.usuarios}
                          activa={paginaEfectiva === 'usuarios'}
                      />
                    </Suspense>
                  </div>
              )}
              {esAdmin && montada('auditorias') && (
                  <div className={paginaEfectiva === 'auditorias' ? 'lg:h-full animate-viewEnter' : 'hidden'}>
                    <Suspense fallback={<Fallback texto="Cargando auditoría..." />}>
                      <AuditoriasPage
                          refreshSignal={senales.auditorias}
                          activa={paginaEfectiva === 'auditorias'}
                      />
                    </Suspense>
                  </div>
              )}
            </div>
          </main>

          {/* ── Modal único Nueva Reserva (Recepción) ─────────── */}
          {esRecepcionista && (
              <Modal
                  abierto={modalAbierto}
                  titulo={walkInInicial ? 'Nueva reserva / Entrada rápida' : 'Nueva reserva'}
                  onCerrar={cerrarModal}
              >
                <Suspense fallback={<Fallback texto="Cargando formulario..." />}>
                  {modalAbierto && (
                      <NuevaReservaForm
                          habitacionInicialId={habInicialRes}
                          walkInInicial={walkInInicial}
                          onSuccess={(creada) => {
                            cerrarModal()
                            notificarCambioReservas()
                            mostrarMensaje(
                                creada?.estado === 'CHECKIN'
                                    ? `Entrada registrada en Hab. ${creada.habitacionNumero}`
                                    : 'Reserva confirmada correctamente'
                            )
                          }}
                      />
                  )}
                </Suspense>
              </Modal>
          )}

          {/* ── Modal rápido Nuevo Pedido desde panel de habitación ── */}
          {esRecepcionista && pedidoReserva && (
              <Suspense fallback={null}>
                <NuevoPedidoModal
                    abierto={pedidoReserva !== null}
                    reservaInicial={pedidoReserva}
                    onCerrar={() => setPedidoReserva(null)}
                    onCreado={(creado) => {
                      setPedidoReserva(null)
                      notificarCambioReservas()
                      mostrarMensaje(
                          creado.estado === 'ENTREGADO'
                              ? `Pedido entregado en Hab. ${creado.habitacionNumero} — sumado al consumo`
                              : `Pedido registrado para Hab. ${creado.habitacionNumero}`
                      )
                    }}
                />
              </Suspense>
          )}

          {/* ── Toast accesible ───────────────────────────────── */}
          {mensaje && (
              <div
                  role="status"
                  aria-live="polite"
                  className="fixed left-1/2 -translate-x-1/2 z-50
                  bg-gray-900 text-gray-50 text-[12px] font-medium
                  px-4 sm:px-5 py-2.5 rounded-lg shadow-modal
                  max-w-[calc(100vw-2rem)] text-center
                  bottom-4 lg:bottom-5 animate-slideUp"
              >
                {mensaje}
              </div>
          )}
        </div>
      </PrivateRoute>
  )
}

function Fallback({ texto }: { texto: string }) {
  return (
      <div className="flex items-center justify-center h-64 text-gray-400 text-[13px] gap-2">
        <span className="w-4 h-4 border-2 border-gray-200 border-t-brand
                         t-spin animate-spin" />
        {texto}
      </div>
  )
}
