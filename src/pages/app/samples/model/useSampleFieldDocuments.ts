import { useState } from 'react'
import { toast } from 'sonner'
import { useGetSampleDocumentsQuery } from '../../../../entities/sample'
import type { SampleRegistryField } from './registry-config'
import type { SampleSchemaValues } from './sample-schema'
import { documentNames, emptyFieldFileDraft, inspectFieldFiles } from './sample-field-documents'

export function useSampleFieldDocuments(organizationId: number, fields: SampleRegistryField[], sampleId?: string) {
  const query = useGetSampleDocumentsQuery({ organizationId, sampleId: sampleId ?? '' }, { skip: !sampleId, refetchOnMountOrArgChange: true })
  const [draft, setDraft] = useState(emptyFieldFileDraft)
  const saved = query.currentData?.documents ?? []
  const changed = Object.values(draft.files).some(files => files.length > 0) || draft.removed.length > 0
  const hasFields = fields.some(field => field.type === 'document' && field.id !== 'photo' && !field.constructorFieldId)
  const loading = Boolean(sampleId && hasFields && !query.currentData && !query.isError)
  const error = Boolean(sampleId && hasFields && query.isError)
  return {
    saved, draft, changed, loading, error,
    uploads: Object.entries(draft.files).filter(([, files]) => files.length).map(([fieldId, files]) => ({ fieldId, files })),
    values(values: SampleSchemaValues): SampleSchemaValues {
      return { ...values, ...Object.fromEntries(fields.filter(field => field.type === 'document' && field.id !== 'photo' && !field.constructorFieldId).map(field => [field.id, documentNames(field.id, saved, draft)])) }
    },
    add(field: SampleRegistryField, files: File[]) {
      const problem = inspectFieldFiles(field, files, saved, draft)
      if (problem) { toast.error(problem); return }
      setDraft(current => ({ ...current, files: { ...current.files, [field.id]: [...(current.files[field.id] ?? []), ...files] } }))
    },
    removeSaved(id: string) { setDraft(current => ({ ...current, removed: [...new Set([...current.removed, id])] })) },
    removePending(fieldId: string, index: number) { setDraft(current => ({ ...current, files: { ...current.files, [fieldId]: (current.files[fieldId] ?? []).filter((_, position) => position !== index) } })) },
    restoreRemoved(id: string) { setDraft(current => ({ ...current, removed: current.removed.filter(item => item !== id) })) },
    reset() { setDraft(emptyFieldFileDraft()) },
    async refresh() { if (sampleId) await query.refetch().unwrap() },
  }
}

export type SampleFieldDocumentsController = ReturnType<typeof useSampleFieldDocuments>
