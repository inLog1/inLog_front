import type {
  AccessAuditEntry,
  AccessRole,
  DelegationGrant,
  RoleAssignment,
  RoleGrant,
  SystemCapability,
} from '../../../entities/access/model/types'
import type { FormAnswers, FormSchema } from '../../../entities/form/model/types'
import type { ViewFilter, ViewSort } from '../../../entities/table-view/model/types'
import type { AuthMode } from '../../../shared/config/runtime'
import type { InstallationPhase } from '../../../entities/access/model/accessApi'
import type {
  Department,
  DirectoryDefinition,
  DirectoryEntry,
  Employee,
  OrganizationWorkspace,
  PersonnelConfig,
  TrainingCourse,
  Workplace,
} from '../../../entities/personnel/model/types'
import type { OrgSchemeLayout } from '../../../entities/personnel/model/org-scheme'
import type { OrgStructureConfig } from '../../../entities/personnel/model/org-structure'
import type { RequestRecord } from '../../../entities/request/model/types'
import type { Sample, SampleAttachment, SampleCodeCounters } from '../../../entities/sample'
import type { ConstructorTemplatePayload } from '../../../entities/admin/model/constructor-template'

export type MockUser = {
  id: number
  email: string
  name: string
  patronymic: string
  surname: string
  position: string
  legacyRole: 'member' | 'admin' | 'super_admin'
  status: 'active' | 'blocked'
  /**
   * True only for the original demonstration accounts.
   * Absent or false never accepts the shared fixture password.
   */
  fixturePassword?: boolean
}

export type LocalCredential = {
  userId: number
  salt: string
  hash: string
}

/** A row in the simulated personnel source. It is not a role and not a session. */
export type DirectoryEmployee = {
  id: string
  givenName: string
  surname: string
  patronymic: string
  email: string
  organizationId: number
  providerId: string
  externalSubject: string
  linkedUserId: number | null
}

export type MockIdentity = {
  id: string
  providerId: string
  externalSubject: string
  email: string
  userId: number | null
}

export type MockOrganization = {
  id: number
  corporationId: number
  kind: 'laboratory' | 'customer'
  fullName: string
  shortName: string
  address: string
  /** Digits only. Absent on an older document until an organization is saved with requisites. */
  inn?: string
  /** Digits only. Absent on an older document until an organization is saved with requisites. */
  kpp?: string
  /** Object version for this organization. Absent on older documents until migration writes 1. */
  revision?: number
}

export type MockProject = {
  id: number
  organizationId: number
  corporationId: number
  name: string
  reservoir?: string
  /** Object version for this project. Absent on older documents until migration writes 1. */
  revision?: number
}

export type MockMembership = {
  id: string
  userId: number
  organizationId: number
  kind: 'laboratory' | 'customer'
}

export type MockSessionRecord = {
  id: string
  userId: number
  accessToken: string
  refreshToken: string
}

export type MockTaskStatus = {
  id: number
  projectId: number
  nameEn: string
  nameRu: string
  position: number
}

export type MockTaskTag = {
  id: number
  projectId: number
  name: string
  isSystemic: boolean
}

export type MockTaskParticipant = {
  id: number
  userId: number
}

export type MockTask = {
  id: number
  projectId: number
  slug: string
  name: string
  description: string
  creatorId: number
  priority: 'low' | 'medium' | 'critical' | 'important'
  statusId: number
  statusPosition: number
  dueDateStart: string
  dueDateEnd: string
  parentId: number | null
  archived: boolean
  isTemplate: boolean
  tagIds: number[]
  doers: MockTaskParticipant[]
  supervisor: MockTaskParticipant | null
  createdAt: string
}

export type MockTaskComment = {
  id: number
  taskId: number
  projectId: number
  userId: number
  text: string
  createdAt: string
}

export type MockTaskFile = {
  id: number
  taskId: number
  projectId: number
  filename: string
  mimeType: string
  size: number
  createdAt: string
  /** File bytes. A blob: URL is never stored. */
  bytes: Uint8Array
}

export type MockRequestBasisFile = {
  id: string
  requestId: string
  filename: string
  mimeType: string
  size: number
  createdAt: string
  bytes: Uint8Array
}

export type MockRequestEvent = {
  id: string
  requestId: string
  type: 'sent' | 'review_started' | 'returned' | 'resent' | 'rejected' | 'withdrawn' | 'derived' | 'program_started' | 'program_changed' | 'program_submitted' | 'program_returned' | 'program_approved' | 'request_approved'
  previousApproval?: string
  nextApproval?: string
  userId: number
  at: string
  previousStatus: string
  newStatus: string
  comment?: string
}

export type ConstructorFieldType = 'string' | 'integer' | 'decimal' | 'date' | 'file' | 'dropdown'
export type ConstructorReportTabMode = 'paths' | 'columns'

