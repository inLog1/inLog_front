import type {
  ConstructorReportTabMode,
  ConstructorTemplateDefinition,
  ConstructorTemplateDirectory,
  ConstructorTemplateField,
  ConstructorTemplateNode,
  ConstructorTemplateTab,
} from './constructor-template'

/** System template id taken from the handoff demo. Version 1 stays `core-storage-lab`. */
export const OIL_GAS_CORE_LAB_ID = 'oil-gas-core-lab'

const STUDY_TYPES = [
  'Газопроницаемость',
  'Диффузионно-адсорбционная активность',
  'Диэлектрическая проницаемость',
  'Ест. остаточная намагниченность',
  'Индуцированная намагниченность',
  'Капиллярные свойства',
  'Коэффициент вытеснения',
  'Магнитная анизотропия',
  'Магнитная восприимчивость',
  'Минеральная плотность',
  'Общая гамма-активность',
  'Общая пористость',
  'Объемная плотность',
  'Остаточная водонасыщенность',
  'Открытая пористость',
  'Параметры структуры по шлифу',
  'Параметры трещиноватости',
  'Поляризуемость',
  'Предел прочности на растяжение',
  'Предел прочности на сжатие',
  'Скорости продольных и поперечных волн (пластовые условия)',
  'Скорости продольных и поперечных волн насыщенной породы',
  'Скорости продольных и поперечных волн сухой породы',
  'Тангенс угла диэлектрических потерь',
  'Температуропроводность',
  'Теплоемкость',
  'Теплопроводность',
  'Уд. электрическое сопротивление (пластовые условия)',
  'Уд. электрическое сопротивление насыщенной породы',
  'Уд. электрическое сопротивление переменному току',
  'Уд. электрическое сопротивление при различной водонасыщенности',
  'Уд. электрическое сопротивление сухой породы',
  'Упруго-деформационные параметры',
  'Пористость',
  'Проницаемость',
]

const SAMPLE_TYPES = [
  'Полноразмерный керн',
  'Пластина на шлиф',
  'Цилиндр 60x20 мм',
  'Цилиндр d=15 мм',
  'Цилиндр d=30 мм (левый)',
  'Куб 40x40x40 мм',
  'Куб 24x24x24 мм',
  'Цилиндр d=30 мм (T)',
  'Цилиндр d=30 мм (II)',
  'Полноразмерный',
  'Куб',
  'Цилиндр',
]

const SUBSAMPLE_TYPES = SAMPLE_TYPES.filter((label) =>
  /цилиндр|куб|пластина/i.test(label) && label !== 'Куб' && label !== 'Цилиндр',
)

function directory(key: string, title: string, values: string[]): ConstructorTemplateDirectory {
  return {
    key,
    title,
    description: `Значения поля «${title}» конструктора БД.`,
    values,
  }
}

function viewTab(key: string, nameRu: string, nameEn: string, relatedTabKeys: string[], reportTabMode: ConstructorReportTabMode): ConstructorTemplateTab {
  return { key, nameEn, nameRu, relatedTabKeys, reportTabMode }
}

function identifier(tabKey: string | null): ConstructorTemplateField {
  return {
    key: tabKey ? `${tabKey}-id` : 'id',
    tabKey,
    nameEn: 'Identifier',
    nameRu: 'ID',
    type: 'integer',
    directoryKey: null,
    relationNodeKey: null,
    relationTabKey: null,
    systemRelation: false,
    matchSourceFieldKey: null,
    matchTargetFieldKey: null,
  }
}

function textField(key: string, nameEn: string, nameRu: string, type: ConstructorTemplateField['type'] = 'string'): ConstructorTemplateField {
  return {
    key,
    tabKey: null,
    nameEn,
    nameRu,
    type,
    directoryKey: null,
    relationNodeKey: null,
    relationTabKey: null,
    systemRelation: false,
    matchSourceFieldKey: null,
    matchTargetFieldKey: null,
  }
}

function listField(key: string, nameEn: string, nameRu: string, directoryKey: string): ConstructorTemplateField {
  return { ...textField(key, nameEn, nameRu, 'dropdown'), directoryKey }
}

function linkField(
  key: string,
  nameEn: string,
  nameRu: string,
  relationNodeKey: string,
  extra: Partial<ConstructorTemplateField> = {},
): ConstructorTemplateField {
  return {
    ...textField(key, nameEn, nameRu, 'string'),
    relationNodeKey,
    systemRelation: true,
    ...extra,
  }
}

function node(
  key: string,
  parentKey: string | null,
  nameEn: string,
  nameRu: string,
  relatedKeys: string[],
  reportMode: ConstructorReportTabMode,
  tabs: ConstructorTemplateTab[],
  fields: ConstructorTemplateField[],
): ConstructorTemplateNode {
  return { key, parentKey, nameEn, nameRu, relatedKeys, reportMode, tabs, fields }
}

