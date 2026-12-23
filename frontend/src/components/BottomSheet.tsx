import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

interface Props {
    ariaLabel: string
    onCerrar: () => void
    children: ReactNode
}

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Panel inferior reutilizable para móvil con cierre por Escape,
 * clic en backdrop y trampa de foco accesible (WCAG 2.1 AA).
 */
export function BottomSheet({ ariaLabel, onCerrar, children }: Props) {
    const sheetRef = useRef<HTMLDivElement>(null)
    const onCerrarRef = useRef(onCerrar)

    useEffect(() => {
        onCerrarRef.current = onCerrar
    }, [onCerrar])

    useEffect(() => {
        const mq = window.matchMedia('(min-width: 1024px)')
        if (mq.matches) return

        const previo = document.activeElement as HTMLElement | null
        const prevOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        sheetRef.current?.focus()

        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation()
                onCerrarRef.current()
                return
            }
            if (e.key === 'Tab') {
                const cont = sheetRef.current
                if (!cont) return
                const focusables = Array.from(
                    cont.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
                ).filter(el => el.offsetParent !== null)
                if (focusables.length === 0) return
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
            document.removeEventListener('keydown', onKey, true)
            document.body.style.overflow = prevOverflow
            if (previo && typeof previo.focus === 'function') {
                previo.focus()
            }
        }
    }, [])

    const contenido = (
        <>
            <div
                aria-hidden="true"
                className="lg:hidden fixed inset-0 z-40 animate-backdrop-enter"
                onClick={() => onCerrarRef.current()}
            />
            <div
                ref={sheetRef}
                tabIndex={-1}
                className="lg:hidden fixed inset-x-0 bottom-0 z-50
                bg-white border-t border-gray-200/40 glass-strong rounded-t-xl
                shadow-modal max-h-[85dvh] overflow-y-auto focus:outline-none
                animate-slideUp"
                role="dialog"
                aria-modal="true"
                aria-label={ariaLabel}
            >
                <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
                    <div className="w-10 h-1 bg-gray-300 t-dot" />
                </div>
                {children}
            </div>
        </>
    )

    return typeof document !== 'undefined'
        ? createPortal(contenido, document.body)
        : contenido
}
