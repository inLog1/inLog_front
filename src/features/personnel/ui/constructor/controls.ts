export const controlClass = 'h-9 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-60'

export function dragId(kind: 'tab' | 'block' | 'field' | 'col' | 'add' | 'view' | 'list', id: string) {
  return `${kind}|${id}`
}

export function parseDragId(value: string): { kind: string; id: string } | null {
  const index = value.indexOf('|')
  if (index <= 0) return null
  return { kind: value.slice(0, index), id: value.slice(index + 1) }
}
