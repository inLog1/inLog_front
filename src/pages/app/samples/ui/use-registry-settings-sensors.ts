import { KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'

export const settingsTableClass = 'w-full table-fixed [&_th]:min-w-0 [&_th]:whitespace-normal [&_th]:px-1.5 [&_td]:min-w-0 [&_td]:px-1.5'
export const settingsRegistryTableClass = settingsTableClass
export const settingsCardTableClass = settingsTableClass
export const settingsStepsTableClass = settingsTableClass
export const settingsDragHeadClass = 'w-10'
export const settingsCardFieldHeadClass = 'w-[20%] md:w-[26%]'
export const settingsCardTypeHeadClass = 'w-[18%] md:w-[20%]'
export const settingsCardGroupHeadClass = 'w-[24%]'
export const settingsCustomFieldHeadClass = 'w-[24%] md:w-[28%]'
export const settingsCustomTypeHeadClass = 'w-[22%]'
export const settingsCustomGroupHeadClass = 'w-[28%]'
export const settingsRegistryFieldHeadClass = 'w-[16%] md:w-[22%]'
export const settingsRegistryTypeHeadClass = 'w-[14%] md:w-[16%]'
export const settingsRegistryWidthHeadClass = 'w-[12%]'
export const settingsRequiredHeadClass = 'w-[12%]'
export const settingsCheckboxColHeadClass = 'w-[10%]'
export const settingsRegistrySortHeadClass = 'w-[12%]'
export const settingsDeleteHeadClass = 'w-[12%] text-right md:w-[10%]'
export const settingsStepsDeleteHeadClass = 'w-12 text-right'
export const settingsDeleteCellClass = 'text-right'
export const settingsCheckboxHeadClass = 'text-center'
export const settingsCheckboxCellClass = 'text-center [&:has([role=checkbox])]:pr-1.5'
export const settingsTypeCellClass = 'min-w-0 whitespace-normal break-words'
export const settingsSelectCellClass = 'min-w-0'
export const settingsSelectClass = 'min-w-0 max-w-full'
export const settingsFieldCellClass = 'min-w-0'
export const settingsTableWrapClass = '@container min-w-0 rounded-lg border border-border'
export const settingsTableContainerClass = 'overflow-visible'
export const settingsCompactHeadLabelClass = '@max-[40rem]:sr-only'

export function useRegistrySettingsSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
}
