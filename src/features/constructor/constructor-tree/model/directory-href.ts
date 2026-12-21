import { routes } from '../../../../shared/lib/routes'

/** Opens the directory inside the same organization. It does not create a constructor relation. */
export function constructorDirectoryHref(organizationId: number, directoryId: string): string {
  const params = new URLSearchParams({
    org: String(organizationId),
    directory: directoryId,
  })
  return `${routes.settings.organizationReference(organizationId)}?${params.toString()}`
}
