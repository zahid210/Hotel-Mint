import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { IconX } from './Icons'

interface Props {
    abierto: boolean
    titulo:  string
    onCerrar: () => void
    children: ReactNode
}

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Modal({ abierto, titulo, onCerrar, children }: Props) {
    const tituloId = useId()
    const dialogRef = useRef<HTMLDivElement>(null)
    const onCerrarRef = useRef(onCerrar)

    useEffect(() => {
        onCerrarRef.current = onCerrar
    }, [onCerrar])

    useEffect(() => {
        if (!abierto) return
        const previo = document.activeElement as HTMLElement | null
        const anteriorOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'

        // Enfocar el primer elemento interactivo si ninguno tiene autoFocus ya activo
        const raf = window.requestAnimationFrame(() => {
            const cont = dialogRef.current
            if (!cont) return
            if (!cont.contains(document.activeElement)) {
                const focusables = cont.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
                if (focusables.length > 0) {
                    focusables[0].focus()
                } else {
                    cont.focus()
                }
            }
        })

        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation()
                onCerrarRef.current()
                return
            }
            if (e.key === 'Tab') {
                const cont = dialogRef.current
                if (!cont) return
                const focusables = Array.from(
                    cont.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
                ).filter(el => el.offsetParent !== null)
                if (focusables.length === 0) {
                    e.preventDefault()
                    return
                }
                const primero = focusables[0]
                const ultimo = focusables[focusables.length - 1]
                if (e.shiftKey && document.activeElement === primero) {
                    e.preventDefault()
                    ultimo.focus()
                } else if (!e.shiftKey && document.activeElement === ultimo) {
                    e.preventDefault()
                    primero.focus()
                }
            }
        }
        document.addEventListener('keydown', onKey, true)
        return () => {
            window.cancelAnimationFrame(raf)
            document.removeEventListener('keydown', onKey, true)
            document.body.style.overflow = anteriorOverflow
            if (previo && typeof previo.focus === 'function') {
                previo.focus()
            }
        }
    }, [abierto])

    if (!abierto) return null

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fadeIn"
            role="dialog"
            aria-modal="true"
            aria-labelledby={tituloId}
        >
            {/* Backdrop — recibe directamente el clic externo para cerrar el modal */}
            <div
                aria-hidden="true"
                onClick={() => onCerrarRef.current()}
                className="absolute inset-0 bg-black/40 backdrop-blur-md"
            />

            <div
                ref={dialogRef}
                tabIndex={-1}
                className="relative glass-strong rounded-lg
                          w-full max-w-md p-6 max-h-[90vh] overflow-y-auto
                          shadow-modal animate-slideUp focus:outline-none"
            >
                <div className="flex items-center justify-between mb-6">
                    <h2 id={tituloId} className="text-[15px] font-semibold text-ink">
                        {titulo}
                    </h2>
                    <button
                        type="button"
                        onClick={() => onCerrarRef.current()}
                        aria-label="Cerrar"
                        className="w-7 h-7 flex items-center justify-center t-dot
                                   bg-gray-100 text-gray-500 hover:bg-gray-200
                                   hover:text-ink transition-colors"
                    >
                        <IconX className="w-3.5 h-3.5" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    )
}
