export type ConstructorTemplatePreview = {
  title: string
  industry: string
  description: string
  nodes: Array<{
    key: string
    parentKey: string | null
    relatedKeys: string[]
    name: string
    links: string[]
    fields: Array<{ name: string; type: string }>
    tabs: Array<{ key: string; name: string; links: string[]; fields: Array<{ name: string; type: string }> }>
  }>
  directories: Array<{ title: string; values: string[] | null }>
}
