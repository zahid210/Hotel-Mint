import { useEffect, useState } from 'react'

/** Devuelve true cuando el viewport coincide con el breakpoint `lg` (>= 1024px). */
export function useIsDesktop(): boolean {
    const [esDesktop, setEsDesktop] = useState<boolean>(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
            return true
        }
        return window.matchMedia('(min-width: 1024px)').matches
    })

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
        const mq = window.matchMedia('(min-width: 1024px)')
        const onChange = (e: MediaQueryListEvent) => setEsDesktop(e.matches)
        mq.addEventListener('change', onChange)
        return () => mq.removeEventListener('change', onChange)
    }, [])

    return esDesktop
}
