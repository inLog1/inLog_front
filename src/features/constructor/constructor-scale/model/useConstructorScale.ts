import { useCallback, useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { selectSession } from '../../../../entities/session'
import { patchConstructorUiPreferences, readConstructorUiPreferences } from './constructor-ui-preferences'

const MIN_PERCENT = 50
const MAX_PERCENT = 150
const STEP = 10
const DEFAULT_PERCENT = 100

export const CONSTRUCTOR_SCALE_PRESETS = [50, 70, 100, 120, 150] as const

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PERCENT
  return Math.min(MAX_PERCENT, Math.max(MIN_PERCENT, Math.round(value / STEP) * STEP))
}

function storageKey(subjectId: number | null, zone: string): string {
  return `inlog:constructor-scale:${subjectId ?? 'local'}:${zone}`
}

function readPercent(key: string): number {
  try {
    const raw = localStorage.getItem(key)
    return raw && /^\d+$/.test(raw) ? clampPercent(Number(raw)) : DEFAULT_PERCENT
  } catch {
    return DEFAULT_PERCENT
  }
}

function readScopedPercent(subjectId: number | null, organizationId: number | null, zone: string): number {
  if (subjectId != null && organizationId != null) {
    const prefs = readConstructorUiPreferences(subjectId, organizationId)
    const stored = zone === 'constructor-panel' ? prefs.panelScale : prefs.treeScale
    if (stored != null) return clampPercent(stored)
  }
  return readPercent(storageKey(subjectId, zone))
}

function writeScopedPercent(subjectId: number | null, organizationId: number | null, zone: string, percent: number) {
  if (subjectId != null && organizationId != null) {
    patchConstructorUiPreferences(
      subjectId,
      organizationId,
      zone === 'constructor-panel' ? { panelScale: percent } : { treeScale: percent },
    )
    return
  }
  try {
    localStorage.setItem(storageKey(subjectId, zone), String(percent))
  } catch {
    /* The scale preference is optional. The current view still changes. */
  }
}

export function useConstructorScale(zone: string, viewport: HTMLDivElement | null, organizationId: number | null = null) {
  const subjectId = useSelector(selectSession).subjectId
  const key = `${subjectId ?? 'local'}:${organizationId ?? 'none'}:${zone}`
  const [stored, setStored] = useState(() => ({ key, percent: readScopedPercent(subjectId, organizationId, zone) }))
  if (stored.key !== key) setStored({ key, percent: readScopedPercent(subjectId, organizationId, zone) })
  const percent = stored.percent

  const setPercent = useCallback((value: number) => {
    const next = clampPercent(value)
    setStored((current) => ({ key: current.key, percent: next }))
    writeScopedPercent(subjectId, organizationId, zone, next)
  }, [subjectId, organizationId, zone])

  useEffect(() => {
    if (!viewport) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !event.deltaY) return
      event.preventDefault()
      const delta = event.deltaY < 0 ? STEP : -STEP
      setStored((current) => {
        const next = clampPercent(current.percent + delta)
        writeScopedPercent(subjectId, organizationId, zone, next)
        return current.percent === next ? current : { key: current.key, percent: next }
      })
    }
    viewport.addEventListener('wheel', onWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', onWheel)
  }, [viewport, subjectId, organizationId, zone])

  return {
    percent,
    minPercent: MIN_PERCENT,
    maxPercent: MAX_PERCENT,
    step: STEP,
    defaultPercent: DEFAULT_PERCENT,
    setPercent,
    contentStyle: { zoom: `${percent}%`, width: `${10000 / percent}%` },
  }
}
