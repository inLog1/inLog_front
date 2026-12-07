import { Minus, Plus, RotateCcw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../../../../shared/ui/popover'
import {
  CONSTRUCTOR_SCALE_PRESETS,
  useConstructorScale,
} from '../model/useConstructorScale'

export type ConstructorScaleSurface = 'tree' | 'panel'

export function ConstructorScaleControl({
  scale,
  surface,
  canFit = false,
  onFit,
}: {
  scale: ReturnType<typeof useConstructorScale>
  surface: ConstructorScaleSurface
  canFit?: boolean
  onFit?: () => void
}) {
  const { t } = useTranslation()
  const label = t(surface === 'panel' ? 'db-constructor.scale-panel' : 'db-constructor.scale-tree')
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 items-center rounded-lg border border-border bg-background p-0.5 shadow-sm">
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={t('db-constructor.scale-decrease', { surface: label })} disabled={scale.percent <= scale.minPercent} onClick={() => scale.setPercent(scale.percent - scale.step)}>
        <Minus className="h-4 w-4" />
      </Button>
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" className="h-8 min-w-[4.25rem] px-2 text-xs tabular-nums" aria-label={t('db-constructor.scale-current', { surface: label, value: scale.percent })}>
            {scale.percent}%
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">{label}</p>
              <span className="rounded-md bg-muted px-2 py-1 text-xs tabular-nums">{scale.percent}%</span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{t('db-constructor.scale-hint')}</p>
            <input
              type="range"
              aria-label={label}
              aria-valuetext={`${scale.percent}%`}
              min={scale.minPercent}
              max={scale.maxPercent}
              step={scale.step}
              value={scale.percent}
              onChange={(event) => scale.setPercent(Number(event.target.value))}
              className="h-5 w-full cursor-pointer accent-primary"
            />
            <div className="flex flex-wrap gap-1">
              {CONSTRUCTOR_SCALE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={scale.percent === preset}
                  onClick={() => scale.setPercent(preset)}
                  className={cn(
                    'rounded-md border px-2 py-1 text-xs tabular-nums',
                    scale.percent === preset ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground',
                  )}
                >
                  {preset}%
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              {surface === 'tree' && (
                <Button type="button" variant="outline" size="sm" disabled={!canFit || !onFit} onClick={onFit}>
                  {t('db-constructor.scale-fit')}
                </Button>
              )}
              <Button type="button" variant="ghost" size="sm" disabled={scale.percent === scale.defaultPercent} onClick={() => scale.setPercent(scale.defaultPercent)}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" />
                {t('db-constructor.scale-reset')}
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={t('db-constructor.scale-increase', { surface: label })} disabled={scale.percent >= scale.maxPercent} onClick={() => scale.setPercent(scale.percent + scale.step)}>
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  )
}

export function ConstructorScaledPanel({
  children,
  organizationId = null,
  header,
}: {
  children: ReactNode
  organizationId?: number | null
  header?: ReactNode
}) {
  const { t } = useTranslation()
  const [viewport, setViewport] = useState<HTMLElement | null>(null)
  const scale = useConstructorScale('constructor-panel', viewport, organizationId)
  return (
    <section ref={setViewport} aria-label={t('db-constructor.scale-panel-region')} className="flex h-full min-h-0 min-w-0 flex-col">
      {header != null && (
        <div className="mb-2 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">{header}</div>
          <ConstructorScaleControl scale={scale} surface="panel" />
        </div>
      )}
      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        <div style={scale.contentStyle}>
          {children}
        </div>
      </div>
    </section>
  )
}
