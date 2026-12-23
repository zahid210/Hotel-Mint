import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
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

const EXIT_DURATION_MS = 200

export function Modal({ abierto, titulo, onCerrar, children }: Props) {
    const tituloId = useId()
    const dialogRef = useRef<HTMLDivElement>(null)
    const onCerrarRef = useRef(onCerrar)
    const [saliendo, setSaliendo] = useState(false)
    const [prevAbierto, setPrevAbierto] = useState(abierto)

    if (abierto !== prevAbierto) {
        setPrevAbierto(abierto)
        setSaliendo(!abierto)
    }

    useEffect(() => {
        onCerrarRef.current = onCerrar
    }, [onCerrar])

    useEffect(() => {
        if (!saliendo) return
        const timer = window.setTimeout(() => setSaliendo(false), EXIT_DURATION_MS)
        return () => window.clearTimeout(timer)
    }, [saliendo])

    useEffect(() => {
        if (!abierto) return
        const previo = document.activeElement as HTMLElement | null
        const anteriorOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'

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

    if (!abierto && !saliendo) return null

    const contenido = (
        <div
            className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 ${abierto ? '' : 'pointer-events-none'}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={tituloId}
        >
            {/* Backdrop — anima progresivamente opacidad y blur sobre todo el viewport */}
            <div
                aria-hidden="true"
                onClick={() => { if (abierto) onCerrarRef.current() }}
                className={`absolute inset-0 ${abierto ? 'animate-backdrop-enter' : 'animate-backdrop-exit'}`}
            />

            <div
                ref={dialogRef}
                tabIndex={-1}
                className={`relative glass-strong rounded-lg
                          w-full max-w-md p-4 sm:p-6 max-h-[90dvh] overflow-y-auto
                          shadow-modal focus:outline-none
                          ${abierto ? 'animate-modal-enter' : 'animate-modal-exit'}`}
            >
                <div className="flex items-center justify-between gap-2 mb-4 sm:mb-6">
                    <h2 id={tituloId} className="text-[15px] font-semibold text-ink">
                        {titulo}
                    </h2>
                    <button
                        type="button"
                        onClick={() => onCerrarRef.current()}
                        aria-label="Cerrar"
                        className="w-7 h-7 flex-shrink-0 flex items-center justify-center t-dot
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

    return typeof document !== 'undefined'
        ? createPortal(contenido, document.body)
        : contenido
}
