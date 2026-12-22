import type { ReactNode } from 'react'
import { cn } from '../lib/utils'

export function AppLogo({ subtitle, className }: { subtitle?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-2 text-shell-foreground', className)}>
      <span className="isolate block w-36 max-w-full shrink-0 overflow-hidden rounded-lg bg-[#faf6ef]">
        <img
          src="/images/inlog-logo.png"
          alt="inLog"
          width={1638}
          height={487}
          className="block h-auto w-full object-contain mix-blend-darken"
        />
      </span>
      {subtitle && <div className="min-w-0">{subtitle}</div>}
    </div>
  )
}
