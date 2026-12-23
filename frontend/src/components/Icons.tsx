import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const base: IconProps = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
}

export function IconDashboard({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <rect width="7" height="9" x="3" y="3" rx="1.5" />
            <rect width="7" height="5" x="14" y="3" rx="1.5" />
            <rect width="7" height="9" x="14" y="12" rx="1.5" />
            <rect width="7" height="5" x="3" y="16" rx="1.5" />
        </svg>
    )
}

export function IconCalendar({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M8 2v4" />
            <path d="M16 2v4" />
            <rect width="18" height="18" x="3" y="4" rx="2" />
            <path d="M3 10h18" />
            <path d="M8 14h.01" />
            <path d="M12 14h.01" />
            <path d="M16 14h.01" />
            <path d="M8 18h.01" />
            <path d="M12 18h.01" />
        </svg>
    )
}

export function IconSparkles({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
            <path d="M19 3v3" />
            <path d="M20.5 4.5h-3" />
            <path d="M5 17v3" />
            <path d="M6.5 18.5h-3" />
        </svg>
    )
}

export function IconBell({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M3 18a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-1z" />
            <path d="M4 17a8 8 0 0 1 16 0" />
            <path d="M12 9V6" />
            <path d="M10 6h4" />
        </svg>
    )
}

export function IconBarChart({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M3 3v18h18" />
            <path d="M8 17v-5" />
            <path d="M13 17V9" />
            <path d="M18 17v-9" />
        </svg>
    )
}

export function IconBed({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8" />
            <path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" />
            <path d="M12 4v6" />
            <path d="M2 16h20" />
        </svg>
    )
}

export function IconStore({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M3 9l1.5-5h15L21 9" />
            <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
            <path d="M5 12v8h14v-8" />
            <path d="M10 20v-5h4v5" />
        </svg>
    )
}

export function IconUsers({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
    )
}

export function IconShieldCheck({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="m9 12 2 2 4-4" />
        </svg>
    )
}

export function IconPlus({ className = 'w-3.5 h-3.5', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M12 5v14" />
            <path d="M5 12h14" />
        </svg>
    )
}

export function IconRefresh({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
        </svg>
    )
}

export function IconSun({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2" />
            <path d="M12 20v2" />
            <path d="m4.93 4.93 1.41 1.41" />
            <path d="m17.66 17.66 1.41 1.41" />
            <path d="M2 12h2" />
            <path d="M20 12h2" />
            <path d="m6.34 17.66-1.41 1.41" />
            <path d="m19.07 4.93-1.41 1.41" />
        </svg>
    )
}

export function IconMoon({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
    )
}

export function IconMenu({ className = 'w-5 h-5', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M4 6h16" />
            <path d="M4 12h16" />
            <path d="M4 18h16" />
        </svg>
    )
}

export function IconLogOut({ className = 'w-3.5 h-3.5', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" x2="9" y1="12" y2="12" />
        </svg>
    )
}

export function IconX({ className = 'w-3.5 h-3.5', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
        </svg>
    )
}

export function IconCheck({ className = 'w-3.5 h-3.5', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M20 6 9 17l-5-5" />
        </svg>
    )
}

export function IconArrowRight({ className = 'w-3.5 h-3.5', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
        </svg>
    )
}

export function IconArrowLeft({ className = 'w-3.5 h-3.5', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M19 12H5" />
            <path d="m12 19-7-7 7-7" />
        </svg>
    )
}

export function IconAlertTriangle({ className = 'w-4 h-4', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
        </svg>
    )
}

export function IconDownload({ className = 'w-3.5 h-3.5', ...props }: IconProps) {
    return (
        <svg {...base} className={className} {...props}>
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" x2="12" y1="15" y2="3" />
        </svg>
    )
}
