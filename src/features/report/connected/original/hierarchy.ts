import type { AdminPanelNode } from '../../../../entities/admin/model/types'

export function ancestorWell(nodes: AdminPanelNode[] | undefined, node: AdminPanelNode | undefined): AdminPanelNode | undefined {
  let current = node
  const visited = new Set<number>()
  while (current && !visited.has(current.id)) {
    visited.add(current.id)
    if (current.name_en === 'Well' || current.name_ru === 'Скважина') return current
    current = nodes?.find(item => item.id === current?.parent)
  }
  return undefined
}

