import { registrationSteps, type RegistrationStep, type SampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { sampleGroupId } from '../../../../entities/sample/model/section-schema'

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

export function addRegistryGroup(config: SampleRegistryConfig, label: string): SampleRegistryConfig {
  const trimmed = label.trim()
  if (!trimmed) return config
  const steps = registrationSteps(config)
  return { ...config, registrationSteps: [...steps, { id: `sample-group-${crypto.randomUUID()}`, label: trimmed }] }
}

export function renameRegistryGroup(config: SampleRegistryConfig, stepId: string, label: string): SampleRegistryConfig {
  const steps = registrationSteps(config)
  return { ...config, registrationSteps: steps.map(step => step.id === stepId ? { ...step, label } : step) }
}

export function reorderRegistryGroups(config: SampleRegistryConfig, activeId: string, overId: string): SampleRegistryConfig {
  return { ...config, registrationSteps: reorderRegistrationSteps(registrationSteps(config), activeId, overId) }
}

export function removeRegistryGroup(config: SampleRegistryConfig, stepId: string, transferTo?: string): SampleRegistryConfig | null {
  const steps = registrationSteps(config)
  if (steps.length < 2) return null
  const groupId = sampleGroupId(stepId)
  const occupants = config.fields.filter(field => field.section === groupId)
  if (occupants.length) {
    const target = transferTo ? sampleGroupId(transferTo) : ''
    if (!target || target === groupId || !steps.some(step => sampleGroupId(step.id) === target)) return null
    return {
      ...config,
      fields: config.fields.map(field => field.section === groupId ? { ...field, section: target } : field),
      registrationSteps: steps.filter(step => step.id !== stepId),
    }
  }
  return { ...config, registrationSteps: steps.filter(step => step.id !== stepId) }
}
