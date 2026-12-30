import { describe, expect, it } from 'vitest'
import { directoryBelongsToSection, directorySections } from '../../../entities/personnel/model/directory-sections'
import { directoryId } from '../../../entities/personnel/model/template'
import type { DirectoryCatalogSection } from '../../../entities/personnel/model/types'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import { createField, createNode } from '../constructor/service'
import { defaultSampleRegistryConfig } from '../../../entities/sample/model/registry-config'
import { createDirectoryDefinition, listDirectories } from './directories'
import { ensureOrganizationWorkspace } from './workspace'
import { readRegistryConfig, saveRegistryConfig } from '../samples/registry-settings'

function session(email: string, state = createSeed()) {
  const login = loginWithPassword(state, email, PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token?: string }).access_token ?? ''
  return { state: login.state, token }
}

function ownerWorkspace() {
  const owner = session('owner@example.test')
  const workspace = ensureOrganizationWorkspace(owner.state, 101)
  if (!workspace) throw new Error('workspace')
  return { state: workspace, token: owner.token }
}

describe('directory section membership', () => {
  it('lists a constructor dictionary in the catalog with the constructor section', () => {
    const { state, token } = ownerWorkspace()
    const created = createDirectoryDefinition(state, token, {
      organizationId: 101,
      title: 'Список конструктора',
      description: '',
      sections: ['constructor'],
    })
    expect(created.status).toBe(201)
    const body = created.body as { id: string; sections?: string[] }
    expect(body.sections).toEqual(['constructor'])
    const listed = listDirectories(created.state, token, 101)
    expect(listed.status).toBe(200)
    const directories = (listed.body as { directories: Array<{ id: string; key: string; sections?: string[] }> }).directories
    const found = directories.find((item) => item.id === body.id)
    expect(found).toBeTruthy()
    const stored = created.state.directoryDefinitions.find((item) => item.id === body.id)
    expect(stored).toBeTruthy()
    expect(directorySections(stored!)).toEqual(['constructor'])
    expect(directories.filter((item) => item.id === body.id)).toHaveLength(1)
  })

  it('reuses one constructor dictionary for two fields without a second catalog row', () => {
    const { state, token } = ownerWorkspace()
    const created = createDirectoryDefinition(state, token, {
      organizationId: 101,
      title: 'Общий список',
      description: '',
      sections: ['constructor'],
    })
    const directory = created.body as { id: string }
    const node = createNode(created.state, token, 101, { name_en: 'Sample', name_ru: 'Проба', parent: 0, organization: 101 })
    expect(node.status).toBe(201)
    const nodeId = (node.body as { id: number }).id
    const first = createField(node.state, token, 101, {
      name_en: 'Kind',
      name_ru: 'Вид',
      type: 'dropdown',
      group: nodeId,
      directory_id: directory.id,
    })
    expect(first.status).toBe(201)
    const second = createField(first.state, token, 101, {
      name_en: 'Kind again',
      name_ru: 'Вид повтор',
      type: 'dropdown',
      group: nodeId,
      directory_id: directory.id,
    })
    expect(second.status).toBe(201)
    const listed = listDirectories(second.state, token, 101)
    const directories = (listed.body as { directories: Array<{ id: string; title: string }> }).directories
    expect(directories.filter((item) => item.id === directory.id)).toHaveLength(1)
    expect(directories.filter((item) => item.title === 'Общий список')).toHaveLength(1)
    expect(second.state.constructorFields.filter((field) => field.directoryId === directory.id)).toHaveLength(2)
  })

  it('rejects a starter dictionary and a foreign dictionary as a constructor source', () => {
    const { state, token } = ownerWorkspace()
    const node = createNode(state, token, 101, { name_en: 'Sample', name_ru: 'Проба', parent: 0, organization: 101 })
    const nodeId = (node.body as { id: number }).id
    const starter = createField(node.state, token, 101, {
      name_en: 'Dept',
      name_ru: 'Подразделение',
      type: 'dropdown',
      group: nodeId,
      directory_id: directoryId(101, 'departments'),
    })
    expect(starter.status).toBe(400)
    const foreign = createDirectoryDefinition(state, token, {
      organizationId: 102,
      title: 'Чужой список',
      description: '',
      sections: ['constructor'],
    })
    expect(foreign.status).toBe(201)
    const foreignId = (foreign.body as { id: string }).id
    const crossed = createField(node.state, token, 101, {
      name_en: 'Foreign',
      name_ru: 'Чужой',
      type: 'dropdown',
      group: nodeId,
      directory_id: foreignId,
    })
    expect(crossed.status).toBe(400)
    const listed101 = listDirectories(foreign.state, token, 101)
    const ids = (listed101.body as { directories: Array<{ id: string }> }).directories.map((item) => item.id)
    expect(ids).not.toContain(foreignId)
  })

  it('keeps catalog membership for explicit sample sections and rejects a new samples binding outside that section', () => {
    const { state, token } = ownerWorkspace()
    const samples = createDirectoryDefinition(state, token, {
      organizationId: 101,
      title: 'Виды проб',
      description: '',
      sections: ['samples'],
    })
    expect(samples.status).toBe(201)
    const samplesId = (samples.body as { id: string }).id
    const personnel = createDirectoryDefinition(samples.state, token, {
      organizationId: 101,
      title: 'Только персонал',
      description: '',
      sections: ['personnel'],
    })
    const personnelId = (personnel.body as { id: string }).id
    const listed = listDirectories(personnel.state, token, 101)
    const directories = (listed.body as { directories: Array<{ id: string }> }).directories
    expect(directories.some((item) => item.id === samplesId)).toBe(true)
    const samplesDefinition = personnel.state.directoryDefinitions.find((item) => item.id === samplesId)
    const personnelDefinition = personnel.state.directoryDefinitions.find((item) => item.id === personnelId)
    expect(samplesDefinition).toBeTruthy()
    expect(personnelDefinition).toBeTruthy()
    expect(directoryBelongsToSection(samplesDefinition!, 'samples')).toBe(true)
    expect(directoryBelongsToSection(personnelDefinition!, 'samples')).toBe(false)

    const config = readRegistryConfig(personnel.state, token, 101)
    expect(config.status).toBe(200)
    const current = config.body as ReturnType<typeof defaultSampleRegistryConfig>
    const accepted = saveRegistryConfig(personnel.state, token, 101, {
      ...current,
      fields: [...current.fields, {
        id: 'custom-samples-dir',
        label: 'Вид пробы',
        type: 'select',
        section: 'receipt',
        source: 'directory',
        directoryId: samplesId,
        visible: true,
        filterable: true,
        sortable: true,
      }],
    })
    expect(accepted.status).toBe(200)
    const rejected = saveRegistryConfig(accepted.state, token, 101, {
      ...(accepted.body as typeof current),
      fields: [...(accepted.body as typeof current).fields, {
        id: 'custom-personnel-dir',
        label: 'Чужой раздел',
        type: 'select',
        section: 'receipt',
        source: 'directory',
        directoryId: personnelId,
        visible: true,
        filterable: true,
        sortable: true,
      }],
    })
    expect(rejected.status).toBe(400)
  })

  it('keeps an already stored samples binding when the directory later leaves the samples section', () => {
    const { state, token } = ownerWorkspace()
    const samples = createDirectoryDefinition(state, token, {
      organizationId: 101,
      title: 'Виды проб',
      description: '',
      sections: ['samples'],
    })
    const samplesId = (samples.body as { id: string }).id
    const current = readRegistryConfig(samples.state, token, 101).body as ReturnType<typeof defaultSampleRegistryConfig>
    const saved = saveRegistryConfig(samples.state, token, 101, {
      ...current,
      fields: [...current.fields, {
        id: 'custom-kept-dir',
        label: 'Вид пробы',
        type: 'select',
        section: 'receipt',
        source: 'directory',
        directoryId: samplesId,
        visible: true,
        filterable: true,
        sortable: true,
      }],
    })
    expect(saved.status).toBe(200)
    const moved = {
      ...saved.state,
      directoryDefinitions: saved.state.directoryDefinitions.map((item) =>
        item.id === samplesId ? { ...item, sections: ['personnel'] as DirectoryCatalogSection[] } : item,
      ),
    }
    const kept = saveRegistryConfig(moved, token, 101, {
      ...(saved.body as typeof current),
      columnOrder: ['code', 'photo'],
    })
    expect(kept.status).toBe(200)
    expect((readRegistryConfig(kept.state, token, 101).body as typeof current).fields.some((field) => field.directoryId === samplesId)).toBe(true)
  })

  it('keeps directory reads inside the selected organization and hides a foreign lab', () => {
    const owner = ownerWorkspace()
    const listed101 = listDirectories(owner.state, owner.token, 101)
    const listed102 = listDirectories(listed101.state, owner.token, 102)
    expect(listed101.status).toBe(200)
    expect(listed102.status).toBe(200)
    const ids101 = (listed101.body as { directories: Array<{ id: string }> }).directories.map((item) => item.id)
    const ids102 = (listed102.body as { directories: Array<{ id: string }> }).directories.map((item) => item.id)
    expect(ids101.every((id) => id.startsWith('dir:101:'))).toBe(true)
    expect(ids102.every((id) => id.startsWith('dir:102:'))).toBe(true)
    expect(ids101).not.toEqual(ids102)
    const employeeB = session('employee.b@example.test', listed102.state)
    expect(listDirectories(employeeB.state, employeeB.token, 101).status).toBe(403)
  })

  it('does not open another organization catalog or registry for a member of the other lab', () => {
    const owner = ownerWorkspace()
    const created = createDirectoryDefinition(owner.state, owner.token, {
      organizationId: 101,
      title: 'Список конструктора',
      description: '',
      sections: ['constructor'],
    })
    const employee = session('employee.b@example.test', created.state)
    expect(listDirectories(employee.state, employee.token, 101).status).toBe(403)
    expect(readRegistryConfig(employee.state, employee.token, 101).status).not.toBe(200)
    const listed102 = listDirectories(employee.state, employee.token, 102)
    if (listed102.status === 200) {
      const ids = (listed102.body as { directories: Array<{ id: string }> }).directories.map((item) => item.id)
      expect(ids).not.toContain((created.body as { id: string }).id)
    } else {
      expect(listed102.status).toBe(403)
    }
  })
})
