import { useTranslation } from 'react-i18next'
import type { SampleEvent } from '../../../../entities/sample'
import { formatSampleEventWhen } from '../model/display'

export function SampleHistory({
  events,
  loading,
  failed,
  compact = false,
  draft = false,
}: {
  events: readonly SampleEvent[]
  loading: boolean
  failed: boolean
  compact?: boolean
  draft?: boolean
}) {
  const { t, i18n } = useTranslation()
  const ordered = [...events].reverse()
  return (
    <section aria-labelledby="sample-history-title">
      <div className={compact ? 'border-b border-border px-3 py-2' : 'border-b border-border px-4 py-4 md:px-6'}>
        <h2 id="sample-history-title" className="text-base font-semibold text-foreground">{draft ? 'История изменений' : t('samples.history.title')}</h2>
      </div>
      <div className={compact ? 'max-h-64 overflow-y-auto px-3 py-3 text-xs text-foreground' : 'px-4 py-4 text-sm text-foreground md:px-6'}>
        {failed ? <p className="text-destructive" role="alert">{t('samples.history.error')}</p> : null}
        {loading ? <p className="text-muted-foreground" role="status">{t('samples.history.loading')}</p> : null}
        {!failed && !loading && ordered.length === 0 ? <p className="text-muted-foreground">{draft ? 'Изменения появятся при заполнении формы.' : t('samples.history.empty')}</p> : null}
        {!failed && !loading && ordered.length > 0 ? (
          <ol className={(compact ? 'space-y-3' : 'space-y-4') + ' border-l border-border pl-4'}>
            {ordered.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="relative space-y-1">
                <span className="absolute -left-[1.3125rem] top-1.5 size-2.5 rounded-full border-2 border-card bg-primary" aria-hidden />
                <p className="break-words font-medium">{entry.text}</p>
                <p className="text-muted-foreground">
                  {!draft && <>{entry.actor?.trim() || t('samples.history.unknown-author')}{' · '}</>}
                  {formatSampleEventWhen(entry.at, i18n.language)}
                </p>
              </li>
            ))}
          </ol>
        ) : null}
      </div>
    </section>
  )
}
