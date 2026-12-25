export const PERSONNEL_TEMPLATE_ID = 'personnel-starter'
export const PERSONNEL_TEMPLATE_VERSION = 2
export const COLUMN_FIO = 'column.fio'
export const COLUMN_STATE = 'column.state'

export const PERSONNEL_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'date',
  'checkbox',
  'directory',
  'file',
  'photo',
  'phone',
  'email',
] as const
export type PersonnelFieldType = (typeof PERSONNEL_FIELD_TYPES)[number]

export const CATALOG_ATTRIBUTE_TYPES = [
  'text',
  'textarea',
  'number',
  'date',
  'checkbox',
  'file',
  'photo',
  'phone',
  'email',
] as const
export type CatalogAttributeType = (typeof CATALOG_ATTRIBUTE_TYPES)[number]

export const CATALOG_DATE_DISPLAY_FORMATS = ['dmy', 'my', 'y'] as const
export type CatalogDateDisplayFormat = (typeof CATALOG_DATE_DISPLAY_FORMATS)[number]

export type DirectoryAttributeConstraints = {
  maxLength?: number | null
  min?: number | null
  max?: number | null
  step?: number | null
  integer?: boolean
  minDate?: string | null
  maxDate?: string | null
  dateFormat?: CatalogDateDisplayFormat | null
  extensions?: string | null
  maxFileSizeMb?: number | null
  maxFileCount?: number | null
  photoFormats?: string | null
  maxPhotoSizeMb?: number | null
  maxPhotoCount?: number | null
  phoneMask?: string | null
  validateEmailFormat?: boolean
  maxEmailLength?: number | null
}

export const PERSONNEL_GROUPS = ['personal', 'contacts', 'work', 'tenure', 'qualification', 'custom'] as const
export type PersonnelGroup = (typeof PERSONNEL_GROUPS)[number]

export const PERSONNEL_BLOCK_KINDS = ['single', 'repeating'] as const
export type PersonnelBlockKind = (typeof PERSONNEL_BLOCK_KINDS)[number]

export const PERSONNEL_ACCESS_MODES = ['inherit', 'roles'] as const
export type PersonnelAccessMode = (typeof PERSONNEL_ACCESS_MODES)[number]

/** Card tabs created with a new organization. The employee tab stays on the card. */
export const STANDARD_CARD_TABS = [
  { key: 'employee', label: 'Сотрудник', system: true },
  { key: 'permits', label: 'Допуски', system: false },
  { key: 'education', label: 'Образование', system: false },
  { key: 'training', label: 'Обучение', system: false },
  { key: 'medical', label: 'Мед. осмотры', system: false },
  { key: 'qualification', label: 'Квалификация и МСИ', system: false },
  { key: 'methods', label: 'Методики', system: false },
  { key: 'documents', label: 'Документы', system: false },
] as const

/** Section tabs, separate from the employee card. */
export const STANDARD_SECTION_VIEWS = [
  { key: 'registry', label: 'Реестр сотрудников', system: true, configurable: true },
  { key: 'structure', label: 'Орг. структура', system: false, configurable: true },
  { key: 'schedules', label: 'Графики', system: false, configurable: true },
  { key: 'admitted', label: 'Списки допущенных', system: false, configurable: true },
  { key: 'courses', label: 'Курсы обучения', system: false, configurable: true },
  { key: 'documents', label: 'Документы', system: false, configurable: true },
] as const

export type PersonnelAccessRule = {
  mode: PersonnelAccessMode
  viewRoleIds: string[]
  editRoleIds: string[]
}

export type PersonnelFieldConstraints = DirectoryAttributeConstraints & {
  /** Stable id of another date field. The label is not the reference. */
  compareDateFieldId?: string | null
  /** This value must be on or after (`gte`) or on or before (`lte`) the other field. */
  compareDateOp?: 'gte' | 'lte' | null
}

export type PersonnelFieldOrigin =
  | { type: 'custom' }
  | { type: 'directory' }
  | { type: 'attribute'; attributeId: string }
  | { type: 'attribute-copy'; attributeId: string }

export const IDENTITY_FIELD_KEYS = ['last-name', 'first-name'] as const

export type DirectorySource =
  | { type: 'manual' }
  | { type: 'registry'; registry: 'departments' | 'workplaces' }

/** Sidebar / table grouping for a directory definition (without the synthetic “all” bucket). */
export const DIRECTORY_CATALOG_SECTIONS = [
  'equipment',
  'test-requests',
  'org-structure',
  'personnel',
  'measurements',
  'constructor',
  'samples',
  'other',
] as const
export type DirectoryCatalogSection = (typeof DIRECTORY_CATALOG_SECTIONS)[number]

export type DirectoryField = {
  id: string
  key: string
  label: string
  type: CatalogAttributeType
  required: boolean
  archived: boolean
  constraints?: DirectoryAttributeConstraints
  /** Shared id when the same attribute was added to several directories at once. */
  bundleId?: string
}

export type DirectoryDefinition = {
  id: string
  organizationId: number
  key: string
  title: string
  description: string
  revision: number
  fields: DirectoryField[]
  source: DirectorySource
  /** When set, overrides starter key → section mapping for catalog, pickers and mock checks. */
  sections?: DirectoryCatalogSection[]
  /** Attribute catalog placement, independent from directory placement. */
  attributeSections?: DirectoryCatalogSection[]
  attributeOrder?: number
  attributeGroupId?: string
  archived: boolean
}

export type DirectoryEntry = {
  id: string
  organizationId: number
  directoryId: string
  values: Record<string, string>
  revision: number
  archived: boolean
  /**
   * Identity of the title at creation. Renaming the visible title does not change it.
   * Relation rules compare this key with the original template labels.
   */
  semanticKey?: string
}

