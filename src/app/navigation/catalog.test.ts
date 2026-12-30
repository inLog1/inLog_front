import { describe, expect, it } from 'vitest'
import { can, effectiveGrants, hasCorporateSuperadmin } from '../../entities/access/model/grants'
import type { EffectiveGrant } from '../../entities/access/model/types'
import { createSeed } from '../mocks/db/seed'
import { toSnapshot } from '../mocks/auth/flow'
import { routes } from '../../shared/lib/routes'
import {
  APP_SECTIONS,
  homeSetupCards,
  homeWorkCards,
  isOrganizationDetailPath,
  organizationIdFromPath,
  canOpenProjectManagement,
  sectionAccess,
  sectionByPath,
  showsOrganizationSelector,
  showsProjectSelector,
  shouldLoadProjectTasks,
  showRequestsNotice,
  visibleNavigation,
  visibleOrganizationModules,
  visibleQuickActions,
  type NavigationInput,
} from './catalog'

const organization = { type: 'organization' as const, organizationId: 101, corporationId: 1 }
const otherOrganization = { type: 'organization' as const, organizationId: 102, corporationId: 1 }
const project = { type: 'project' as const, projectId: 1001, organizationId: 101, corporationId: 1 }

function grant(resource: string, action: string, scope: EffectiveGrant['scope'] = organization): EffectiveGrant {
  return { id: `${resource}.${action}`, resource, action, scope }
}

function input(patch: Partial<NavigationInput> = {}): NavigationInput {
  return {
    enforceGrants: true,
    grantsPending: false,
    grants: [],
    organizationId: null,
    projectId: null,
    hasOrganizations: false,
    systemCapabilities: [],
    ...patch,
  }
}

