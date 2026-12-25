import { describe, expect, it } from 'vitest'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildStarter } from '../../../entities/personnel/model/template'
import { RegistryColumnPreview } from './PersonnelRegistry'

describe('registry configuration rendering', () => {
  it('uses the configured order and field labels, without rendering the retired state column', () => {
    const template = buildStarter(7)
    const fields = template.config.fields.map((field) => ({ ...field, label: `Custom ${field.key}` }))
    const ids = ['certification-until', 'department', 'qualification-status', 'position', 'email'].map((key) => fields.find((field) => field.key === key)!.id)
    const i18n = createInstance()
    void i18n.init({ lng: 'en', initImmediate: false, resources: { en: { translation: {} } } })
    const html = renderToStaticMarkup(<I18nextProvider i18n={i18n}><RegistryColumnPreview organizationId={7} fields={fields} columns={['column.fio', ...ids, 'column.state']} rows={[]} /></I18nextProvider>)
    const labels = [...html.matchAll(/<th\b[^>]*>([^<]*)<\/th>/g)].map((match) => match[1])
    expect(labels).toEqual(['personnel.table.employee', ...['certification-until', 'department', 'qualification-status', 'position', 'email'].map((key) => `Custom ${key}`)])
  })
})

