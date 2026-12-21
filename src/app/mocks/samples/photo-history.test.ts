import { expect, it } from 'vitest'
import type { Sample } from '../../../entities/sample'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import { registerSample, updateSampleSchema } from './service'
const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ4QAAAAASUVORK5CYII='
const replacement = 'data:image/jpeg;base64,/9j/2Q=='
function fixture() {
  const login = loginWithPassword(createSeed(), 'admin.a@example.test', PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token: string }).access_token
  const created = registerSample(login.state, token, { organizationId: 101, sampleType: 'Керн', field: 'Завод', well: 'Изделие', receivedAt: '2026-12-18', location: 'Склад', photo })
  expect(created.status).toBe(201)
  return { state: created.state, token, sample: (created.body as { sample: Sample }).sample }
}
it('persists registration photo, replacement and removal with real audit entries and no duplicates', () => {
  const { state, token, sample } = fixture()
  expect(sample.photo).toBe(photo)
  expect(sample.events.at(-1)?.text).toBe('Добавлено фото пробы')
  const update = { organizationId: 101, sampleId: sample.id, values: { location: 'Склад Б' }, requiredFields: [], photo: replacement }
  const changed = updateSampleSchema(state, token, update)
  expect(changed.status).toBe(200)
  const saved = (changed.body as { sample: Sample }).sample
  expect(saved.photo).toBe(replacement)
  expect(saved.location).toBe('Склад Б')
  expect(saved.events.some(event => event.text === 'Заменено фото пробы')).toBe(true)
  const again = updateSampleSchema(changed.state, token, update)
  expect((again.body as { sample: Sample }).sample.events).toEqual(saved.events)
  const removed = updateSampleSchema(changed.state, token, { ...update, photo: '' })
  expect((removed.body as { sample: Sample }).sample.photo).toBe('')
  expect((removed.body as { sample: Sample }).sample.events.at(-1)?.text).toBe('Удалено фото пробы')
})
it('keeps the old photo, location and history if a replacement document is invalid', () => {
  const { state, token, sample } = fixture()
  const failed = updateSampleSchema(state, token, { organizationId: 101, sampleId: sample.id, values: { location: 'Не сохранять' }, requiredFields: [], photo: replacement, documentFields: [{ fieldId: 'sampleDocuments', files: [{ filename: 'bad.exe', mimeType: 'application/octet-stream', bytes: new Uint8Array([1]) }] }] })
  expect(failed.status).toBe(400)
  expect(failed.state).toBe(state)
  expect(state.samples?.find(item => item.id === sample.id)?.photo).toBe(photo)
  expect(updateSampleSchema(state, token, { organizationId: 101, sampleId: sample.id, values: {}, requiredFields: [], photo: 'https://example.com/not-a-photo' }).status).toBe(400)
})
it('does not trust client-provided old photo for audit history', () => {
  const { state, token, sample } = fixture()
  const legacy = { ...state, samples: state.samples?.map(item => item.id === sample.id ? { ...item, photo: undefined } : item) }
  const changed = updateSampleSchema(legacy, token, { organizationId: 101, sampleId: sample.id, values: {}, requiredFields: [], photo: replacement, previousPhoto: photo })
  const saved = (changed.body as { sample: Sample }).sample
  expect(saved.photo).toBe(replacement)
  expect(saved.events.at(-1)?.text).toBe('Добавлено фото пробы')
})
