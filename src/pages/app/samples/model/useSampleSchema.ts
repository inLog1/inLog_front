import { useGetSampleRegistryConfigQuery } from '../../../../entities/sample/model/sampleApi'
import { defaultSampleRegistryConfig } from './registry-config'
const DEFAULT = defaultSampleRegistryConfig()
export function useSampleSchema(organizationId: number) {
  return useGetSampleRegistryConfigQuery(organizationId, {refetchOnMountOrArgChange: true, pollingInterval: 5000}).currentData ?? DEFAULT
}
