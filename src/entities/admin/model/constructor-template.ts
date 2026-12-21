export const CORE_STORAGE_TEMPLATE_ID = 'core-storage-lab'

export type ConstructorTemplateFieldType = 'string' | 'integer' | 'decimal' | 'date' | 'file' | 'dropdown'

export type ConstructorReportTabMode = 'paths' | 'columns'

export type ConstructorTemplateField = {
  key: string
  tabKey: string | null
  nameEn: string
  nameRu: string
  type: ConstructorTemplateFieldType
  directoryKey: string | null
  relationNodeKey: string | null
  relationTabKey: string | null
  systemRelation: boolean
  autoRelation?: boolean
  /** Another field on the same record. Its record ref must equal the target record's match field. */
  matchSourceFieldKey: string | null
  matchTargetFieldKey: string | null
  /** Extra nodes whose records may be chosen. The primary target stays in relationNodeKey. */
  relationNodeKeys?: string[]
  /** Extra fields on the chosen record that may satisfy the match. */
  matchTargetFieldKeys?: string[]
  /** Records on other nodes that share this group cannot point at the same record. */
  exclusiveGroup?: string | null
  requiredWhenFieldKey?: string | null
  requiredWhenLabels?: string[]
  forbiddenWhenFieldKey?: string | null
  forbiddenWhenLabels?: string[]
  /** The chosen record's value of this same field must be empty. */
  targetLinkMustBeEmpty?: boolean
  uniqueRootFieldKey?: string | null
  uniqueRootLabels?: string[]
}

export type ConstructorTemplateTab = {
  key: string
  nameEn: string
  nameRu: string
  relatedTabKeys: string[]
  reportTabMode: ConstructorReportTabMode
}

export type ConstructorTemplateNode = {
  key: string
  parentKey: string | null
  nameEn: string
  nameRu: string
  relatedKeys: string[]
  requiredRelationFieldKeys?: string[]
  behaviorProfile?: 'steel' | 'oil' | 'generic'
  tabs: ConstructorTemplateTab[]
  fields: ConstructorTemplateField[]
  /** Report layout for this node. Tabs keep their own mode when this is absent. */
  reportMode?: ConstructorReportTabMode
}

export type ConstructorTemplateDirectory = {
  key: string
  title: string
  description: string
  /** Starter labels only. Working records are never part of a template. */
  values: string[]
  /**
   * Stable keys aligned with `values`. Absent on templates saved before semantic keys.
   * Applying such a template derives the key from the label.
   */
  valueKeys?: string[]
}

export type ConstructorTemplatePayload = {
  nodes: ConstructorTemplateNode[]
  directories: ConstructorTemplateDirectory[]
}

export type ConstructorTemplateDefinition = {
  id: string
  system: boolean
  /** 1 is the earlier written template. 2 follows the handoff demo. */
  version: number
  title: string
  industry: string
  description: string
  payload: ConstructorTemplatePayload
}

function tab(key: string, nameEn: string, nameRu: string, reportTabMode: ConstructorReportTabMode = 'paths'): ConstructorTemplateTab {
  return { key, nameEn, nameRu, relatedTabKeys: [], reportTabMode }
}

function nameField(tabKey: string): ConstructorTemplateField {
  return {
    key: `${tabKey}-name`,
    tabKey,
    nameEn: 'Name',
    nameRu: 'Название',
    type: 'string',
    directoryKey: null,
    relationNodeKey: null,
    relationTabKey: null,
    systemRelation: false,
    matchSourceFieldKey: null,
    matchTargetFieldKey: null,
  }
}

function linkField(
  key: string,
  tabKey: string,
  nameEn: string,
  nameRu: string,
  relationNodeKey: string,
  matchSourceFieldKey: string | null = null,
  matchTargetFieldKey: string | null = null,
): ConstructorTemplateField {
  return {
    key,
    tabKey,
    nameEn,
    nameRu,
    type: 'string',
    directoryKey: null,
    relationNodeKey,
    relationTabKey: 'main',
    systemRelation: true,
    matchSourceFieldKey,
    matchTargetFieldKey,
  }
}

function entity(
  key: string,
  parentKey: string | null,
  nameEn: string,
  nameRu: string,
  relatedKeys: string[],
  fields: ConstructorTemplateField[],
  reportTabMode: ConstructorReportTabMode = 'paths',
): ConstructorTemplateNode {
  return {
    key,
    parentKey,
    nameEn,
    nameRu,
    relatedKeys,
    tabs: [tab('main', 'General', 'Основные данные', reportTabMode)],
    fields: [nameField('main'), ...fields],
  }
}

/**
 * Industry structure described for the core-storage laboratory.
 * The handoff demo file is not in this repository, so the template follows that written structure
 * and does not add extra laboratory constraints.
 * Working records and organization-specific directory values are not included.
 */
export const CORE_STORAGE_TEMPLATE: ConstructorTemplateDefinition = {
  id: CORE_STORAGE_TEMPLATE_ID,
  system: true,
  version: 1,
  title: 'Лаборатория кернохранилища',
  industry: 'Нефтегаз',
  description: 'Месторождения, кусты, скважины, стволы, пробы, керн, флюиды, образцы, исследования и параметры.',
  payload: {
    directories: [],
    nodes: [
      entity('field', null, 'Field', 'Месторождение', [], []),
      entity('pad', 'field', 'Pad', 'Куст', ['field'], [
        linkField('pad-field', 'main', 'Field', 'Месторождение', 'field'),
      ]),
      entity('well', 'pad', 'Well', 'Скважина', ['field'], [
        linkField('well-pad', 'main', 'Pad', 'Куст', 'pad', 'well-field', 'pad-field'),
        linkField('well-field', 'main', 'Field', 'Месторождение', 'field'),
      ]),
      entity('wellbore', 'well', 'Wellbore', 'Ствол', ['well'], [
        linkField('wellbore-well', 'main', 'Well', 'Скважина', 'well'),
      ]),
      entity('sample', 'well', 'Sample', 'Проба', ['well'], [
        linkField('sample-well', 'main', 'Well', 'Скважина', 'well'),
      ]),
      entity('core', 'sample', 'Core', 'Керн', ['sample'], [
        linkField('core-sample', 'main', 'Sample', 'Проба', 'sample'),
      ]),
      entity('fluid', 'sample', 'Fluid', 'Флюид', ['sample'], [
        linkField('fluid-sample', 'main', 'Sample', 'Проба', 'sample'),
      ]),
      entity('specimen', 'sample', 'Specimen', 'Образец', ['sample', 'core'], [
        linkField('specimen-sample', 'main', 'Sample', 'Проба', 'sample'),
        linkField('specimen-core', 'main', 'Core', 'Керн', 'core', 'specimen-sample', 'core-sample'),
      ], 'columns'),
      entity('study', 'specimen', 'Study', 'Исследование', ['specimen'], [
        linkField('study-specimen', 'main', 'Specimen', 'Образец', 'specimen'),
      ], 'columns'),
      entity('parameter', 'study', 'Parameter', 'Параметр исследования', ['study'], [
        linkField('parameter-study', 'main', 'Study', 'Исследование', 'study'),
      ], 'columns'),
    ],
  },
}

export function templateNodeKeys(payload: ConstructorTemplatePayload): string[] {
  return payload.nodes.map((node) => node.key)
}

export function templateHasRecordPayload(payload: ConstructorTemplatePayload): boolean {
  return payload.nodes.some((node) => node.fields.some((field) => field.key === 'record'))
}
