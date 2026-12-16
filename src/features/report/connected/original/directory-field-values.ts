const prefix = '@directory:'
export const directoryValue = (id: string) => prefix + id
export const directoryRecordId = (value: string) => value.startsWith(prefix) ? value.slice(prefix.length) : ''
export function directoryReportValue(value: string, source: { permissions: { read: boolean }; records: { id: string; label: string; archived: boolean }[] } | null | undefined): string {
  if (!value) return value
  if (!source?.permissions.read) return 'Справочник недоступен'
  const found = source.records.find(record => record.id === directoryRecordId(value))
  return found ? `${found.label}${found.archived ? ' (архив)' : ''}` : 'Значение не найдено'
}

