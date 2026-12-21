/**
 * Visual placement of the org chart.
 * Coordinates are not parentId, departmentId, or an assignment.
 * One document belongs to one organization. A missing document means "not arranged yet".
 */

export type OrgSchemeNodeKind = 'department' | 'workplace'

export type OrgSchemePosition = {
  kind: OrgSchemeNodeKind
  id: string
  x: number
  y: number
}

export type OrgSchemeLayout = {
  organizationId: number
  revision: number
  positions: OrgSchemePosition[]
}

export function schemeNodeKey(kind: OrgSchemeNodeKind, id: string): string {
  return `${kind}:${id}`
}

export function emptySchemeLayout(organizationId: number): OrgSchemeLayout {
  return { organizationId, revision: 0, positions: [] }
}
