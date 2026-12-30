import type { AttachmentType } from './attachments'
import type { Sample, SampleEvent } from './types'

/** Stored organization kind. The registry uses the same two values as the organization catalog. */
export type SampleOrganizationKind = 'laboratory' | 'customer'

export type SampleDocumentView = {
  fieldId?: string
  id: string
  organizationId: number
  sampleIds: string[]
  type: AttachmentType
  filename: string
  mimeType: string
  size: number
  documentNumber: string
  documentDate: string
  uploadedAt: string
  uploadedBy: string
}

export type SampleListResponse = {
  samples: Sample[]
  organizationKind: SampleOrganizationKind
}

export type SampleResponse = {
  constructorRecordIds?: Record<string, number>
  sample: Sample
}

export type SampleHistoryResponse = {
  events: SampleEvent[]
}

export type SampleDocumentsResponse = {
  documents: SampleDocumentView[]
}

export type SampleBatchResponse = {
  samples: Sample[]
}

export type ConstructorDraftRecord = { id: number; nodeId: number; tabId?: number; values: Record<string, string> }

export type RegisterSampleInput = {
  customValues?: Record<string, string>
  photo?: string
  constructorOrigin?: { nodeId: number; recordId: number; values: Record<string, string>; draftRecords?: ConstructorDraftRecord[]; fromSchema?: boolean; fill?: boolean; fillSelection?: Record<string, number> }
  documentFields?: SampleFieldDocumentsInput[]
  /** Demo form schema; omitted for legacy registration and imports. */
  requiredFields?: string[]
  organizationId: number
  sampleType: string
  field: string
  well: string
  formation?: string
  interval?: string
  collectedAt?: string
  receivedAt?: string
  location?: string
  stage?: string
  inspection?: string
  inspectionNote?: string
  material?: string
  container?: string
  quantity?: string
  supplier?: string
  document?: string
  conditions?: string
  externalCode?: string
}

export type UpdateSampleSchemaInput = {
  customValues?: Record<string, string>
  photo?: string
  /** Legacy local photo, used only before the first persisted photo update. */
  previousPhoto?: string
  documentFields?: SampleFieldDocumentsInput[]
  removeDocumentIds?: string[]
  organizationId: number
  sampleId: string
  values: Record<string, string>
  requiredFields: string[]
}

export type RegisterSubsampleInput = {
  customValues?: Record<string, string>
  photo?: string
  documentFields?: SampleFieldDocumentsInput[]
  /** Demo form schema; omitted for legacy registration and imports. */
  requiredFields?: string[]
  organizationId: number
  parentId: string
  receivedAt?: string
  location?: string
  stage?: string
  inspection?: string
  inspectionNote?: string
  subsampleInterval?: string
  material?: string
  container?: string
  quantity?: string
  supplier?: string
  document?: string
  conditions?: string
  externalCode?: string
  sampleType?: string
  field?: string
  well?: string
  formation?: string
  interval?: string
  collectedAt?: string
  constructorOrigin?: RegisterSampleInput['constructorOrigin']
}

export type RegisterSampleBatchInput = {
  organizationId: number
  csv: string
  constructorOrigin?: RegisterSampleInput['constructorOrigin']
}

export type ChangeSampleStatusInput = {
  organizationId: number
  sampleId: string
  stage: string
  location?: string
  receivedAt?: string
}

export type ChangeSampleInspectionInput = {
  organizationId: number
  sampleId: string
  inspection: string
  inspectionNote: string
}

export type ChangeSamplePlaceInput = {
  organizationId: number
  sampleId: string
  location: string
  receivedAt: string
}

export type SampleFileInput = {
  filename: string
  mimeType: string
  bytes: Uint8Array
}

export type SampleFieldDocumentsInput = { fieldId: string; files: SampleFileInput[] }

export type AddSampleDocumentsInput = {
  organizationId: number
  sampleIds: string[]
  type: string
  documentNumber?: string
  documentDate?: string
  files: SampleFileInput[]
}

export type SampleDocumentLinkInput = {
  organizationId: number
  sampleId: string
  fileId: string
}
