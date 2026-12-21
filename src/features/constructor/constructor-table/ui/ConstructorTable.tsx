import { format } from 'date-fns'
import { enUS, ru } from 'date-fns/locale'
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Edit,
  File,
  FileSpreadsheet,
  Hash,
  List,
  MoreHorizontal,
  Plus,
  Trash2,
  Type,
  Upload,
  X as XIcon
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { AdminPanelGroup, AdminPanelRowRequest } from '../../../../entities/admin/model/types'
import { isDecimalText, isIntegerText } from '../../../../entities/admin/model/constructor-refs'
import { DATE_VIEW_FORMAT } from '../../../../shared/config/constants'
import { errorsHandler } from '../../../../shared/lib/errors-handler'
import { cn, formatFileName } from '../../../../shared/lib/utils'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../../shared/ui/alert-dialog'
import { Button } from '../../../../shared/ui/button'
import { DatePicker } from '../../../../shared/ui/date-picker'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../../../shared/ui/dropdown-menu'
import { Input } from '../../../../shared/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '../../../../shared/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../shared/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../../shared/ui/tooltip'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../../shared/ui/table'
import { createUniqueRowKey, uniqueRowsByKey } from '../model/unique-rows'
import type { ColumnConfig } from '../model/types'
import ConstructorTableEditingRow from './ConstructorTableEditingRow'
import ConstructorTableFormDialog from './ConstructorTableFormDialog'

function cellValue(fieldType: AdminPanelGroup['type'], field: unknown): string {
  if (fieldType === 'integer') {
    const numberValue = typeof field === 'number' ? field : Number(field)
    return Number.isFinite(numberValue) ? String(numberValue) : ''
  }
  if (fieldType === 'date') {
    if (field instanceof Date) return format(field, 'yyyy-MM-dd')
    return typeof field === 'string' ? field.slice(0, 10) : ''
  }
  if (fieldType === 'file') {
    if (field && typeof field === 'object' && 'name' in field) {
      const name = String((field as { name?: unknown }).name ?? '')
      return name.startsWith('blob:') ? '' : name
    }
    return typeof field === 'string' && !field.startsWith('blob:') ? field : ''
  }
  return field == null ? '' : String(field)
}

export interface ColumnFormData {
  titleEn: string
  titleRu: string
  inputType: AdminPanelGroup['type']
  dropdownOptions?: string[]
  directoryId?: string | null
}

export interface FileData {
  id: string
  name: string
  size: number
  type: string
  url?: string
  file?: File
}

export interface DataItem {
  key: string
  [key: string]: any
}

interface Props {
  initialColumns?: ColumnConfig[]
  initialRows?: any[]
  onCreate?: (column: ColumnConfig) => Promise<void>
  onDelete?: (columnKey: string) => void
  onEdit?: (column: ColumnConfig) => void
  onDataChange?: (data: DataItem[]) => void
  onSaveRow?: (row: AdminPanelRowRequest['data']) => Promise<void>
  onEditRow?: (rowKey: string, body: AdminPanelRowRequest['data']) => Promise<void>
  onDeleteRow?: (rowId: string) => Promise<void>
  permissions?: {
    columnCreate?: boolean
    columnUpdate?: boolean
    columnDelete?: boolean
    rowCreate?: boolean
    rowUpdate?: boolean
    rowDelete?: boolean
  }
  organizationId?: number | null
  directoryHref?: (directoryId: string) => string
  addRowButtonContainer?: HTMLElement | null
}

function columnOptionsKey(column: ColumnConfig): string {
  if (column.optionItems == null) return 'pending'
  return column.optionItems
    .map((item) => `${item.value}\u0000${item.label}\u0000${item.archived ? 1 : 0}`)
    .join('\u0001')
}