export type MockConstructorNode = {
  id: number
  organizationId: number
  parentId: number | null
  nameEn: string
  nameRu: string
  relatedNodeIds: number[]
  /** Explicitly required reference fields on the node's own table. */
  requiredRelationFieldIds?: number[]
  /** Stable key from the template that created the node. Rules do not use the label. */
  templateKey?: string
  behaviorProfile?: 'steel' | 'oil' | 'generic'
  /** When set, reports for this node use this layout instead of each tab's layout. */
  reportMode?: ConstructorReportTabMode
}

export type MockConstructorTab = {
  id: number
  organizationId: number
  nodeId: number
  nameEn: string
  nameRu: string
  relatedTabIds: number[]
  /** Stable key from the template that created the tab. */
  templateKey?: string
  reportTabMode?: ConstructorReportTabMode
}

/** Stable field identity. nameEn and nameRu are labels and are not the value key. */
export type MockConstructorField = {
  id: number
  organizationId: number
  nodeId: number
  tabId: number | null
  nameEn: string
  nameRu: string
  type: ConstructorFieldType
  dropdownChoices: string[]
  /** Directory that supplies dropdown values. Absent on fields saved before directory lists. */
  directoryId?: string | null
  relationTargetNodeId?: number | null
  relationTargetTabId?: number | null
  systemRelation?: boolean
  autoRelation?: boolean
  /** Stable key from the template that created the field. */
  templateKey?: string
  relationMatchSourceFieldId?: number | null
  relationMatchTargetFieldId?: number | null
  /** Other nodes that may supply the linked record. Includes the primary target when set. */
  relationTargetNodeIds?: number[]
  /** Other fields on the linked record that may satisfy the match. */
  relationMatchTargetFieldIds?: number[]
  exclusiveGroup?: string | null
  requiredWhenFieldId?: number | null
  requiredWhenLabels?: string[]
  forbiddenWhenFieldId?: number | null
  forbiddenWhenLabels?: string[]
  targetLinkMustBeEmpty?: boolean
  uniqueRootFieldId?: number | null
  uniqueRootLabels?: string[]
  /** Set after a legacy dropdown list was copied into a directory. A second run must not copy it again. */
  legacyMigrationKey?: string | null
}

export type MockConstructorValue = {
  fieldId: number
  value: string
}

export type MockConstructorRecord = {
  id: number
  organizationId: number
  nodeId: number
  tabId: number | null
  values: MockConstructorValue[]
}

export type MockConstructorTemplate = {
  id: string
  organizationId: number
  system: false
  /**
   * local is one organization. corporate is visible in every organization of the same corporation
   * once the caller may read that organization's constructor. Absent means local.
   */
  visibility?: 'local' | 'corporate'
  title: string
  industry: string
  description: string
  payload: ConstructorTemplatePayload
  createdAt: string
}

export type MockConstructorSetup = {
  organizationId: number
  initialized: boolean
  templateId: string | null
}

export type MockReportTemplateFilter = {
  columnId: string
  kind: 'text' | 'number' | 'date' | 'choice' | 'file'
  presence?: 'filled' | 'empty'
  text?: string
  from?: string
  to?: string
  values?: string[]
}

/** Saved report layout. It stores ids and filters, not rows, files or node DTOs. */
export type MockReportTemplate = {
  id: string
  organizationId: number
  ownerUserId: number
  title: string
  nodeIds: number[]
  tabIds: number[]
  fieldIds: number[]
  filters: MockReportTemplateFilter[]
  pathId: string | null
  createdAt: string
  updatedAt: string
  revision: number
}

export type MockForm = {
  id: string
  organizationId: number
  title: string
  description: string
  publishedVersionId: string | null
  revision: number
}

export type MockFormDraft = {
  formId: string
  schema: FormSchema
  baseVersionId: string | null
  revision: number
}

export type MockFormVersion = {
  id: string
  formId: string
  organizationId: number
  number: number
  title: string
  description: string
  schema: FormSchema
  publishedAt: string
  publishedBy: number
  sourceDraftRevision: number
}

export type MockFormRecord = {
  id: string
  organizationId: number
  formId: string
  formVersionId: string
  values: FormAnswers
  createdBy: number
  createdAt: string
}

/** Settings and links. The form, the view and the records stay in their own collections. */
export type MockSection = {
  id: string
  organizationId: number
  publishedVersionId: string | null
  revision: number
  active: boolean
}

export type MockSectionDraft = {
  sectionId: string
  schemaVersion: number
  title: string
  description: string
  iconKey: string
  formId: string
  tableViewId: string
  showCreate: boolean
  createLabel: string
  order: number
  revision: number
}

export type MockSectionVersion = {
  id: string
  sectionId: string
  organizationId: number
  number: number
  schemaVersion: number
  title: string
  description: string
  iconKey: string
  formId: string
  tableViewId: string
  showCreate: boolean
  createLabel: string
  order: number
  publishedAt: string
  publishedBy: number
  sourceDraftRevision: number
}

/** Display settings only. Rows stay in formRecords. */
export type MockTableView = {
  id: string
  organizationId: number
  formId: string
  title: string
  description: string
  columns: string[]
  filters: ViewFilter[]
  sort: ViewSort
  pageSize: number
  schemaVersion: number
  revision: number
  createdBy: number
  updatedBy: number
  updatedAt: string
}

