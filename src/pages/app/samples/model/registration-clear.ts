import { initialSchemaValues, type SampleSchemaValues } from './sample-schema'
import type { inheritedRegistrationFields } from './registration'

export function clearedRegistrationValues(
  inherited: ReturnType<typeof inheritedRegistrationFields> | null,
): SampleSchemaValues {
  return inherited ? { ...initialSchemaValues(), ...inherited } : initialSchemaValues()
}