export type Department = {
  id: string
  organizationId: number
  name: string
  code: string
  parentId: string | null
  /** Stable id of an org-structure node type. The name is not the link. */
  kindId?: string | null
  /** Planned headcount. Null means the plan is not set; zero is a real empty plan. */
  staffCount?: number | null
  revision: number
  archived: boolean
  /** User-defined directory field values (registry extensions). */
  values?: Record<string, string>
  /** Values of org-structure card fields. Keys are field ids, not labels. */
  attributes?: Record<string, string>
}

export type Workplace = {
  id: string
  organizationId: number
  name: string
  departmentId: string | null
  revision: number
  archived: boolean
  values?: Record<string, string>
}

export type PersonnelTab = {
  id: string
  label: string
  order: number
  system: boolean
  /** Stable key of a standard card tab. A renamed label does not change it. */
  builtinKey?: string | null
  visible?: boolean
  archived?: boolean
  access?: PersonnelAccessRule
}

export type PersonnelBlock = {
  catalogSections?: DirectoryCatalogSection[]
  id: string
  tabId: string
  label: string
  kind: PersonnelBlockKind
  order: number
  system: boolean
  visible: boolean
  archived: boolean
  access?: PersonnelAccessRule
}

export type PersonnelField = {
  id: string
  key: string
  label: string
  tabId: string
  /** Null places the field directly on the tab. */
  blockId?: string | null
  group: PersonnelGroup
  type: PersonnelFieldType
  directoryKey: string | null
  required: boolean
  visible: boolean
  system: boolean
  archived: boolean
  order: number
  /** True when a future external source owns the value. The starter leaves this false. */
  sourceOwned: boolean
  constraints?: PersonnelFieldConstraints
  access?: PersonnelAccessRule
  origin?: PersonnelFieldOrigin
}

export type PersonnelSectionView = {
  id: string
  key: string
  label: string
  order: number
  visible: boolean
  system: boolean
  /** False when the section has no subject model yet. Hiding it does not invent that model. */
  configurable: boolean
}

export const SCHEDULE_VIEW_KEYS = ['training', 'attestation', 'medical'] as const
export type ScheduleViewKey = (typeof SCHEDULE_VIEW_KEYS)[number]

/** Nested tabs of the schedules section. Hiding one does not delete employee rows. */
export type PersonnelScheduleView = {
  id: string
  key: ScheduleViewKey
  label: string
  order: number
  visible: boolean
  system: boolean
  access?: PersonnelAccessRule
}

export type PersonnelTableColumn = {
  id: string
  visible: boolean
  order: number
  /** Empty keeps the built-in label. The id remains the data key. */
  label: string
}

export type PersonnelTableFilterConfig = {
  id: string
  enabled: boolean
}

/** Display settings for one personnel table. Working rows are not stored here. */
export type PersonnelTableConfig = {
  tableId: string
  columns: PersonnelTableColumn[]
  filters: PersonnelTableFilterConfig[]
  access?: PersonnelAccessRule
}

export const COURSE_PERIOD_UNITS = ['day', 'month', 'year'] as const
export type CoursePeriodUnit = (typeof COURSE_PERIOD_UNITS)[number]

export type CoursePeriodicity = {
  count: number
  unit: CoursePeriodUnit
}

/** Catalog course. Assignments and completions stay on the employee training rows. */
export type TrainingCourse = {
  id: string
  organizationId: number
  title: string
  organizer: string
  periodicity: CoursePeriodicity | null
  program: string
  archived: boolean
  revision: number
}

export type PersonnelConfig = {
  organizationId: number
  revision: number
  templateId: string
  templateVersion: number
  tabs: PersonnelTab[]
  blocks?: PersonnelBlock[]
  fields: PersonnelField[]
  columns: string[]
  sectionViews?: PersonnelSectionView[]
  /** Absent until the first save of table settings. Defaults apply until then. */
  tableConfigs?: PersonnelTableConfig[]
  /** Absent until migration. Defaults apply until then. */
  scheduleViews?: PersonnelScheduleView[]
  createdAt?: string
  updatedAt?: string
}

export type PersonnelRepeatRow = {
  id: string
  blockId: string
  values: Record<string, PersonnelValue>
}

export type EmployeeSource = 'manual' | 'integration'

export type PersonnelValue = string | number | boolean | null

export type Employee = {
  id: string
  organizationId: number
  accountId: number | null
  revision: number
  archived: boolean
  source: EmployeeSource
  sourceId: string | null
  externalId: string | null
  values: Record<string, PersonnelValue>
  /** Rows of repeating blocks. Scalar field values stay in `values`. */
  rows?: PersonnelRepeatRow[]
}

export type OrganizationWorkspace = {
  organizationId: number
  templateId: string
  templateVersion: number
}

export type DirectoryPermissions = {
  read: boolean
  /** Manual directories reuse directories.update. Registries use records.create. */
  create: boolean
  update: boolean
  archive: boolean
  delete: boolean
  /** Manual directories.structure, or registry schema update. */
  structure: boolean
  schemaRead: boolean
  schemaCreate: boolean
  schemaUpdate: boolean
  schemaDelete: boolean
}

export type PersonnelPermissions = {
  create: boolean
  update: boolean
  archive: boolean
  structure: boolean
  account: boolean
  users: boolean
  roles: boolean
  directoriesUpdate: boolean
}

export type ReferenceOption = {
  id: string
  label: string
  archived: boolean
  missing?: boolean
  /** Set for workplace options so the employee form can keep the selected department. */
  departmentId?: string | null
}

export type StarterParts = {
  workspace: OrganizationWorkspace
  directories: DirectoryDefinition[]
  entries: DirectoryEntry[]
  config: PersonnelConfig
}