export type MockNotificationRecord = {
  id: number
  userId: number
  type: string
  isRead: boolean
  isDeleted: boolean
  createdAt: string
  data: Record<string, unknown>
}

export type MockFault = {
  path: string
  kind: 'unauthorized' | 'forbidden' | 'network' | 'server' | 'cancel'
} | null

export type MockState = {
  schemaVersion: number
  /**
   * Concurrency token for this document. It is not an access right.
   * A write that carries an older token is refused so it cannot cover a newer record.
   */
  recordRevision?: number
  namespace: string
  installationPhase: InstallationPhase
  authMode: AuthMode
  accessVersion: number
  corporation: { id: number; name: string }
  /**
   * Verified identity of this installation. Null until primary setup.
   * It is written only inside the mock store, never taken from a client payload.
   */
  installationCorporationId?: number | null
  users: MockUser[]
  /** Salted verification values. Plain passwords are not stored. */
  localCredentials?: LocalCredential[]
  /** Simulated personnel source for the active scenario. */
  directoryEmployees?: DirectoryEmployee[]
  identities: MockIdentity[]
  organizations: MockOrganization[]
  projects: MockProject[]
  memberships: MockMembership[]
  roles: AccessRole[]
  grants: RoleGrant[]
  assignments: RoleAssignment[]
  delegations: DelegationGrant[]
  systemCapabilities: SystemCapability[]
  /** Empty on a migrated snapshot. Migration does not invent entries or grants. */
  accessAudit?: AccessAuditEntry[]
  sessions: MockSessionRecord[]
  taskStatuses: MockTaskStatus[]
  taskTags: MockTaskTag[]
  tasks: MockTask[]
  taskComments: MockTaskComment[]
  taskFiles: MockTaskFile[]
  constructorNodes: MockConstructorNode[]
  constructorTabs: MockConstructorTab[]
  constructorFields: MockConstructorField[]
  constructorRecords: MockConstructorRecord[]
  /** Absent on a document from before templates. Migration adds an empty list and does not invent structures. */
  constructorTemplates?: MockConstructorTemplate[]
  constructorSetups?: MockConstructorSetup[]
  /** Report layouts for one user in one organization. Not a second copy of constructor rows. */
  reportTemplates?: MockReportTemplate[]
  forms: MockForm[]
  formDrafts: MockFormDraft[]
  formVersions: MockFormVersion[]
  formRecords: MockFormRecord[]
  /** Empty until a view is saved. Migration does not copy form records into it. */
  tableViews: MockTableView[]
  /** Links and settings. Migration does not copy forms, views or records into these. */
  sections: MockSection[]
  sectionDrafts: MockSectionDraft[]
  sectionVersions: MockSectionVersion[]
  notifications: MockNotificationRecord[]
  /** Empty until the personnel starter runs. Migration does not invent employees. */
  departments: Department[]
  workplaces: Workplace[]
  directoryDefinitions: DirectoryDefinition[]
  directoryEntries: DirectoryEntry[]
  personnelConfigs: PersonnelConfig[]
  /** Absent until migration. Empty does not invent departments. */
  orgStructureConfigs?: OrgStructureConfig[]
  /** Visual card coordinates. Absent until migration. Empty does not move departments. */
  orgSchemeLayouts?: OrgSchemeLayout[]
  employees: Employee[]
  /**
   * Course catalog. Absent until migration, which writes an empty list.
   * Migration does not invent courses or training rows.
   */
  trainingCourses?: TrainingCourse[]
  organizationWorkspaces: OrganizationWorkspace[]
  /**
   * Request records with both parties.
   * Absent on an older document. While absent, serviceRequests still feeds the corporate counter.
   * Once this array is stored, including when it is empty, it is the only counter source.
   */
  requests?: RequestRecord[]
  requestBasisFiles?: MockRequestBasisFile[]
  requestEvents?: MockRequestEvent[]
  /**
   * Sample registry for this installation.
   * Absent on an older document until migration writes an empty list.
   * Logical deletion stays in the row; registration numbers are not reused.
   */
  samples?: Sample[]
  /** File bytes and the samples they belong to. One file may list several samples of one organization. */
  sampleAttachments?: SampleAttachment[]
  sampleRegistrySettings?: Record<number, import('../../../entities/sample/model/registry-config').SampleRegistryConfig>
  labRequestSettings?: Record<number, import('../../../entities/request/model/lab-request').LabSettings>
  labRequests?: import('../../../entities/request/model/lab-request').LabRequest[]
  /**
   * Highest issued root sequence per calendar year.
   * The rows themselves remain the source of occupied numbers. This map is updated in the same write.
   */
  sampleCodeCounters?: SampleCodeCounters
  /**
   * Legacy counter rows from before requests existed.
   * A missing list counts as zero. It is ignored while requests is stored.
   */
  serviceRequests?: Array<{ id: string; organizationId: number; status: string }>
  fault: MockFault
}
