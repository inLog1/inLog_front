export function relationLabel(identifier: string, entity: string, name?: string): string {
  return `${identifier} — ${name || entity}`
}

