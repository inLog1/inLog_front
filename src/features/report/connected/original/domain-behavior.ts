/** New schemas use explicit links and field types. Older demo schemas retain their established industry rules. */
export function legacyIndustryNode(node: { demoBehaviorProfile?: string; demo_behavior_profile?: string } | null | undefined): boolean {
  return !!node && node.demoBehaviorProfile !== 'generic' && node.demo_behavior_profile !== 'generic'
}

