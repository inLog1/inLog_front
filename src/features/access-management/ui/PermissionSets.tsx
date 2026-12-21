import { Fragment, useId, useState, type ReactNode } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SECTION_ICONS } from '../../../app/navigation/section-icons'
import type { AccessGrantView } from '../../../entities/access'
import { cn } from '../../../shared/lib/utils'
import { Button } from '../../../shared/ui/button'
import { Checkbox } from '../../../shared/ui/checkbox'
import { Input } from '../../../shared/ui/input'
import {
  ACCESS_PRESETS,
  ACCESS_SECTIONS,
  operationalPresetIds,
  permissionKey,
  sectionAccessLevel,
} from '../model/section-access'
import { AccessLevelBadge } from './AccessLevelBadge'

type PermissionSetsProps = {
  offered: readonly AccessGrantView[]
  delegableIds: readonly string[]
  canDelegateFurther: boolean
  operationalIds: readonly string[]
  delegationIds: readonly string[]
  initialOperationalIds?: readonly string[]
  initialDelegationIds?: readonly string[]
  preservedOperational: readonly AccessGrantView[]
  preservedDelegation: readonly AccessGrantView[]
  editable?: boolean
  generalPanel?: ReactNode
  onOperational: (ids: string[]) => void
  onDelegation: (ids: string[]) => void
}

type MatrixRow = {
  grant: AccessGrantView
  label: string
  sectionKey?: string
}

function toggle(ids: readonly string[], id: string, checked: boolean): string[] {
  if (checked) return ids.includes(id) ? [...ids] : [...ids, id]
  return ids.filter((item) => item !== id)
}

