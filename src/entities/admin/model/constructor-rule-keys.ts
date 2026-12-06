/**
 * Relation rules in the laboratory template name directory values by their original labels.
 * A rename changes the visible title. The semantic key is the identity taken from the title
 * at the moment the value was created, and it stays put when the title changes.
 */

export function directorySemanticKey(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru-RU')
}

/**
 * A stored key wins over the current title, so renaming a value does not retarget the rule.
 * Entries saved before keys existed still match their current title.
 * An empty label matches only an explicit empty entry in the rule list.
 */
export function ruleMatchesDirectoryValue(
  labels: readonly string[] | undefined,
  currentLabel: string,
  semanticKey: string | null,
): boolean {
  const list = labels ?? []
  if (currentLabel === '' && list.includes('')) return true
  if (semanticKey) {
    return list.some((label) => label !== '' && directorySemanticKey(label) === semanticKey)
  }
  return list.includes(currentLabel)
}