/**
 * Structure extracted from the handoff demo template `oil-gas-core-lab`.
 * Legacy measurement columns and working laboratory rows are not part of the template.
 * Links are record references, not a second copy of the demo's identifier strings.
 */
export const OIL_GAS_CORE_LAB_TEMPLATE: ConstructorTemplateDefinition = {
  id: OIL_GAS_CORE_LAB_ID,
  system: true,
  version: 2,
  title: 'Лаборатория кернохранилища',
  industry: 'Нефтегазовая отрасль',
  description: 'Месторождения, кусты, скважины, пробы керна и флюида, исследования и параметры.',
  payload: {
    directories: [
      directory('sample-kind', 'Вид первичной пробы', ['Керн', 'Флюид']),
      directory('sample-type', 'Тип образца', SAMPLE_TYPES),
      directory('fluid-type', 'Тип флюида', ['Нефть', 'Газ', 'Вода', 'Другое']),
      directory('study-category', 'Категория', ['Стандартные', 'Механические', 'Тепловые', 'Химические', 'Электрические', 'Магнитные']),
      directory('study-type', 'Вид исследования', STUDY_TYPES),
      directory('parameter-type', 'Тип параметра', ['Эффективная', 'Динамическая']),
      directory('saturation-fluid', 'Флюид насыщения', ['Керосин', 'Гелий', 'Азот']),
      directory('density-type', 'Вид плотности', ['Минеральная', 'Объёмная']),
    ],
    nodes: [
      node('field', null, 'Field', 'Месторождение', [], 'columns', [], [
        identifier(null),
        textField('description', 'Description', 'Название'),
      ]),
      node('pad', 'field', 'Well pad', 'Куст', ['field'], 'columns', [], [
        identifier(null),
        textField('description', 'Description', 'Название'),
        linkField('field-id', 'Field ID', 'ID месторождение', 'field'),
      ]),
      node('well', 'pad', 'Well', 'Скважина', ['pad', 'field'], 'columns', [], [
        identifier(null),
        textField('description', 'Description', 'Название'),
        linkField('pad-id', 'Well pad ID', 'ID куст', 'pad', {
          matchSourceFieldKey: 'field-id',
          matchTargetFieldKey: 'field-id',
        }),
        linkField('field-id', 'Field ID', 'ID месторождение', 'field'),
        textField('bottomhole', 'Bottomhole depth, m', 'Глубина забоя, м'),
      ]),
      node('wellbore', 'well', 'Wellbore', 'Ствол', ['well'], 'columns', [], [
        identifier(null),
        textField('description', 'Description', 'Название'),
        linkField('well-id', 'Well ID', 'ID скважина', 'well'),
        textField('bottomhole', 'Bottomhole depth, m', 'Глубина забоя, м'),
      ]),
      node('sample', 'wellbore', 'Sample', 'Проба', ['wellbore', 'well'], 'paths', [
        viewTab('sample-core', 'Керн', 'Sample subtype: core', [], 'paths'),
        viewTab('sample-fluid', 'Флюид', 'Sample subtype: fluid', [], 'paths'),
      ], [
        identifier(null),
        textField('description', 'Description', 'Название'),
        linkField('well-id', 'Well ID', 'ID скважина', 'well'),
        textField('depth', 'Sampling depth, m', 'Глубина отбора, м'),
        linkField('wellbore-id', 'Wellbore ID', 'ID ствол', 'wellbore', {
          matchSourceFieldKey: 'well-id',
          matchTargetFieldKey: 'well-id',
        }),
        listField('kind', 'Sample kind', 'Вид первичной пробы', 'sample-kind'),
        identifier('sample-core'),
        identifier('sample-fluid'),
      ]),
      node('core', 'sample', 'Core', 'Керн', ['sample'], 'columns', [], [
        identifier(null),
        textField('description', 'Description', 'Описание'),
        linkField('sample-id', 'Sample ID', 'ID проба', 'sample', { exclusiveGroup: 'primary-sample' }),
        textField('lab-number', 'Laboratory core number', 'Имя/№ Лаб керна'),
        listField('sample-type', 'Sample type', 'Тип образца', 'sample-type'),
        textField('statement', 'Statement number', '№ Весомости'),
        textField('contract', 'Contract number', '№ договора'),
        textField('photo', 'Photo', 'Фото', 'file'),
        linkField('source-id', 'Source sample ID', 'Исходный керн', 'core', {
          matchSourceFieldKey: 'sample-id',
          matchTargetFieldKey: 'sample-id',
          requiredWhenFieldKey: 'sample-type',
          requiredWhenLabels: SUBSAMPLE_TYPES,
          forbiddenWhenFieldKey: 'sample-type',
          forbiddenWhenLabels: ['Полноразмерный керн', 'Полноразмерный'],
          targetLinkMustBeEmpty: true,
          uniqueRootFieldKey: 'sample-type',
          uniqueRootLabels: ['Полноразмерный керн', 'Полноразмерный', ''],
        }),
        textField('length', 'Specimen length, mm', 'Длина, мм', 'decimal'),
        textField('width', 'Specimen width, mm', 'Ширина, мм', 'decimal'),
        textField('height', 'Specimen height, mm', 'Высота, мм', 'decimal'),
        textField('diameter', 'Specimen diameter, mm', 'Диаметр, мм', 'decimal'),
      ]),
      node('fluids', 'sample', 'Fluids', 'Флюид', ['sample'], 'columns', [], [
        identifier(null),
        textField('description', 'Description', 'Описание'),
        linkField('sample-id', 'Sample ID', 'ID проба', 'sample', { exclusiveGroup: 'primary-sample' }),
        listField('fluid-type', 'Fluid type', 'Тип флюида', 'fluid-type'),
        textField('photo', 'Photo', 'Фото', 'file'),
      ]),
      node('studies', 'sample', 'Studies', 'Исследования', ['sample'], 'paths', [
        viewTab('studies-standard', 'Стандартные', 'Study category: standard', ['sample-core'], 'paths'),
        viewTab('studies-mechanical', 'Механические', 'Study category: mechanical', [], 'paths'),
        viewTab('studies-thermal', 'Тепловые', 'Study category: thermal', [], 'paths'),
        viewTab('studies-chemical', 'Химические', 'Study category: chemical', [], 'paths'),
        viewTab('studies-fluids', 'Флюиды', 'Study category: fluids', ['sample-fluid'], 'paths'),
      ], [
        identifier(null),
        linkField('sample-id', 'Sample ID', 'ID пробы', 'sample', {
          matchSourceFieldKey: 'well-id',
          matchTargetFieldKey: 'well-id',
        }),
        linkField('object-id', 'Object ID', 'Объект исследования', 'core', {
          relationNodeKeys: ['fluids'],
          matchSourceFieldKey: 'sample-id',
          matchTargetFieldKey: 'sample-id',
          matchTargetFieldKeys: ['sample-id'],
        }),
        listField('category', 'Category', 'Категория', 'study-category'),
        listField('study-type', 'Study type', 'Вид исследования', 'study-type'),
        textField('method', 'Method', 'Метод и условия'),
        textField('date', 'Date', 'Дата', 'date'),
        linkField('well-id', 'Well ID', 'ID скважины', 'well'),
        identifier('studies-standard'),
        identifier('studies-mechanical'),
        identifier('studies-thermal'),
        identifier('studies-chemical'),
        identifier('studies-fluids'),
      ]),
      node('parameters', 'studies', 'Study results', 'Параметры', ['studies'], 'columns', [
        viewTab('param-porosity', 'Пористость', 'Parameter view: porosity', ['studies-standard'], 'columns'),
        viewTab('param-permeability', 'Проницаемость', 'Parameter view: permeability', ['studies-standard'], 'columns'),
        viewTab('param-core-density', 'Плотность керна', 'Parameter view: core density', ['studies-standard'], 'columns'),
        viewTab('param-fluid-density', 'Плотность флюида', 'Parameter view: fluid density', ['studies-fluids'], 'columns'),
        viewTab('param-viscosity', 'Вязкость флюида', 'Parameter view: fluid viscosity', ['studies-fluids'], 'columns'),
      ], [
        identifier(null),
        linkField('research-id', 'Research ID', 'ID исследования', 'studies', {
          matchSourceFieldKey: 'well-id',
          matchTargetFieldKey: 'well-id',
        }),
        textField('parameter', 'Parameter', 'Показатель'),
        listField('parameter-type', 'Parameter type', 'Тип параметра', 'parameter-type'),
        listField('saturation', 'Saturation fluid', 'Флюид насыщения', 'saturation-fluid'),
        textField('component', 'Component', 'Компонента'),
        textField('value', 'Value', 'Значение', 'decimal'),
        textField('unit', 'Unit', 'Единица измерения'),
        linkField('well-id', 'Well ID', 'ID скважины', 'well'),
        linkField('sample-id', 'Sample ID', 'ID пробы', 'sample'),
        linkField('object-id', 'Object ID', 'Образец / подпроба', 'core', {
          relationNodeKeys: ['fluids'],
          matchSourceFieldKey: 'sample-id',
          matchTargetFieldKey: 'sample-id',
          matchTargetFieldKeys: ['sample-id'],
        }),
        listField('density-type', 'Density type', 'Вид плотности', 'density-type'),
        textField('temperature', 'Measurement temperature', 'Температура, °C', 'decimal'),
        textField('pressure', 'Measurement pressure', 'Давление, МПа', 'decimal'),
        identifier('param-porosity'),
        identifier('param-permeability'),
        identifier('param-core-density'),
        identifier('param-fluid-density'),
        identifier('param-viscosity'),
      ]),
    ],
  },
}
