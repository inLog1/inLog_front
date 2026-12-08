import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { personnelError, useImportOrgStructureMutation, type OrgImportResult } from '../../../../entities/personnel'
import { Button } from '../../../../shared/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'

function message(t: (key: string, options?: Record<string, unknown>) => string, code: string, row?: number, detail?: string) {
  const values = { row: row ?? '', detail: detail ?? '' }
  return t(`orgStructure.importErrors.${code}`, {
    ...values,
    defaultValue: t(`orgStructure.errors.${code}`, { ...values, defaultValue: t('orgStructure.errors.generic') }),
  })
}

export function OrgStructureImport({
  organizationId,
  onClose,
}: {
  organizationId: number
  onClose: () => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [text, setText] = useState('')
  const [result, setResult] = useState<OrgImportResult | null>(null)
  const [error, setError] = useState('')
  const [run, state] = useImportOrgStructureMutation()

  const choose = async (file: File | undefined) => {
    setResult(null)
    setError('')
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      setFileName('')
      setText('')
      setError(message(t, 'file_size'))
      return
    }
    setFileName(file.name)
    setText(await file.text())
  }

  const submit = async (commit: boolean) => {
    if (state.isLoading || !fileName || !text) return
    setError('')
    try {
      const response = await run({ organizationId, fileName, text, commit }).unwrap()
      setResult(response)
      if (commit && response.committed) {
        toast.success(t('orgStructure.saved'))
        onClose()
      }
    } catch (caught) {
      const parsed = personnelError(caught)
      setError(message(t, parsed.code))
    }
  }

  const sample = () => {
    const csv = '\uFEFFИдентификатор;Название;Родитель;Код;Вид\r\norg;Организация;;ORG;Лаборатория\r\nunit;Подразделение;org;DEP;Отдел\r\n'
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'primer-orgstruktury.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const ready = Boolean(result && result.errors.length === 0 && result.rows.length > 0 && !result.committed)

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{t('orgStructure.import-title')}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t('orgStructure.import-lead')}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => input.current?.click()}>{t('orgStructure.import-file')}</Button>
            <Button type="button" variant="ghost" onClick={sample}>{t('orgStructure.import-sample')}</Button>
            <input
              ref={input}
              className="sr-only"
              type="file"
              accept=".csv,.json,text/csv,application/json"
              aria-label={t('orgStructure.import-file')}
              onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = '' }}
            />
          </div>
          {fileName ? <p className="text-sm">{fileName}</p> : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {result && result.errors.length > 0 ? (
            <ul className="space-y-1 text-sm text-destructive">
              {result.errors.slice(0, 12).map((item, index) => (
                <li key={`${item.code}-${item.row ?? 0}-${index}`}>{message(t, item.code, item.row, item.detail)}</li>
              ))}
              {result.errors.length > 12 ? <li>{t('orgStructure.import-more', { count: result.errors.length - 12 })}</li> : null}
            </ul>
          ) : null}
          {result && result.errors.length === 0 ? (
            <div className="space-y-1">
              <p className="text-sm font-medium">{t('orgStructure.import-preview')}</p>
              <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
                {result.rows.map((row) => (
                  <li key={`${row.depth}-${row.name}-${row.parentName ?? ''}`} style={{ paddingLeft: row.depth * 16 }}>
                    {row.name}
                    {row.kindLabel ? ` · ${row.kindLabel}` : ''}
                    {row.parentName ? ` · ${row.parentName}` : ` · ${t('orgStructure.import-root')}`}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t('orgStructure.cancel')}</Button>
            <Button type="button" variant="outline" disabled={!text || state.isLoading} onClick={() => void submit(false)}>{t('orgStructure.import-check')}</Button>
            <Button type="button" disabled={!ready || state.isLoading} onClick={() => void submit(true)}>{t('orgStructure.import-commit')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
