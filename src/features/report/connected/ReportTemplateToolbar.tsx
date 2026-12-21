import { BookMarked, BookmarkPlus, MoreHorizontal, Pencil, Play, Save, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../shared/ui/dropdown-menu'
import { Input } from '../../../shared/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../shared/ui/tooltip'

export type ReportTemplateChoice = { id: string; title: string }

type Props = {
  items: ReportTemplateChoice[]
  choice: string
  onChoice: (id: string) => void
  canGenerate: boolean
  canSave: boolean
  busy: boolean
  onApply: () => void
  onCreate: (title: string) => Promise<string | null>
  onRename: (title: string) => Promise<string | null>
  onUpdate: () => Promise<string | null>
  onDelete: () => Promise<string | null>
}

function NameDialog({
  open,
  title,
  description,
  initial,
  submitLabel,
  busy,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  title: string
  description: string
  initial: string
  submitLabel: string
  busy: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (title: string) => Promise<string | null>
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial)
  const [error, setError] = useState('')
  const nameId = useId()
  const errorId = useId()
  return <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (next) { setName(initial); setError('') } }}>
    <DialogContent className="sm:max-w-md">
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault()
        void onSubmit(name).then((message) => {
          if (message) setError(message)
          else onOpenChange(false)
        })
      }}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label htmlFor={nameId} className="text-sm font-medium">{t('report-templates.name')}</label>
          <Input id={nameId} value={name} autoFocus onChange={(event) => { setName(event.target.value); setError('') }} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} />
          {error ? <p id={errorId} role="alert" className="text-sm text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('report-templates.cancel')}</Button>
          <Button type="submit" disabled={busy || !name.trim()}>{submitLabel}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

export default function ReportTemplateToolbar({ items, choice, onChoice, canGenerate, canSave, busy, onApply, onCreate, onRename, onUpdate, onDelete }: Props) {
  const { t } = useTranslation()
  const [createOpen, setCreateOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [actionError, setActionError] = useState('')
  const selected = items.find((item) => item.id === choice)
  return <>
    <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border/60 pb-3" role="group" aria-label={t('report-templates.group')}>
      <Select value={choice} onValueChange={onChoice} disabled={items.length === 0 || busy}>
        <SelectTrigger aria-label={t('report-templates.choose')} className="h-8 min-w-0 basis-52 flex-1 gap-2 sm:max-w-80">
          <BookMarked className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-left"><SelectValue placeholder={items.length ? t('report-templates.placeholder') : t('report-templates.empty')} /></span>
        </SelectTrigger>
        <SelectContent>{items.map((item) => <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>)}</SelectContent>
      </Select>
      <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5" disabled={!choice || !canGenerate || busy} onClick={onApply}>
        <Play className="h-3.5 w-3.5" aria-hidden />{t('report-templates.build')}
      </Button>
      {canGenerate ? <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex" tabIndex={canSave ? undefined : 0}>
            <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5" disabled={!canSave || busy} onClick={() => setCreateOpen(true)}>
              <BookmarkPlus className="h-4 w-4" aria-hidden />{t('report-templates.save-as')}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{canSave ? t('report-templates.save-as-hint') : t('report-templates.save-disabled')}</TooltipContent>
      </Tooltip> : null}
      {selected && canGenerate ? <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5" disabled={!canSave || busy} onClick={() => { setActionError(''); void onUpdate().then((message) => setActionError(message ?? '')) }}>
        <Save className="h-3.5 w-3.5" aria-hidden />{t('report-templates.save-changes')}
      </Button> : null}
      {selected ? <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={t('report-templates.actions')}><MoreHorizontal className="h-4 w-4" aria-hidden /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canGenerate ? <DropdownMenuItem disabled={!canSave || busy} onSelect={() => setRenameOpen(true)}><Pencil className="mr-2 h-4 w-4" aria-hidden />{t('report-templates.edit')}</DropdownMenuItem> : null}
          <DropdownMenuItem className="text-destructive focus:text-destructive" disabled={busy} onSelect={() => setDeleteOpen(true)}><Trash2 className="mr-2 h-4 w-4" aria-hidden />{t('report-templates.delete')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu> : null}
    </div>
    {actionError ? <p role="alert" className="text-sm text-destructive">{actionError}</p> : null}
    <NameDialog open={createOpen} title={t('report-templates.save-as')} description={t('report-templates.save-description')} initial="" submitLabel={t('report-templates.save')} busy={busy} onOpenChange={setCreateOpen} onSubmit={onCreate} />
    <NameDialog open={renameOpen} title={t('report-templates.edit')} description={t('report-templates.edit-description')} initial={selected?.title ?? ''} submitLabel={t('report-templates.save-changes')} busy={busy} onOpenChange={setRenameOpen} onSubmit={onRename} />
    <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('report-templates.delete')}</DialogTitle>
          <DialogDescription>{t('report-templates.delete-description', { title: selected?.title ?? '' })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)}>{t('report-templates.cancel')}</Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => { void onDelete().then((message) => { setActionError(message ?? ''); if (!message) setDeleteOpen(false) }) }}>{t('report-templates.delete')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}
