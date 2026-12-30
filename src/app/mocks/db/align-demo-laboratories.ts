import { OIL_GAS_CORE_LAB_ID } from '../../../entities/admin/model/constructor-lab-template'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import {
  NTC_TMK_ORGANIZATION_ID,
  NTC_TMK_PROJECT_ID,
  NTC_TMK_ROLE_ID,
  ntcTmkGrantIds,
  seedNtcTmkWorkingData,
} from './ntc-tmk-seed'
import {
  SKOLTECH_ORGANIZATION_ID,
  SKOLTECH_PROJECT_ID,
  SKOLTECH_ROLE_ID,
  seedSkoltechWorkingData,
  skoltechGrantIds,
} from './skoltech-seed'
import type { MockState } from './types'

const CONSTRUCTOR_READ_GRANT_IDS = ['g-constructor-schema-read', 'g-constructor-records-read'] as const
const CONSTRUCTOR_WRITE_GRANT_IDS = new Set([
  'g-constructor-schema-create',
  'g-constructor-schema-update',
  'g-constructor-schema-delete',
  'g-constructor-records-create',
  'g-constructor-records-update',
  'g-constructor-records-delete',
])

function constructorSchemaDirectory(definition: { key: string; sections?: readonly string[] }): boolean {
  const sections = definition.sections ?? []
  if (sections.length === 0 || sections.some((section) => section !== 'constructor' && section !== 'samples')) return false
  return definition.key.startsWith('constructor-template-') || definition.key.startsWith('constructor-field-')
}

function withoutOrganizationWorkingData(state: MockState, organizationId: number): MockState {
  const removedDirectoryIds = new Set(
    state.directoryDefinitions
      .filter((item) => item.organizationId === organizationId && constructorSchemaDirectory(item))
      .map((item) => item.id),
  )
  return {
    ...state,
    constructorNodes: state.constructorNodes.filter((item) => item.organizationId !== organizationId),
    constructorTabs: state.constructorTabs.filter((item) => item.organizationId !== organizationId),
    constructorFields: state.constructorFields.filter((item) => item.organizationId !== organizationId),
    constructorRecords: state.constructorRecords.filter((item) => item.organizationId !== organizationId),
    constructorSetups: (state.constructorSetups ?? []).filter((item) => item.organizationId !== organizationId),
    directoryDefinitions: state.directoryDefinitions.filter((item) => !removedDirectoryIds.has(item.id)),
    directoryEntries: state.directoryEntries.filter((item) => !removedDirectoryIds.has(item.directoryId)),
    samples: state.samples?.filter((item) => item.organizationId !== organizationId),
    requests: state.requests?.filter((item) => item.executorOrganizationId !== organizationId && item.customerOrganizationId !== organizationId),
    labRequests: state.labRequests?.filter((item) => item.organizationId !== organizationId),
  }
}

function withConstructorRead(state: MockState, roleId: string, fallback: readonly string[]): MockState {
  const role = state.roles.find((item) => item.id === roleId)
  if (!role) return state
  const withoutWrites = role.grantIds.filter((id) => !CONSTRUCTOR_WRITE_GRANT_IDS.has(id))
  const missingReads = CONSTRUCTOR_READ_GRANT_IDS.filter((id) => !withoutWrites.includes(id))
  if (missingReads.length === 0 && withoutWrites.length === role.grantIds.length) return state
  const grantIds = withoutWrites.length > 0 || missingReads.length > 0
    ? [...withoutWrites, ...missingReads]
    : [...fallback]
  return {
    ...state,
    roles: state.roles.map((item) => (item.id === roleId ? { ...item, grantIds } : item)),
  }
}

function setupTemplateId(state: MockState, organizationId: number): string | null {
  return (state.constructorSetups ?? []).find((item) => item.organizationId === organizationId)?.templateId ?? null
}

function hasNode(state: MockState, organizationId: number, nameRu: string): boolean {
  return state.constructorNodes.some((node) => node.organizationId === organizationId && node.nameRu === nameRu)
}

function realignLaboratory(
  state: MockState,
  organizationId: number,
  previousTemplateId: string,
  nextTemplateId: string,
  previousRootNode: string,
  nextRootNode: string,
  projectId: number,
  previousProjectName: string,
  nextProjectName: string,
  seedWorkingData: (state: MockState) => MockState,
): MockState {
  if (!state.organizations.some((item) => item.id === organizationId)) return state
  const currentTemplate = setupTemplateId(state, organizationId)
  const stillPrevious = currentTemplate === previousTemplateId
    || (hasNode(state, organizationId, previousRootNode) && !hasNode(state, organizationId, nextRootNode))
  if (!stillPrevious) return state
  const sessions = state.sessions
  try {
    const stripped = withoutOrganizationWorkingData(state, organizationId)
    const seeded = seedWorkingData(stripped)
    if (setupTemplateId(seeded, organizationId) !== nextTemplateId) return state
    return {
      ...seeded,
      sessions,
      projects: seeded.projects.map((project) => (
        project.id === projectId && project.name === previousProjectName
          ? { ...project, name: nextProjectName }
          : project
      )),
    }
  } catch {
    return state
  }
}

/**
 * Saved demonstration laboratories keep their accounts. Constructor writes stay closed.
 * A laboratory that still has the previous demonstration template receives the matching one.
 * Other grant edits stay in place, except constructor writes on these two demonstration roles.
 */
export function alignDemoLaboratories(state: MockState): MockState {
  const withSkoltechGrants = withConstructorRead(state, SKOLTECH_ROLE_ID, skoltechGrantIds())
  const withNtcGrants = withConstructorRead(withSkoltechGrants, NTC_TMK_ROLE_ID, ntcTmkGrantIds())
  const withSkoltechTemplate = realignLaboratory(
    withNtcGrants,
    SKOLTECH_ORGANIZATION_ID,
    STEEL_PIPE_TEMPLATE_ID,
    OIL_GAS_CORE_LAB_ID,
    'Завод-заказчик',
    'Месторождение',
    SKOLTECH_PROJECT_ID,
    'Трубные испытания',
    'Керновые исследования',
    seedSkoltechWorkingData,
  )
  return realignLaboratory(
    withSkoltechTemplate,
    NTC_TMK_ORGANIZATION_ID,
    OIL_GAS_CORE_LAB_ID,
    STEEL_PIPE_TEMPLATE_ID,
    'Месторождение',
    'Завод-заказчик',
    NTC_TMK_PROJECT_ID,
    'Керновые исследования',
    'Трубные испытания',
    seedNtcTmkWorkingData,
  )
}
