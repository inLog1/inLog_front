import { stageDecisions, type LabDecision, type LabSettings } from '../../../../entities/request/model/lab-request'

export function LabStageDecisions({ settings, index, onChange }: { settings: LabSettings; index: number; onChange: (settings: LabSettings) => void }) {
  if (index === settings.stages.length - 1) return null
  const enabled = stageDecisions(settings, index)
  const labels: [Exclude<LabDecision, 'resubmit'>, string][] = [['withdraw', 'Инициатор: отозвать заявку'], ['reject', 'Лаборатория: отклонить'], ['rework', 'Лаборатория: вернуть на доработку']]
  return <fieldset className="space-y-2 border-t border-border pt-3"><legend className="text-xs font-medium text-muted-foreground">Дополнительные действия на этом этапе</legend><div className="grid gap-2 sm:grid-cols-2">{labels.map(([action, label]) => <label key={action} className="flex items-center gap-2 text-xs"><input type="checkbox" aria-label={`${label} на этапе ${settings.stages[index].label}`} checked={enabled.includes(action)} onChange={event => onChange({ ...settings, stages: settings.stages.map((stage, position) => position === index ? { ...stage, decisions: event.target.checked ? [...enabled, action] : enabled.filter(item => item !== action) } : stage) })} />{label}</label>)}</div><p className="text-xs text-muted-foreground">Причина обязательна. После доработки инициатор направляет заявку повторно на этап «{settings.stages[1]?.label}». Отзыв и отклонение завершают маршрут.</p></fieldset>
}
