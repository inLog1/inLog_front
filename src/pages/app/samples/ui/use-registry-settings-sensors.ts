import { KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'

export const settingsDeleteHeadClass = 'w-12 text-right'
export const settingsDeleteCellClass = 'text-right'
export const settingsCheckboxHeadClass = 'text-center'
export const settingsCheckboxCellClass = 'text-center [&:has([role=checkbox])]:pr-1.5'

export function useRegistrySettingsSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
}
