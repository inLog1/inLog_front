import { useState } from 'react'
import { labDecisionNames, labStageLabel, type LabDecision, type LabRequest, type LabSettings, type LabWorkspace } from '../../../../entities/request/model/lab-request'
import { Button } from '../../../../shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'

export function LabRequestActions({ request, config, data, writable, dirty, saving, error, onAdvance, onDecision }: {
  request?: LabRequest; config: LabSettings; data: LabWorkspace; writable: boolean; dirty: boolean; saving: boolean; error: string
  onAdvance: () => void; onDecision: (decision: LabDecision, reason: string) => Promise<boolean>
}) {
  const [decision, setDecision] = useState<LabDecision | null>(null)
  const [reason, setReason] = useState('')
  const stageIndex = request ? config.stages.findIndex(step => step.id === request.stageId) : 0
  const actions = request && data.requests.find(row => row.id === request.id)?.revision === request.revision ? data.actions?.[request.id] ?? [] : []
  return <section className="rounded-xl border border-border bg-card p-4"><h2 className="mb-3 font-semibold">Этапы заявки</h2><ol className="space-y-2 text-sm">{config.stages.map((step, index) => <li key={step.id} className={index === stageIndex ? 'font-semibold text-primary' : 'text-muted-foreground'}>{index + 1}. {step.label}</li>)}</ol>
    {request && stageIndex < 0 && <p className="mt-3 rounded-md bg-muted p-2 text-sm font-medium">{labStageLabel(request)}</p>}
    {request?.decisionReason && <div className="mt-3 rounded-md border border-border bg-muted/30 p-3"><p className="text-xs font-medium text-muted-foreground">Причина</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{request.decisionReason}</p></div>}
    {writable && request?.stageId !== 'rework' && <Button className="mt-4 w-full whitespace-normal" disabled={saving} onClick={onAdvance}>{config.stages[stageIndex]?.action || 'Продолжить'}</Button>}
    {!!actions.length && <div className="mt-3 space-y-2 border-t border-border pt-3">{dirty && <p className="text-xs text-muted-foreground">Сначала сохраните изменения заявки, затем выполните действие.</p>}{actions.map(action => <Button key={action} className="w-full whitespace-normal" variant={action === 'resubmit' ? 'default' : 'outline'} disabled={saving || dirty} onClick={() => { setReason(''); setDecision(action) }}>{labDecisionNames[action]}</Button>)}</div>}
    <Dialog open={!!decision} onOpenChange={open => { if (!open && !saving) setDecision(null) }}><DialogContent><DialogHeader><DialogTitle>{decision ? labDecisionNames[decision] : 'Действие с заявкой'}</DialogTitle><DialogDescription>{decision === 'resubmit' ? `Заявка вернётся на этап «${config.stages[1]?.label}». Объекты и программа испытаний сохранятся.` : decision === 'rework' ? 'Инициатор сможет исправить заявку и направить её повторно. Назначения испытаний и пробы сохранятся.' : 'Действие завершит маршрут этой заявки. Сохранённые объекты, пробы и программа испытаний останутся доступны для просмотра.'}</DialogDescription></DialogHeader>
      {decision !== 'resubmit' && <label className="space-y-2 text-sm">Причина *<textarea className="min-h-28 w-full rounded-md border border-input bg-background p-2 text-sm" aria-label="Причина перехода заявки" maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}<footer className="flex justify-end gap-2"><Button variant="ghost" disabled={saving} onClick={() => setDecision(null)}>Назад</Button><Button disabled={saving || !decision || decision !== 'resubmit' && !reason.trim()} onClick={async () => { if (decision && await onDecision(decision, reason)) setDecision(null) }}>{saving ? 'Сохранение…' : 'Подтвердить действие'}</Button></footer>
    </DialogContent></Dialog>
  </section>
}