export function PermissionSets(props: PermissionSetsProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const editable = props.editable !== false
  const needle = query.trim().toLowerCase()
  const delegable = new Set(props.delegableIds)
  const offered = new Map(props.offered.map((grant) => [permissionKey(grant), grant]))
  const operationalIds = new Set(props.operationalIds)
  const delegationIds = new Set(props.delegationIds)
  const initialOperational = new Set(props.initialOperationalIds ?? props.operationalIds)
  const initialDelegation = new Set(props.initialDelegationIds ?? props.delegationIds)
  const selected = props.offered.filter((grant) => operationalIds.has(grant.id))
  const preserved = new Map([...props.preservedOperational, ...props.preservedDelegation].map((grant) => [grant.id, grant]))
  const sections = ACCESS_SECTIONS.flatMap((section) => {
    const rows = section.permissions.flatMap((permission) => {
      const grant = offered.get(permissionKey(permission))
      if (!grant) return []
      return [{
        grant,
        label: t(permission.labelKey),
        sectionKey: permission.sectionKey ?? (
          section.id === 'constructor' || section.id === 'forms' || section.id === 'organization-org-structure'
            ? permission.group
            : undefined
        ),
      }]
    })
    const label = t(section.labelKey)
    if (!rows.length || (needle && !label.toLowerCase().includes(needle)
      && !rows.some((row) => row.label.toLowerCase().includes(needle)))) return []
    return [{ section, rows, label }]
  })

  const matrixProps = {
    operationalIds: props.operationalIds,
    delegationIds: props.delegationIds,
    editable,
    mayPerform: (id: string) => delegable.has(id),
    mayGrant: (id: string) => props.canDelegateFurther && delegable.has(id),
    performReason: t('access.not-delegable'),
    grantReason: props.canDelegateFurther ? t('access.not-delegable') : t('access.no-further'),
    lockedReason: t('access.edit-denied'),
    onOperational: props.onOperational,
    onDelegation: props.onDelegation,
  }

  return (
    <div className="min-w-0 space-y-6">
      {props.generalPanel}
      <section id="role-permissions" aria-labelledby={headingId} className="scroll-mt-24 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id={headingId} className="text-base font-semibold">{t('access.section-matrix.title')}</h2>
            {editable && <p className="mt-1 max-w-xl text-sm text-muted-foreground">{t('access.section-matrix.hint')}</p>}
          </div>
          <Input
            className="w-full sm:w-64"
            type="search"
            aria-label={t('access.section-matrix.search')}
            placeholder={t('access.section-matrix.search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="divide-y divide-border rounded-lg border border-border bg-card">
          {sections.map(({ section, rows, label }) => {
            const level = sectionAccessLevel(section, selected)
            const open = expanded.has(section.id)
            const changed = rows.some(({ grant }) => operationalIds.has(grant.id) !== initialOperational.has(grant.id)
              || delegationIds.has(grant.id) !== initialDelegation.has(grant.id))
            const Icon = SECTION_ICONS[section.id] ?? SlidersHorizontal
            const detailId = `${headingId}-${section.id}`
            return (
              <div key={section.id} className={cn("px-3 py-2.5 sm:px-4", changed && "bg-primary/5")}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <h3 className="mr-auto flex items-center gap-2 text-sm font-medium">
                    <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    {label}
                  </h3>
                  {changed && <span className="text-xs text-primary">{t('access.section-matrix.changed')}</span>}
                  {(!editable || level === 'custom') && <AccessLevelBadge level={level} />}
                  {editable && (
                    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-md bg-muted/60 p-1">
                      {ACCESS_PRESETS.map((preset) => {
                        const ids = operationalPresetIds(section, preset, props.offered, props.operationalIds, delegable)
                        const active = level === preset
                        return (
                          <Button
                            key={preset}
                            type="button"
                            size="sm"
                            variant={active ? 'outline' : 'ghost'}
                            className="h-7 px-2 text-xs"
                            aria-pressed={active}
                            disabled={!ids && !active}
                            title={!ids && !active ? t('access.section-matrix.unavailable') : undefined}
                            onClick={() => { if (ids && !active) props.onOperational(ids) }}
                          >
                            {t(`access.levels.${preset}`)}
                          </Button>
                        )
                      })}
                    </div>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={t('access.section-matrix.details', { section: label })}
                    aria-controls={detailId}
                    aria-expanded={open}
                    onClick={() => setExpanded((current) => {
                      const next = new Set(current)
                      if (next.has(section.id)) next.delete(section.id)
                      else next.add(section.id)
                      return next
                    })}
                  >
                    <ChevronDown aria-hidden className={open ? 'rotate-180' : undefined} />
                  </Button>
                </div>
                {open && (
                  <div id={detailId} className="mt-2">
                    <GroupMatrix title={t('access.section-matrix.actions')} rows={rows} {...matrixProps} />
                  </div>
                )}
              </div>
            )
          })}
          {sections.length === 0 && <p className="p-4 text-sm text-muted-foreground">{t('access.search-empty')}</p>}
        </div>
        {preserved.size > 0 && (
          <details className="rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">{t('access.preserved')}</summary>
            <div className="mt-2">
              <GroupMatrix
                title={t('access.preserved')}
                rows={[...preserved.values()].map((grant) => ({ grant, label: t('access.preserved-item') }))}
                {...matrixProps}
              />
            </div>
          </details>
        )}
      </section>
    </div>
  )
}

function sectionBlocks(rows: MatrixRow[]): Array<{ key: string; rows: MatrixRow[] }> {
  const order: string[] = []
  for (const row of rows) {
    const key = row.sectionKey ?? ''
    if (!order.includes(key)) order.push(key)
  }
  return order.map((key) => ({ key, rows: rows.filter((row) => (row.sectionKey ?? '') === key) }))
}

function GroupMatrix({
  title,
  rows,
  operationalIds,
  delegationIds,
  editable,
  mayPerform,
  mayGrant,
  performReason,
  grantReason,
  lockedReason,
  onOperational,
  onDelegation,
}: {
  title: string
  rows: MatrixRow[]
  operationalIds: readonly string[]
  delegationIds: readonly string[]
  editable: boolean
  mayPerform: (id: string) => boolean
  mayGrant: (id: string) => boolean
  performReason: string
  grantReason: string
  lockedReason: string
  onOperational: (ids: string[]) => void
  onDelegation: (ids: string[]) => void
}) {
  const { t } = useTranslation()
  const operational = new Set(operationalIds)
  const delegation = new Set(delegationIds)
  const performLockedAll = rows.length > 0 && rows.every((row) => !operational.has(row.grant.id) && (!editable || !mayPerform(row.grant.id)))
  const grantLockedAll = rows.length > 0 && rows.every((row) => !delegation.has(row.grant.id) && (!editable || !mayGrant(row.grant.id)))
  return (
    <section className="min-w-0 rounded-lg border border-border bg-card p-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {!editable ? <p className="mt-2 text-xs text-foreground">{lockedReason}</p> : null}
      {editable && performLockedAll ? <p className="mt-2 text-xs text-foreground">{performReason}</p> : null}
      {editable && grantLockedAll ? <p className="mt-2 text-xs text-foreground">{grantReason}</p> : null}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="px-2 py-2 font-medium">{t('access.matrix.action')}</th>
              <th className="px-2 py-2 font-medium">{t('access.matrix.perform')}</th>
              <th className="px-2 py-2 font-medium">{t('access.matrix.grant')}</th>
            </tr>
          </thead>
          <tbody>
            {sectionBlocks(rows).map((block) => (
              <Fragment key={block.key || 'plain'}>
                {block.key ? (
                  <tr className="border-b border-border">
                    <th colSpan={3} className="px-2 pb-1 pt-3 text-left text-sm font-semibold text-foreground">
                      {t(`access.registry-sections.${block.key}`, { defaultValue: t(`access.groups.${block.key}`) })}
                    </th>
                  </tr>
                ) : null}
                {block.rows.map((row) => {
              const performOn = operational.has(row.grant.id)
              const grantOn = delegation.has(row.grant.id)
              const performDisabled = !editable || (!performOn && !mayPerform(row.grant.id))
              const grantDisabled = !editable || (!grantOn && !mayGrant(row.grant.id))
              const performText = !editable ? lockedReason : performReason
              const grantText = !editable ? lockedReason : grantReason
              return (
                <tr key={row.grant.id} className="border-b border-border align-top last:border-0">
                  <td className="px-2 py-2">
                    <span className="block font-medium">{row.label}</span>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-muted-foreground">{t('access.technical')}</summary>
                      <p className="mt-1 text-xs text-muted-foreground">{row.grant.resource}.{row.grant.action}</p>
                    </details>
                  </td>
                  <td className="px-2 py-2">
                    <Checkbox
                      checked={performOn}
                      disabled={performDisabled}
                      aria-label={`${row.label} · ${t('access.matrix.perform')}`}
                      onCheckedChange={(value) => onOperational(toggle(operationalIds, row.grant.id, value === true))}
                    />
                    {editable && performDisabled && !performLockedAll ? <p className="mt-1 max-w-[12rem] text-xs text-foreground">{performText}</p> : null}
                  </td>
                  <td className="px-2 py-2">
                    <Checkbox
                      checked={grantOn}
                      disabled={grantDisabled}
                      aria-label={`${row.label} · ${t('access.matrix.grant')}`}
                      onCheckedChange={(value) => onDelegation(toggle(delegationIds, row.grant.id, value === true))}
                    />
                    {editable && grantDisabled && !grantLockedAll ? <p className="mt-1 max-w-[12rem] text-xs text-foreground">{grantText}</p> : null}
                  </td>
                </tr>
              )
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