const ConstructorTable = (props: Props) => {
  const { 
    initialColumns, 
    initialRows, 
    onCreate, 
    onDelete, 
    onEdit, 
    onDataChange, 
    onSaveRow,
    onEditRow,
    onDeleteRow,
    permissions,
    organizationId = null,
    directoryHref,
    addRowButtonContainer = null,
  } = props
  const columnCreate = permissions?.columnCreate !== false
  const columnUpdate = permissions?.columnUpdate !== false
  const columnDelete = permissions?.columnDelete !== false
  const rowCreate = permissions?.rowCreate !== false
  const rowUpdate = permissions?.rowUpdate !== false
  const rowDelete = permissions?.rowDelete !== false
  const { t, i18n } = useTranslation()
  const currentLang = i18n.language === 'ru' ? 'ru' : 'en'


  const dateLocale = currentLang === 'ru' ? ru : enUS

  const [columns, setColumns] = useState<ColumnConfig[]>(initialColumns || [])
  const [rows, setRows] = useState<DataItem[]>([])
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editValues, setEditValues] = useState<Record<string, any>>({})
  const [editErrors, setEditErrors] = useState<Record<string, string>>({})
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  const [isColumnDialogOpen, setIsColumnDialogOpen] = useState(false)
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false)
  const [selectedColumn, setSelectedColumn] = useState<ColumnConfig | null>(null)
  const [isEditingColumn, setIsEditingColumn] = useState(false)

  if (isColumnDialogOpen && ((isEditingColumn && !columnUpdate) || (!isEditingColumn && !columnCreate))) {
    setIsColumnDialogOpen(false)
  }
  if (isDeleteAlertOpen && !columnDelete) setIsDeleteAlertOpen(false)
  if (editingKey && !rowUpdate) {
    setEditingKey(null)
    setEditValues({})
    setEditErrors({})
  }

  const getDefaultValueForColumn = useCallback((inputType: AdminPanelGroup['type']): any => {
    switch (inputType) {
      case 'integer':
        return 0
      case 'decimal':
        return ''
      case 'date':
      case 'file':
      case 'dropdown':
        return null
      default:
        return ''
    }
  }, [])

  useEffect(() => {
    if (!initialColumns) return

    const oldColumnsMap = new Map(columns.map(col => [col.key, col]))
    const newColumnsMap = new Map(initialColumns.map(col => [col.key, col]))

    const structureChanged =
      initialColumns.length !== columns.length ||
      initialColumns.some(col => !oldColumnsMap.has(col.key)) ||
      columns.some(col => !newColumnsMap.has(col.key))
    const optionsChanged = initialColumns.some((col) => {
      const previous = oldColumnsMap.get(col.key)
      return previous != null && columnOptionsKey(previous) !== columnOptionsKey(col)
    })

    if (!structureChanged && !optionsChanged) return

    setColumns(initialColumns)

    if (structureChanged && rows.length > 0) {
      const updatedData = rows.map(row => {
        const newRow = { ...row }

        initialColumns.forEach(newCol => {
          if (!oldColumnsMap.has(newCol.key)) {
            newRow[newCol.key] = getDefaultValueForColumn(newCol.inputType)
          }
        })

        Object.keys(newRow).forEach(key => {
          if (key !== 'key' && !newColumnsMap.has(key)) {
            delete newRow[key]
          }
        })

        return newRow
      })
      setRows(uniqueRowsByKey(updatedData))
    }
  }, [initialColumns, columns, rows, getDefaultValueForColumn])

  useEffect(() => {
    if (!initialRows) return

    setRows((prev) => {
      const incoming = uniqueRowsByKey(initialRows)
      const incomingKeys = new Set(incoming.map((row) => row.key))
      const localDrafts = prev.filter(
        (row) => Boolean(editingKey) && row.key === editingKey && !incomingKeys.has(row.key)
      )

      return uniqueRowsByKey([...incoming, ...localDrafts])
    })
  }, [initialRows, editingKey])

  useEffect(() => {
    if (onDataChange) {
      onDataChange(rows)
    }
  }, [rows, onDataChange])

  const formatDate = (date: Date | string | null) => {
    if (!date) return ''
    const dateObj = typeof date === 'string' ? new Date(date) : date
    return format(dateObj, DATE_VIEW_FORMAT, { locale: dateLocale })
  }

  const getTypeIcon = (type: AdminPanelGroup['type'], className = "h-4 w-4") => {
    switch (type) {
      case 'integer':
        return <Hash className={className} />
      case 'date':
        return <Calendar className={className} />
      case 'file':
        return <File className={className} />
      case 'dropdown':
        return <List className={className} />
      default:
        return <Type className={className} />
    }
  }

  const deleteRow = async(key: string) => {
    const targetId = rows.find((item) => item.key === key)?.key

    if (targetId) {
    await onDeleteRow?.(targetId).then(() => {
      if (editingKey === key) {
          cancelEdit()
        }
      })
    }
  }

  const deleteColumn = (columnKey: string) => {
    const updatedColumns = columns.filter((col) => col.key !== columnKey)
    setColumns(updatedColumns)

    const updatedData = rows.map(row => {
      const newRow = { ...row }
      delete newRow[columnKey]
      return newRow
    })
    setRows(uniqueRowsByKey(updatedData))
    onDelete?.(columnKey)
  }

  const openDeleteColumnAlert = (column: ColumnConfig) => {
    setSelectedColumn(column)
    setIsDeleteAlertOpen(true)
  }

  const confirmDeleteColumn = () => {
    if (selectedColumn) {
      deleteColumn(selectedColumn.key)
      setIsDeleteAlertOpen(false)
      setSelectedColumn(null)
    }
  }

  const openAddColumnDialog = () => {
    setIsEditingColumn(false)
    setSelectedColumn(null)
    setIsColumnDialogOpen(true)
  }

  const openEditColumnDialog = (column: ColumnConfig) => {
    setIsEditingColumn(true)
    setSelectedColumn(column)
    setIsColumnDialogOpen(true)
  }

  const validateEditValue = (column: ColumnConfig, value: any): string => {
    if (column.automaticId) return ''
    if (value == null || value === '') {
      // File and list/relation cells may be empty. Subsample and exclusion rules are enforced on save.
      if (column.inputType === 'file' || column.inputType === 'dropdown' || column.optionItems || column.relation) return ''
      return t('validation.required')
    }

    if (!column.relation && column.inputType === 'integer' && !isIntegerText(String(value))) {
      return t('validation.invalid-number')
    }
    if (column.inputType === 'decimal' && !isDecimalText(String(value))) {
      return t('validation.invalid-number')
    }
    return ''
  }

  const validateRow = () => {
    const newErrors: Record<string, string> = {}
    const rowKeys = Object.keys(editValues)
    rowKeys.forEach((columnKey) => {
      const column = columns.find(col => col.key === columnKey)
      if (column) {
        const error = validateEditValue(column, editValues[columnKey])
        if (error) {
          newErrors[columnKey] = error
        }
      }
    })
    return newErrors
  }

  const handleColumnSubmit = async (formData: ColumnFormData) => {
    if (isEditingColumn && selectedColumn) {
      const updatedColumn: ColumnConfig = {
        ...selectedColumn,
        title: {
          en: formData.titleEn,
          ru: formData.titleRu,
        },
        inputType: formData.inputType,
        dropdownOptions: formData.dropdownOptions,
        directoryId: formData.directoryId,
      }

      const updatedColumns = columns.map(col =>
        col.key === selectedColumn.key ? updatedColumn : col
      )
      setColumns(updatedColumns)

      try {
        await onEdit?.(updatedColumn)
      } catch {
        setColumns(columns)
        setRows(rows)
        throw new Error('column-save-failed')
      }
    } else {
      const newColumn: ColumnConfig = {
        key: Date.now().toString(),
        title: {
          en: formData.titleEn,
          ru: formData.titleRu,
        },
        inputType: formData.inputType,
        width: 150,
        dropdownOptions: formData.dropdownOptions,
        directoryId: formData.directoryId,
      }

      const updatedColumns = [...columns, newColumn]
      setColumns(updatedColumns)

      if (rows.length > 0) {
        const updatedData = rows.map(row => ({
          ...row,
          [newColumn.key]: getDefaultValueForColumn(newColumn.inputType)
        }))
        setRows(uniqueRowsByKey(updatedData))
      }

      try {
        await onCreate?.(newColumn)
      } catch {
        setColumns(columns)
        setRows(rows)
        throw new Error('column-save-failed')
      }
    }
  }

  const cancelEdit = () => {
    const newErrors = validateRow()
    const hasErrors = Object.keys(newErrors).length > 0
    if (hasErrors) {
      setRows(rows.slice(0, -1))
    }
    setEditingKey(null)
    setEditValues({})
    setEditErrors({})
  }

  const startEdit = (record: DataItem) => {
    const values: Record<string, any> = {}
    columns.forEach((col) => {
      const value = record[col.key]
      if (col.inputType === 'file' && value) {
        values[col.key] = { ...value }
      } else {
        values[col.key] = value !== undefined && value !== null ? value : ''
      }
    })
    setEditValues(values)
    setEditErrors({})
    setEditingKey(record.key)
  }

  const saveEdit = async () => {
    const newErrors = validateRow()
    let hasErrors = false
    if (Object.keys(newErrors).length > 0) {
      hasErrors = true
    }

    if (hasErrors) {
      setEditErrors(newErrors)
      return
    }

    try {
      const fieldsKeys = columns.map((column) => column.key)
      const body: AdminPanelRowRequest['data'] = {
      }

      for (const key of fieldsKeys) {
        const field = editValues[key]
        const targetColumn = columns.find(val => val.key === key)
        if (!targetColumn || targetColumn.automaticId) continue
        const fieldType = targetColumn.inputType || 'string'
        const label = targetColumn.title.en || targetColumn.title.ru || key
        body[label] = {
          type: fieldType === 'dropdown' ? 'string' : fieldType,
          value: cellValue(fieldType, field),
        }
      }
      const targetRowKey = initialRows?.find((item) => item.key === editingKey)?.key
      if(targetRowKey) {
       await onEditRow?.(targetRowKey, body)
      }else{
        await onSaveRow?.(body)
      }

      setEditingKey(null)
      setEditValues({})
      setEditErrors({})
    } catch (error) {
      errorsHandler(error, t)
    }
  }

  const updateEditValue = (columnKey: string, value: any) => {
    setEditValues((prev) => ({ ...prev, [columnKey]: value }))
    if (editErrors[columnKey]) {
      setEditErrors((prev) => ({ ...prev, [columnKey]: '' }))
    }
  }

  const handleFileUpload = (columnKey: string, file: File) => {
    const fileData: FileData = {
      id: Date.now().toString(),
      name: file.name,
      size: file.size,
      type: file.type,
      file: file,
      url: URL.createObjectURL(file)
    }
    updateEditValue(columnKey, fileData)
  }

  const removeFile = (columnKey: string) => {
    updateEditValue(columnKey, null)
  }

  const addRow = () => {
    if (editingKey) return

    const newKey = createUniqueRowKey(rows)
    const newRow: DataItem = { key: newKey }

    columns.forEach((col) => {
      newRow[col.key] = getDefaultValueForColumn(col.inputType)
    })

    setRows((prev) => {
      if (prev.some((row) => row.key === newKey)) {
        return prev
      }
      return uniqueRowsByKey([...prev, newRow])
    })
    startEdit(newRow)
  }

  const renderEditCell = (column: ColumnConfig, record: DataItem) => {
    const value = editValues[column.key] !== undefined
      ? editValues[column.key]
      : record[column.key]
    const error = editErrors[column.key]

    if (column.automaticId) {
      const assigned = value != null && value !== '' && value !== 0 ? String(value) : ''
      return (
        <span className="text-xs text-muted-foreground">
          {assigned || t('db-constructor.automatic-id')}
        </span>
      )
    }

    switch (column.relation ? 'string' : column.inputType) {
      case 'integer':
      case 'decimal':
        return (
          <div className="space-y-1 min-w-[150px]">
            <Input
              type="number"
              value={value || ''}
              onChange={(e) => updateEditValue(column.key, e.target.value)}
              placeholder={t('fields.enter-number')}
              className={cn("h-8", error && "border-destructive")}
            />
            {error && (
              <p className="text-xs text-destructive flex items-center gap-1">
                <AlertCircle className="h-3 w-3" />
                {error}
              </p>
            )}
          </div>
        )
      case 'date':
        return (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "h-8 w-full justify-start text-left font-normal",
                  error && "border-destructive"
                )}
              >
                {value ? formatDate(value) : <span>{t('fields.select-date')}</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <DatePicker
                value={value ? new Date(value) : undefined}
                onChange={(date) => updateEditValue(column.key, date)}
              />
            </PopoverContent>
          </Popover>
        )
      case 'file':
        return (
          <div className="flex flex-col gap-2 min-w-[150px]">
            {value ? (
              <div className="h-8 flex items-center justify-between gap-2 p-2 border border-border rounded-md">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="text-sm truncate">{value.name}</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeFile(column.key)}
                  className="h-6 w-6 flex-shrink-0"
                >
                  <XIcon className="h-3 w-3" />
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 min-w-[150px]">
                <input
                  type="file"
                  ref={(el) => {
                    if (el) fileInputRefs.current[column.key] = el
                  }}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) {
                      handleFileUpload(column.key, file)
                    }
                  }}
                  className="hidden"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRefs.current[column.key]?.click()}
                  className="h-8"
                >
                  <Upload className="h-3 w-3 mr-1" />
                  {t('buttons.upload-file')}
                </Button>
              </div>
            )}
          </div>
        )
      case 'dropdown': {
        const options = column.optionItems ?? (column.directoryId ? [] : (column.dropdownOptions || []).map((option) => ({
          label: option,
          value: option,
          archived: false,
        })))
        if (column.directoryId && column.optionItems == null) {
          return <p className="text-xs text-muted-foreground">{t('fields.select-option')}</p>
        }
        if (column.directoryId && options.length === 0) {
          return <p className="text-xs text-muted-foreground">{t('db-constructor.no-directory-access')}</p>
        }
        return (
          <div className="space-y-1 min-w-[150px]">
            <Select
              value={value || ''}
              onValueChange={(next: string) => updateEditValue(column.key, next)}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('fields.select-option')} />
              </SelectTrigger>
              <SelectContent>
                {options.filter((option) => !option.archived || option.value === value).map((option) => (
                  <SelectItem key={option.value} value={option.value} disabled={option.archived && option.value !== value}>
                    {option.label}{option.archived ? ` (${t('db-constructor.archived')})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {error && (
              <p className="text-xs text-destructive flex items-center gap-1">
                <AlertCircle className="h-3 w-3" />
                {error}
              </p>
            )}
          </div>
        )
      }
      default:
        if (column.relation || column.optionItems) {
          if (column.optionItems == null) {
            return <p className="text-xs text-muted-foreground">{t('db-constructor.loading-records')}</p>
          }
          const sourceRaw = column.relationMatchSourceKey
            ? (editValues[column.relationMatchSourceKey] ?? record[column.relationMatchSourceKey] ?? '')
            : ''
          const sourceValue = String(sourceRaw ?? '')
          const matchKeys = column.relationMatchTargetKeys?.length
            ? column.relationMatchTargetKeys
            : column.relationMatchTargetKey ? [column.relationMatchTargetKey] : []
          const relatedOptions = column.optionItems.filter((option) => {
            if (matchKeys.length === 0 || !sourceValue) return true
            return matchKeys.some((key) => option.fieldValues?.[key] === sourceValue) || option.value === value
          }).filter((option) => !option.archived || option.value === value)
          const noRelatedRecords = relatedOptions.length === 0
          const selectDisabled = noRelatedRecords && !value
          const recordSelect = (
            <Select
              value={value || ''}
              onValueChange={(next: string) => updateEditValue(column.key, next)}
              disabled={selectDisabled}
            >
              <SelectTrigger className={cn(selectDisabled && 'pointer-events-none')}>
                <SelectValue placeholder={t('db-constructor.choose-record')} />
              </SelectTrigger>
              <SelectContent>
                {relatedOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}{option.archived ? ` (${t('db-constructor.archived')})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )
          return (
            <div className="space-y-1 min-w-[180px]">
              {noRelatedRecords ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      className={cn('block w-full', selectDisabled && 'cursor-not-allowed')}
                      tabIndex={selectDisabled ? 0 : undefined}
                    >
                      {recordSelect}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs">
                    {t('db-constructor.no-related-records')}
                  </TooltipContent>
                </Tooltip>
              ) : recordSelect}
              {error && (
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" />
                  {error}
                </p>
              )}
            </div>
          )
        }
        return (
          <div className="space-y-1 min-w-[150px]">
            <Input
              value={value || ''}
              onChange={(e) => updateEditValue(column.key, e.target.value)}
              className={cn("h-8", error && "border-destructive")}
              placeholder={t('fields.enter-text')}
            />
            {error && (
              <p className="text-xs text-destructive flex items-center gap-1">
                <AlertCircle className="h-3 w-3" />
                {error}
              </p>
            )}
          </div>
        )
    }
  }

  const renderViewCell = (column: ColumnConfig, record: DataItem) => {
    const value = record[column.key]

    if (!value && value !== 0) {
      return <span className="text-muted-foreground/50">—</span>
    }

    switch (column.relation ? 'string' : column.inputType) {
      case 'date':
        return <span className="text-sm truncate min-w-[150px]">{formatDate(value)}</span>
      case 'integer':
      case 'decimal':
        return <span className="text-sm truncate min-w-[150px]">{value}</span>
      case 'dropdown': {
        const option = column.optionItems?.find((item) => item.value === String(value))
        const label = option?.label ?? (column.dropdownOptions?.includes(String(value)) ? String(value) : String(value))
        return <span className="text-sm truncate min-w-[150px]">
          {label}{option?.archived ? ` (${t('db-constructor.archived')})` : ''}
        </span>
      }
      case 'file':
        return (
          <div className="flex items-center gap-2 min-w-[150px]">
            {value.url ? (
              <a
                href={value.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-primary hover:underline truncate min-w-[150px]"
                onClick={(e) => e.stopPropagation()}
                title={value.name}
              >
                {formatFileName(value.name)}
              </a>
            ) : (
              <span className="text-sm truncate min-w-[150px]" title={value.name}>
                {formatFileName(value.name)}
              </span>
            )}
          </div>
        )
      default: {
        const option = column.optionItems?.find((item) => item.value === String(value))
        return (
          <div className="whitespace-pre-wrap break-words min-w-[150px]">
            {option?.label ?? value}{option?.archived ? ` (${t('db-constructor.archived')})` : ''}
          </div>
        )
      }
    }
  }

  const isEditing = (key: string) => editingKey === key
  const addRowDisabled = !rowCreate || columns.length === 0 || !!editingKey
  const addRowButton = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={addRow}
      disabled={addRowDisabled}
      title={rowCreate ? undefined : t('admin-page.no-records-create')}
    >
      <Plus className="h-3 w-3" />
      {t('buttons.add-row')}
    </Button>
  )

  return (
    <div className="w-full min-w-0">
      {addRowButtonContainer ? createPortal(addRowButton, addRowButtonContainer) : null}
      <div className="rounded-md border border-border/50 overflow-x-auto">
        <Table className="w-max min-w-full">
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              {columns.map((column) => (
                <TableHead
                  key={column.key}
                  style={{ minWidth: column.width || 150 }}
                  className="h-10 whitespace-nowrap"
                >
                  <div className="flex w-max items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="whitespace-nowrap font-medium text-sm">
                        {column.title[currentLang]}
                      </span>
                      {column.inputType === 'dropdown' && column.directoryId && directoryHref && (
                        <Link
                          to={directoryHref(column.directoryId)}
                          className="text-muted-foreground hover:text-foreground"
                          title={t('db-constructor.open-directory')}
                          aria-label={t('db-constructor.open-directory')}
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                        </Link>
                      )}
                      <div className="flex items-center text-muted-foreground/60 ml-1">
                        {getTypeIcon(column.inputType, "h-3 w-3")}
                      </div>
                    </div>
                    <DropdownMenu>
                      {(columnUpdate || columnDelete) && (
                      <>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                        >
                          <MoreHorizontal className="h-3 w-3" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {columnUpdate && (
                        <DropdownMenuItem className="" onClick={() => openEditColumnDialog(column)}>
                          <Edit className="h-3 w-3 mr-2" />
                          {t('buttons.edit')}
                        </DropdownMenuItem>
                        )}
                        {columnDelete && (
                        <DropdownMenuItem
                          onClick={() => openDeleteColumnAlert(column)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2 className="h-3 w-3 mr-2" />
                          {t('buttons.delete')}
                        </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                      </>
                      )}
                    </DropdownMenu>
                  </div>
                </TableHead>
              ))}
              <TableHead className="w-[100px] text-center">
                {columnCreate ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={openAddColumnDialog}
                  className="h-8"
                >
                  <Plus className="h-3 w-3 mr-1" />
                  {t('buttons.add-column')}
                </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">{t('admin-page.no-schema-create')}</span>
                )}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length + 1}
                  className="h-32 text-center text-muted-foreground"
                >
                  <div className="flex flex-col items-center gap-2">
                    <FileSpreadsheet className="h-8 w-8 opacity-50" />
                    <span>{t('errors.no-data')}</span>
                    <Button variant="outline" size="sm" onClick={addRow} disabled={!rowCreate || columns.length === 0 || !!editingKey} title={rowCreate ? undefined : t('admin-page.no-records-create')}>
                      <Plus className="h-3 w-3 mr-1" />
                      {t('buttons.add-row')}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((record) => {
                const editing = isEditing(record.key)
                return (
                  <ConstructorTableEditingRow
                    key={record.key}
                    editing={editing}
                    record={record}
                    columns={columns}
                    saveEdit={saveEdit}
                    cancelEdit={cancelEdit}
                    startEdit={startEdit}
                    deleteRow={deleteRow}
                    renderEditCell={renderEditCell}
                    renderViewCell={renderViewCell}
                    disabled={!!editingKey}
                    canUpdate={rowUpdate}
                    canDelete={rowDelete}
                  />
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {rows.length > 0 && (
        <div className="mt-4">
          <Button
            variant="outline"
            onClick={addRow}
            disabled={!rowCreate || !!editingKey}
            title={rowCreate ? undefined : t('admin-page.no-records-create')}
            className="w-full border-dashed"
          >
            <Plus className="h-4 w-4 mr-2" />
            {t('buttons.add-row')}
          </Button>
        </div>
      )}

      <ConstructorTableFormDialog
        open={isColumnDialogOpen}
        onOpenChange={setIsColumnDialogOpen}
        onSubmit={handleColumnSubmit}
        initialData={selectedColumn}
        isEditing={isEditingColumn}
        organizationId={organizationId}
      />

      <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('admin-page.delete-group-title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('admin-page.delete-group-warning')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('buttons.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteColumn} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {t('buttons.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default ConstructorTable
