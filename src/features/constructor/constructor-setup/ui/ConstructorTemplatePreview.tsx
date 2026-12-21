import TemplatePreviewTree from './preview-tree/TemplatePreviewTree'
import { previewTreeNodes } from './preview-tree/preview-model'
import { useGetConstructorTemplatePreviewQuery } from '../../../../entities/admin/model/adminSlice'
import type { ConstructorTemplatePreview as Preview } from '../../../../entities/admin/model/constructor-template-preview'
import { getApiMode } from '../../../../shared/config/runtime'

export function PreviewTree({ nodes }: { nodes: Preview['nodes'] }) {
  return <TemplatePreviewTree nodes={previewTreeNodes(nodes)} />
}

export function ConstructorTemplatePreview({ organizationId, templateId }: { organizationId: number | null; templateId: string | null }) {
  const preview = useGetConstructorTemplatePreviewQuery({ organizationId: organizationId ?? 0, templateId: templateId ?? '' }, { skip: getApiMode() !== 'mock' || organizationId == null || !templateId })
  if (getApiMode() !== 'mock' || !templateId) return null
  if (preview.isLoading || preview.isFetching) return <p role="status" className="text-sm text-muted-foreground">Загружаем структуру…</p>
  if (preview.isError || !preview.data) return <p role="alert" className="text-sm text-destructive">Не удалось загрузить предпросмотр шаблона.</p>
  const data = preview.data
  const tabs = data.nodes.reduce((total, node) => total + node.tabs.length, 0)
  return <section aria-label="Предпросмотр шаблона" className="space-y-4 rounded-lg border bg-muted/10 p-4">
    <div><p className="text-xs text-muted-foreground">{data.industry}</p><h3 className="text-base font-semibold">{data.title}</h3><p className="text-sm text-muted-foreground">{data.description}</p><p className="mt-2 text-xs text-muted-foreground">Узлы: {data.nodes.length} · Вкладки: {tabs} · Справочники: {data.directories.length}</p></div>
    <div className="max-h-80 overflow-auto"><PreviewTree nodes={data.nodes} /></div>
    {data.directories.length > 0 && <div><h4 className="text-sm font-medium">Справочники и стартовые значения</h4><ul className="mt-2 space-y-1">{data.directories.map((directory, index) => <li key={`${directory.title}-${index}`} className="rounded border p-2 text-xs"><strong>{directory.title}</strong><p className="mt-1 text-muted-foreground">{directory.values == null ? 'Нет доступа к значениям' : directory.values.length ? directory.values.join(' · ') : 'Значений пока нет'}</p></li>)}</ul></div>}
  </section>
}
