import { KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'

export const settingsTableClass = 'w-full table-fixed [&_th]:px-1.5 [&_td]:px-1.5'
export const settingsRegistryTableClass = `${settingsTableClass} min-w-[42rem]`
export const settingsCardTableClass = `${settingsTableClass} min-w-[40rem]`
export const settingsDragHeadClass = 'w-10'
export const settingsRegistryFieldHeadClass = 'w-56'
export const settingsCardFieldHeadClass = 'w-72'
export const settingsRequiredHeadClass = 'w-28'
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
