import type { RegistrationStep, SampleRegistryConfig, SampleRegistryField } from './registry-config'

function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/** Reorder fields inside one card group. Other groups keep their places in the shared list. */
export function reorderGroupFields(fields: SampleRegistryField[], section: string, activeId: string, overId: string): SampleRegistryField[] {
  const group = fields.filter(field => field.section === section)
  const from = group.findIndex(field => field.id === activeId)
  const to = group.findIndex(field => field.id === overId)
  const moved = moveItem(group, from, to)
  if (moved === group) return fields
  let index = 0
  return fields.map(field => field.section === section ? moved[index++] : field)
}

export function reorderRegistrationSteps(steps: RegistrationStep[], activeId: string, overId: string): RegistrationStep[] {
  return moveItem(steps, steps.findIndex(step => step.id === activeId), steps.findIndex(step => step.id === overId))
}

export function removeRegistryField(config: SampleRegistryConfig, fieldId: string): SampleRegistryConfig {
  return {
    ...config,
    fields: config.fields.filter(field => field.id !== fieldId),
    columnOrder: config.columnOrder?.filter(id => id !== fieldId),
  }
}