describe('navigation catalog', () => {
  it('uses operational grants and ignores a delegation-only right', () => {
    const delegated: EffectiveGrant = {
      id: 'delegated-tasks',
      resource: 'tasks',
      action: 'read',
      scope: organization,
    }
    const withoutOperation = input()
    expect(visibleNavigation(withoutOperation).map((item) => item.id)).toEqual(['home'])
    expect(visibleQuickActions(withoutOperation)).toEqual([])
    const mistaken = input({ grants: [{ ...delegated, resource: 'members', action: 'read' }] })
    expect(visibleNavigation(mistaken).some((item) => item.id === 'tasks')).toBe(false)
    expect(sectionAccess(
      { id: 'tasks', labelKey: '', descriptionKey: '', path: '/scheduler/tasks', group: 'work', context: 'project', surface: 'navigation' },
      input({ grants: [grant('tasks', 'create')] }),
    )).toBe('unavailable')
  })

  it('keeps tasks available before a project is chosen and hides them when the right does not exist', () => {
    const employee = input({
      grants: [grant('tasks', 'read'), grant('tasks', 'create')],
      organizationId: 101,
    })
    expect(visibleNavigation(employee).some((item) => item.id === 'tasks')).toBe(true)
    expect(sectionAccess(
      visibleNavigation(employee).find((item) => item.id === 'tasks')!,
      employee,
    )).toBe('needs-context')
    expect(visibleQuickActions(employee)).toEqual(['create-task'])
    expect(shouldLoadProjectTasks(employee)).toBe(false)

    const ready = input({
      grants: [grant('tasks', 'read', project), grant('tasks', 'create', project)],
      organizationId: 101,
      projectId: 1001,
    })
    expect(shouldLoadProjectTasks(ready)).toBe(true)
    expect(visibleQuickActions(ready)).toEqual(['create-task'])

    const otherProject = input({
      grants: [grant('tasks', 'read', project), grant('tasks', 'create', project)],
      organizationId: 101,
      projectId: 1003,
    })
    expect(visibleNavigation(otherProject).some((item) => item.id === 'tasks')).toBe(true)
    expect(visibleQuickActions(otherProject)).toEqual([])
    expect(shouldLoadProjectTasks(otherProject)).toBe(false)
  })

  it('does not let constructor schema read open forms, or forms read open the constructor', () => {
    const schema = input({
      grants: [grant('constructor.schema', 'read')],
      organizationId: 101,
    })
    expect(visibleNavigation(schema).some((item) => item.id === 'forms')).toBe(false)
    expect(visibleNavigation(schema).some((item) => item.id === 'constructor')).toBe(true)
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'constructor')!, schema)).toBe('allowed')
    const forms = input({
      grants: [grant('forms', 'read')],
      organizationId: 101,
    })
    expect(visibleNavigation(forms).some((item) => item.id === 'forms')).toBe(false)
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'forms')!, forms)).toBe('allowed')
    expect(visibleNavigation(forms).some((item) => item.id === 'constructor')).toBe(false)
    expect(visibleNavigation(forms).some((item) => item.id === 'reports')).toBe(false)
    expect(sectionAccess(
      APP_SECTIONS.find((item) => item.id === 'forms')!,
      input({ grants: [grant('forms', 'update')], organizationId: 101 }),
    )).toBe('unavailable')
  })

  it('does not treat constructor or report actions as substitutes for each other', () => {
    const schemaOnly = input({
      grants: [grant('constructor.schema', 'read'), grant('constructor.schema', 'update')],
      organizationId: 101,
    })
    expect(visibleQuickActions(schemaOnly)).toEqual(['open-constructor'])
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'constructor')!, schemaOnly)).toBe('allowed')
    expect(shouldLoadProjectTasks(schemaOnly)).toBe(false)
    const recordsOnly = input({
      grants: [grant('constructor.records', 'read')],
      organizationId: 101,
    })
    expect(visibleNavigation(recordsOnly).some((item) => item.id === 'constructor')).toBe(false)
    const reports = input({
      grants: [grant('reports', 'read'), grant('reports', 'generate', otherOrganization)],
      organizationId: 101,
    })
    expect(visibleNavigation(reports).some((item) => item.id === 'reports')).toBe(true)
    expect(visibleQuickActions(reports)).toEqual([])
  })

  it('does not turn a corporate capability into a bypass when operational grants are empty', () => {
    const empty = input()
    expect(homeWorkCards(empty).map((item) => item.id)).toEqual([])
    expect(homeSetupCards(empty).map((item) => item.id)).toEqual([])
    expect(showRequestsNotice(empty)).toBe(false)
    expect(visibleNavigation(empty).some((item) => item.id === 'platform-admin' || item.id === 'geo-mechanics')).toBe(false)
  })

  it('opens requests from requests.read and the sample registry from samples.read', () => {
    const customerOrg = { type: 'organization' as const, organizationId: 201, corporationId: 1 }
    const customer = input({
      grants: [grant('requests', 'read', customerOrg), grant('requests', 'create', customerOrg)],
      organizationId: 201,
    })
    expect(showRequestsNotice(customer)).toBe(false)
    expect(visibleNavigation(customer).map((item) => item.id)).toEqual(['home', 'requests'])
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'requests')!, customer)).toBe('allowed')
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'samples')!, customer)).toBe('unavailable')
    expect(homeWorkCards(customer).map((item) => item.id)).toEqual(['requests'])
    expect(shouldLoadProjectTasks(customer)).toBe(false)
    const registry = input({
      grants: [grant('samples', 'read', customerOrg)],
      organizationId: 201,
    })
    expect(visibleNavigation(registry).map((item) => item.id)).toEqual(['home', 'samples'])
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'samples')!, registry)).toBe('allowed')
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'requests')!, registry)).toBe('unavailable')
    expect(homeWorkCards(registry).map((item) => item.id)).toEqual(['samples'])
    const createOnly = input({
      grants: [grant('requests', 'create', customerOrg), grant('samples', 'create', customerOrg)],
      organizationId: 201,
    })
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'requests')!, createOnly)).toBe('unavailable')
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'samples')!, createOnly)).toBe('unavailable')
    expect(visibleNavigation(createOnly).some((item) => item.id === 'requests' || item.id === 'samples')).toBe(false)
    expect(sectionByPath('/requests/new')?.id).toBe('requests')
    expect(sectionByPath('/requests/req-customer-draft/edit')?.id).toBe('requests')
    expect(showsProjectSelector('/')).toBe(false)
    expect(showsProjectSelector('/requests')).toBe(false)
    expect(showsProjectSelector('/requests/new')).toBe(false)
    expect(showsProjectSelector('/requests/req-customer-draft/edit')).toBe(false)
    expect(showsProjectSelector('/scheduler/tasks')).toBe(true)
    expect(showsOrganizationSelector('/requests')).toBe(true)
    expect(showsOrganizationSelector('/requests/new')).toBe(true)
    expect(showsOrganizationSelector('/requests/req-customer-draft/edit')).toBe(true)
    expect(showsOrganizationSelector('/scheduler/tasks')).toBe(false)
    expect(showsOrganizationSelector('/')).toBe(false)
    expect(sectionByPath('/samples')?.id).toBe('samples')
    expect(sectionByPath('/samples/sample-1')?.id).toBe('samples')
    expect(showsProjectSelector('/samples')).toBe(false)
    expect(showsProjectSelector('/samples/sample-1')).toBe(false)
    expect(showsOrganizationSelector('/samples')).toBe(true)
    expect(showsOrganizationSelector('/samples/sample-1')).toBe(true)
    expect(showsOrganizationSelector('/admin/constructor')).toBe(true)
    expect(showsOrganizationSelector('/admin/constructor/')).toBe(true)
    expect(showsOrganizationSelector('/admin/reports')).toBe(true)
    expect(showsOrganizationSelector('/admin/reports/')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/101/personnel')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/101/personnel/')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/personnel')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/101/org-structure')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/org-structure')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/101/reference')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/101/reference/')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/reference')).toBe(true)
    expect(showsOrganizationSelector('/settings/organizations/101')).toBe(false)
    const otherRegistry = input({
      grants: [grant('samples', 'read', otherOrganization)],
      organizationId: 101,
    })
    expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'samples')!, otherRegistry)).toBe('denied-here')
  })

  it('keeps implemented sections in live without pretending grants were checked', () => {
    const live = input({ enforceGrants: false, grants: [] })
    expect(visibleNavigation(live).map((item) => item.id)).toEqual([
      'home', 'tasks', 'requests', 'samples', 'reports', 'constructor', 'organizations-settings', 'access',
    ])
    expect(visibleQuickActions(live)).toEqual(['create-task', 'open-constructor', 'build-report'])
    expect(shouldLoadProjectTasks(live)).toBe(false)
    expect(shouldLoadProjectTasks({ ...live, organizationId: 101, projectId: 1001 })).toBe(true)
    expect(showRequestsNotice(live)).toBe(false)
  })

  it('opens access management from capability or assignments.update and not from a title', () => {
    const access = {
      id: 'access',
      labelKey: 'nav.access',
      descriptionKey: 'nav.access-description',
      path: '/settings/access',
      group: 'settings' as const,
      context: 'organization' as const,
      surface: 'navigation' as const,
    }
    const capability = input({ systemCapabilities: ['corporate_superadmin'], organizationId: 101 })
    expect(sectionAccess(access, capability)).toBe('allowed')
    expect(visibleNavigation(capability).some((item) => item.id === 'tasks')).toBe(false)
    expect(visibleNavigation(input({ grants: [grant('assignments', 'update')], organizationId: 101 })).some((item) => item.id === 'access')).toBe(true)
    expect(visibleNavigation(input({ grants: [grant('assignments', 'update', otherOrganization)], organizationId: 101 })).some((item) => item.id === 'access')).toBe(true)
    expect(sectionAccess(access, input({ grants: [grant('assignments', 'update', otherOrganization)], organizationId: 101 }))).toBe('denied-here')
    expect(visibleNavigation(input({ grants: [grant('tasks', 'read')] })).some((item) => item.id === 'access')).toBe(false)
    expect(sectionAccess(access, input({ grants: [grant('access-users', 'read')], organizationId: 101 }))).toBe('allowed')
    expect(visibleNavigation(input({ grants: [grant('access-users', 'read')], organizationId: 101 })).some((item) => item.id === 'access')).toBe(true)
    expect(sectionAccess(access, input({ grants: [grant('access-users', 'read', otherOrganization)], organizationId: 101 }))).toBe('denied-here')
    expect(visibleNavigation(input({ grants: [grant('access-users', 'read')], grantsPending: true, organizationId: 101 })).some((item) => item.id === 'access')).toBe(false)
    expect(sectionAccess(access, input({ systemCapabilities: ['corporate_superadmin'] }))).toBe('allowed')
    expect(visibleNavigation(input({ grants: [grant('roles', 'read')], organizationId: 101 })).some((item) => item.id === 'access')).toBe(true)
    expect(visibleNavigation(input({ grants: [grant('roles', 'create')], organizationId: 101 })).some((item) => item.id === 'access')).toBe(true)
    expect(visibleNavigation(input({ grants: [grant('roles', 'update')], organizationId: 101 })).some((item) => item.id === 'access')).toBe(true)
    expect(visibleNavigation(input({ grants: [grant('roles', 'delete')], organizationId: 101 })).some((item) => item.id === 'access')).toBe(true)
    expect(sectionAccess(access, input({ grants: [grant('roles', 'read', otherOrganization)], organizationId: 101 }))).toBe('denied-here')
    expect(visibleNavigation(input({ grants: [grant('roles', 'delete')] })).some((item) => item.id === 'access')).toBe(true)
  })

  it('opens organizations from capability or an operational directory permission, not from a delegation or a title', () => {
    const screen = APP_SECTIONS.find((item) => item.id === 'organizations-settings')!
    expect(screen.context).toBe('none')
    expect(screen.surface).toBe('navigation')
    const owner = input({ systemCapabilities: ['corporate_superadmin'] })
    expect(sectionAccess(screen, owner)).toBe('allowed')
    expect(visibleNavigation(owner).some((item) => item.id === 'organizations-settings')).toBe(true)
    expect(visibleNavigation(owner).some((item) => item.id === 'tasks')).toBe(false)
    expect(homeSetupCards(owner).some((item) => item.id === 'organizations-settings')).toBe(true)
    expect(visibleNavigation(input({ grants: [grant('organizations', 'create', { type: 'corporation', corporationId: 1 })] })).some((item) => item.id === 'organizations-settings')).toBe(true)
    expect(visibleNavigation(input({ grants: [grant('personnel', 'read')] })).some((item) => item.id === 'organizations-settings')).toBe(true)
    expect(visibleNavigation(input({ grants: [grant('personnel', 'create')] })).some((item) => item.id === 'organizations-settings')).toBe(true)
    expect(visibleNavigation(input({ grants: [grant('projects', 'read', project)] })).some((item) => item.id === 'organizations-settings')).toBe(false)
    expect(visibleNavigation(input({ grants: [grant('projects', 'create', project), grant('projects', 'update', project)] })).some((item) => item.id === 'organizations-settings')).toBe(false)
    expect(canOpenProjectManagement(input({ grants: [grant('projects', 'read', project)] }))).toBe(true)
    expect(homeSetupCards(input({ grants: [grant('projects', 'read', project)] })).some((item) => item.id === 'projects-settings')).toBe(false)
    expect(visibleNavigation(input({ grants: [grant('organizations', 'read', { type: 'own', userId: 3 })] })).some((item) => item.id === 'organizations-settings')).toBe(false)
    expect(visibleNavigation(input({ grants: [grant('tasks', 'read')] })).some((item) => item.id === 'organizations-settings')).toBe(false)
    expect(sectionAccess(screen, input({ grants: [grant('forms', 'read')], organizationId: 101 }))).toBe('unavailable')
    const forms = APP_SECTIONS.find((item) => item.id === 'forms')!
    expect(sectionAccess(forms, input({ grants: [grant('forms', 'read')], organizationId: 101, projectId: null }))).toBe('allowed')
    const tasks = APP_SECTIONS.find((item) => item.id === 'tasks')!
    expect(sectionAccess(tasks, input({ grants: [grant('tasks', 'read')], organizationId: 101, projectId: null }))).toBe('needs-context')
  })

  it('gives the fresh-seed reader records access without write actions or rights for saved employees', () => {
    const snapshot = toSnapshot(createSeed())
    const laboratory = { type: 'organization' as const, organizationId: 101, corporationId: 1 }
    expect(can(snapshot, 8, 'constructor.schema', 'read', laboratory)).toBe(true)
    expect(can(snapshot, 8, 'constructor.records', 'read', laboratory)).toBe(true)
    expect(can(snapshot, 8, 'constructor.records', 'create', laboratory)).toBe(false)
    expect(can(snapshot, 8, 'constructor.records', 'update', laboratory)).toBe(false)
    expect(can(snapshot, 8, 'constructor.records', 'delete', laboratory)).toBe(false)
    expect(can(snapshot, 8, 'constructor.schema', 'create', laboratory)).toBe(false)
    expect(can(snapshot, 8, 'constructor.schema', 'update', laboratory)).toBe(false)
    expect(can(snapshot, 8, 'constructor.schema', 'delete', laboratory)).toBe(false)
    expect(can(snapshot, 3, 'constructor.records', 'read', laboratory)).toBe(false)
    expect(createSeed().users.some((user) => user.email === 'constructor.reader@example.test')).toBe(true)
  })

  it('opens the section desk from create or update and not from read or the superadmin capability', () => {
    const desk = {
      id: 'sections',
      labelKey: 'nav.sections',
      descriptionKey: 'nav.sections-description',
      path: '/settings/sections',
      group: 'settings' as const,
      context: 'organization' as const,
      surface: 'navigation' as const,
    }
    expect(sectionAccess(desk, input({ grants: [grant('sections', 'update')], organizationId: 101 }))).toBe('allowed')
    expect(sectionAccess(desk, input({ grants: [grant('sections', 'create')], organizationId: 101 }))).toBe('allowed')
    expect(visibleNavigation(input({ grants: [grant('sections', 'update')], organizationId: 101 })).some((item) => item.id === 'sections')).toBe(false)
    expect(visibleNavigation(input({ grants: [grant('sections', 'create')], organizationId: 101 })).some((item) => item.id === 'sections')).toBe(false)
    expect(visibleNavigation(input({ grants: [grant('sections', 'read')], organizationId: 101 })).some((item) => item.id === 'sections')).toBe(false)
    expect(sectionAccess(desk, input({ systemCapabilities: ['corporate_superadmin'], organizationId: 101 }))).toBe('unavailable')
    expect(APP_SECTIONS.filter((item) => item.path.startsWith('/workspace/sections'))).toEqual([])
  })

  it('keeps work and setup apart and leaves profile, notifications and table catalogs out of the menu', () => {
    expect(APP_SECTIONS.find((item) => item.id === 'tasks')?.group).toBe('work')
    expect(APP_SECTIONS.find((item) => item.id === 'reports')?.group).toBe('work')
    expect(APP_SECTIONS.find((item) => item.id === 'forms')?.group).toBe('settings')
    expect(APP_SECTIONS.find((item) => item.id === 'sections')?.group).toBe('settings')
    expect(APP_SECTIONS.find((item) => item.id === 'access')?.group).toBe('settings')
    expect(APP_SECTIONS.find((item) => item.id === 'constructor')?.group).toBe('settings')
    expect(APP_SECTIONS.find((item) => item.id === 'profile')?.surface).toBe('account')
    expect(APP_SECTIONS.find((item) => item.id === 'notifications')?.surface).toBe('account')
    expect(APP_SECTIONS.some((item) => item.id === 'table-views' || item.path.includes('table-views'))).toBe(false)
    expect(APP_SECTIONS.find((item) => item.id === 'platform-admin')?.surface).toBe('preserved')
    const employee = input({
      grants: [grant('tasks', 'read'), grant('forms', 'read'), grant('reports', 'read')],
      organizationId: 101,
    })
    expect(homeWorkCards(employee).map((item) => item.id)).toEqual(['tasks', 'reports'])
    expect(homeSetupCards(employee).map((item) => item.id)).toEqual([])
    expect(APP_SECTIONS.find((item) => item.id === 'forms')?.listed).toBe(false)
    expect(APP_SECTIONS.find((item) => item.id === 'sections')?.listed).toBe(false)
    expect(APP_SECTIONS.find((item) => item.id === 'constructor')?.listed).not.toBe(false)
    expect(visibleNavigation(employee).some((item) => item.id === 'profile' || item.id === 'notifications' || item.id === 'access')).toBe(false)
  })

  it('shows personnel and reference once the corporation has an organization the subject can read', () => {
    const personnel = input({ grants: [grant('personnel', 'read')], organizationId: 101 })
    const directories = input({ grants: [grant('directories', 'read')], organizationId: 101 })
    expect(visibleOrganizationModules(personnel).map((item) => item.id)).toEqual(['organization-personnel'])
    expect(visibleOrganizationModules(directories).map((item) => item.id)).toEqual(['organization-reference'])
    expect(visibleOrganizationModules(input({
      grants: [grant('registry.workplaces.records', 'read')],
      organizationId: 101,
    })).map((item) => item.id)).toEqual(['organization-reference'])
    expect(visibleOrganizationModules(input({
      grants: [grant('registry.workplaces.records', 'create')],
      organizationId: 101,
    }))).toEqual([])
    expect(visibleOrganizationModules(input({ grants: [grant('organizations', 'read')], organizationId: 101 }))).toEqual([])
    expect(visibleNavigation(personnel).some((item) => item.id === 'organization-personnel')).toBe(false)
    expect(homeSetupCards(personnel).some((item) => item.id === 'organization-personnel' || item.id === 'organization-reference')).toBe(false)
    expect(visibleOrganizationModules(input({ grants: [grant('personnel', 'read')] }))).toEqual([])
    expect(visibleOrganizationModules(input({
      grants: [grant('personnel', 'read', otherOrganization)],
      organizationId: 101,
    }))).toEqual([])
    expect(visibleOrganizationModules(input({
      grants: [grant('projects', 'read', project)],
      organizationId: 101,
    }))).toEqual([])
    expect(visibleOrganizationModules(input({ grants: [grant('org-structure', 'read')], organizationId: 101 })).map((item) => item.id)).toEqual([
      'organization-org-structure',
    ])
    expect(visibleOrganizationModules(input({ grants: [grant('registry.departments.records', 'read')], organizationId: 101 })).map((item) => item.id)).toEqual([
      'organization-org-structure',
      'organization-reference',
    ])
    expect(visibleOrganizationModules(input({ systemCapabilities: ['corporate_superadmin'], organizationId: 101 })).map((item) => item.id)).toEqual([
      'organization-personnel',
      'organization-org-structure',
      'organization-reference',
    ])
    expect(visibleOrganizationModules(input({ systemCapabilities: ['corporate_superadmin'] }))).toEqual([])
    expect(visibleOrganizationModules(input({
      systemCapabilities: ['corporate_superadmin'],
      hasOrganizations: true,
    })).map((item) => item.id)).toEqual([
      'organization-personnel',
      'organization-org-structure',
      'organization-reference',
    ])
    expect(visibleOrganizationModules(input({
      grants: [grant('personnel', 'read')],
      hasOrganizations: true,
    })).map((item) => item.id)).toEqual(['organization-personnel'])
    expect(visibleOrganizationModules(input({
      grants: [grant('organizations', 'read')],
      hasOrganizations: true,
    }))).toEqual([])
    expect(sectionByPath('/settings/organizations')?.id).toBe('organizations-settings')
    expect(sectionByPath('/settings/organizations/101')?.id).toBe('organizations-settings')
    expect(isOrganizationDetailPath('/settings/organizations/101')).toBe(true)
    expect(isOrganizationDetailPath('/settings/organizations/101/')).toBe(true)
    expect(isOrganizationDetailPath('/settings/organizations')).toBe(false)
    expect(isOrganizationDetailPath('/settings/organizations/101/personnel')).toBe(false)
    expect(isOrganizationDetailPath('/settings/organizations/personnel')).toBe(false)
    expect(organizationIdFromPath('/settings/organizations/101')).toBe(101)
    expect(organizationIdFromPath('/settings/organizations/101/')).toBe(101)
    expect(organizationIdFromPath('/settings/organizations/101/personnel')).toBe(101)
    expect(organizationIdFromPath('/settings/organizations/101/reference')).toBe(101)
    expect(organizationIdFromPath('/settings/organizations')).toBeNull()
    expect(organizationIdFromPath('/settings/organizations/personnel')).toBeNull()
    expect(sectionByPath('/settings/organizations/101/personnel')?.id).toBe('organization-personnel')
    expect(sectionByPath('/settings/organizations/101/org-structure')?.id).toBe('organization-org-structure')
    expect(sectionByPath('/settings/organizations/101/reference')?.id).toBe('organization-reference')
    expect(isOrganizationDetailPath('/settings/organizations/101/org-structure')).toBe(false)
    expect(organizationIdFromPath('/settings/organizations/101/org-structure')).toBe(101)
    expect(sectionByPath('/settings/projects')?.id).toBe('projects-settings')
    expect(APP_SECTIONS.find((item) => item.id === 'projects-settings')?.surface).toBe('preserved')
  })

  it('lists the DB constructor from constructor.schema read and keeps the route', () => {
    const section = APP_SECTIONS.find((item) => item.id === 'constructor')!
    expect(section.group).toBe('settings')
    expect(section.surface).toBe('navigation')
    expect(section.context).toBe('organization')
    expect(section.path).toBe(routes.admin.constructor())
    expect(section.labelKey).toBe('nav.constructor')
    expect(sectionByPath('/admin/constructor')?.id).toBe('constructor')
    expect(sectionByPath('/admin/constructor/')?.id).toBe('constructor')
    expect(sectionByPath('/admin/reports')?.id).not.toBe('constructor')

    const reader = input({ grants: [grant('constructor.schema', 'read')], organizationId: 101 })
    expect(visibleNavigation(reader).filter((item) => item.group === 'settings').map((item) => item.id)).toEqual(['constructor'])
    expect(homeSetupCards(reader).map((item) => item.id)).toEqual(['constructor'])
    expect(visibleQuickActions(reader)).toEqual(['open-constructor'])
    expect(sectionAccess(section, reader)).toBe('allowed')

    const editor = input({
      grants: [
        grant('constructor.schema', 'read'),
        grant('constructor.schema', 'create'),
        grant('constructor.schema', 'update'),
        grant('constructor.schema', 'delete'),
      ],
      organizationId: 101,
    })
    expect(visibleNavigation(editor).some((item) => item.id === 'constructor')).toBe(true)
    expect(sectionAccess(section, editor)).toBe('allowed')

    const updateWithoutRead = input({ grants: [grant('constructor.schema', 'update')], organizationId: 101 })
    expect(sectionAccess(section, updateWithoutRead)).toBe('unavailable')
    expect(visibleNavigation(updateWithoutRead).some((item) => item.id === 'constructor')).toBe(false)
    expect(visibleQuickActions(updateWithoutRead)).toEqual([])

    const recordsOnly = input({ grants: [grant('constructor.records', 'read')], organizationId: 101 })
    expect(sectionAccess(section, recordsOnly)).toBe('unavailable')
    expect(visibleNavigation(recordsOnly).some((item) => item.id === 'constructor')).toBe(false)

    const formsOnly = input({ grants: [grant('forms', 'read')], organizationId: 101 })
    expect(visibleNavigation(formsOnly).some((item) => item.id === 'constructor')).toBe(false)

    const tasksOnly = input({ grants: [grant('tasks', 'read')], organizationId: 101 })
    expect(visibleNavigation(tasksOnly).some((item) => item.id === 'constructor')).toBe(false)
    expect(sectionAccess(section, tasksOnly)).toBe('unavailable')

    const pending = input({
      grants: [grant('constructor.schema', 'read')],
      grantsPending: true,
      organizationId: 101,
    })
    expect(visibleNavigation(pending).some((item) => item.id === 'constructor')).toBe(false)

    const capabilityOnly = input({ systemCapabilities: ['corporate_superadmin'], organizationId: 101 })
    expect(sectionAccess(section, capabilityOnly)).toBe('unavailable')
    expect(visibleNavigation(capabilityOnly).some((item) => item.id === 'constructor')).toBe(false)

    const otherOrganizationGrant = input({
      grants: [grant('constructor.schema', 'read', otherOrganization)],
      organizationId: 101,
    })
    expect(sectionAccess(section, otherOrganizationGrant)).toBe('denied-here')
    expect(visibleNavigation(otherOrganizationGrant).some((item) => item.id === 'constructor')).toBe(true)

    const snapshot = toSnapshot(createSeed())
    const see = (userId: number, organizationId: number) => {
      const grants = effectiveGrants(snapshot, userId)
      return {
        visible: visibleNavigation(input({
          grants,
          organizationId,
          hasOrganizations: true,
          systemCapabilities: hasCorporateSuperadmin(snapshot, userId) ? ['corporate_superadmin'] : [],
        })).some((item) => item.id === 'constructor'),
        access: sectionAccess(section, input({
          grants,
          organizationId,
          hasOrganizations: true,
          systemCapabilities: hasCorporateSuperadmin(snapshot, userId) ? ['corporate_superadmin'] : [],
        })),
      }
    }
    expect(hasCorporateSuperadmin(snapshot, 1)).toBe(true)
    expect(see(1, 101)).toEqual({ visible: true, access: 'allowed' })
    expect(see(1, 201)).toEqual({ visible: true, access: 'allowed' })
    expect(see(2, 101)).toEqual({ visible: true, access: 'allowed' })
    expect(see(2, 102)).toEqual({ visible: true, access: 'denied-here' })
    expect(see(8, 101)).toEqual({ visible: true, access: 'allowed' })
    expect(see(8, 102)).toEqual({ visible: true, access: 'denied-here' })
    expect(see(3, 101)).toEqual({ visible: false, access: 'unavailable' })
    expect(see(5, 201)).toEqual({ visible: false, access: 'unavailable' })
    expect(see(6, 101)).toEqual({ visible: false, access: 'unavailable' })
  })
})
