import { ArrowDown, ArrowUp } from 'lucide-react'
import { Button } from '../../../../shared/ui/button'
import type { LabSettings } from '../../../../entities/request/model/lab-request'
import { defaultSampleRegistryConfig, type SampleRegistryField } from '../../../../entities/sample/model/registry-config'
import { sampleCatalogLabel } from '../../samples/model/catalog-sync'
import { defaultLabSampleFields } from '../model/lab-sample-picker'

export function LabSamplePickerSettings({ settings, onChange, fields = defaultSampleRegistryConfig().fields }: { settings: LabSettings; fields?: SampleRegistryField[]; onChange: (settings: LabSettings) => void }) {
  const ids = [...new Set(['code', ...(settings.samplePicker?.fieldIds ?? defaultLabSampleFields)])]
  const available = [...ids, ...fields.map(field => field.id).filter(id => !ids.includes(id))]
  const setIds = (fieldIds: string[]) => onChange({ ...settings, samplePicker: { fieldIds } })
  return <section className="space-y-3"><h3 className="font-semibold">Выбор проб из реестра</h3><p className="text-sm text-muted-foreground">Выберите поля, которые будут видны в списке проб при назначении испытаний. Поиск работает по выбранным полям. Порядок колонок задаётся стрелками. Реестр проб не изменяется.</p>
    {available.map(id => { const field = fields.find(field => field.id === id); if (!field) return null; const index = ids.indexOf(id); return <div key={id} className="flex items-center gap-2 rounded-lg border border-border p-2"><label className="flex min-w-0 flex-1 items-center gap-2 text-sm"><input type="checkbox" disabled={id === 'code'} checked={index >= 0} onChange={event => setIds(event.target.checked ? [...ids, id] : ids.filter(item => item !== id))} /><span>{sampleCatalogLabel(field)}</span></label>{[-1, 1].map(direction => <Button key={direction} size="icon" variant="ghost" aria-label={`Поле списка проб ${sampleCatalogLabel(field)} ${direction < 0 ? 'вверх' : 'вниз'}`} disabled={index < 0 || index + direction < 1 || !ids[index + direction] || id === 'code'} onClick={() => { const next = [...ids]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; setIds(next) }}>{direction < 0 ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}</Button>)}</div> })}
  </section>
}
