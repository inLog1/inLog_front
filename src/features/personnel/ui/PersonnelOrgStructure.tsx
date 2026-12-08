import { OrgStructureSection } from './org/OrgStructureSection'

/** Personnel and the org-structure section share one department registry and one configuration. */
export function PersonnelOrgStructure({ organizationId, organizationName = '' }: { organizationId: number; organizationName?: string }) {
  return <OrgStructureSection organizationId={organizationId} organizationName={organizationName} />
}
