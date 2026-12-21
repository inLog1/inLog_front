import type { ReportPathSegment } from './report-path-views'

type Path = { id: string; segments: ReportPathSegment[]; count?: number }

/** Show only choices compatible with the already selected prefix. */
export default function ReportPathSwitcher({ paths, selected, onSelect }: { paths: Path[]; selected: string; onSelect: (id: string) => void }) {
  if (paths.length < 2) return null
  const active = paths.find(path => path.id === selected) ?? paths[0]
  return <div className="space-y-2 rounded-lg border bg-muted/20 p-2" role="group" aria-label="Путь отчёта">
    {active.segments.map((segment, index) => {
      const candidates = paths.filter(path => path.segments[index]?.nodeId === segment.nodeId && active.segments.slice(0, index).every((part, i) => path.segments[i]?.id === part.id))
      const unique = candidates.filter((path, i) => candidates.findIndex(item => item.segments[index].id === path.segments[index].id) === i)
      if (unique.length < 2) return null
      return <div key={segment.nodeId} className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-muted-foreground">{segment.nodeName}:</span>
        {unique.map(path => {
          const choice = path.segments[index]
          const leafCount = path.segments.length === index + 1 && candidates.filter(item => item.segments[index].id === choice.id).length === 1 ? path.count : null
          return <button key={choice.id} type="button" aria-pressed={segment.id === choice.id} onClick={() => onSelect(path.id)} className={`rounded-md px-3 py-1.5 text-sm transition-colors ${segment.id === choice.id ? 'bg-background font-semibold text-foreground shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'}`}>
            {choice.name}{leafCount != null && <span className="ml-1 text-xs text-muted-foreground">{leafCount}</span>}
          </button>
        })}
      </div>
    })}
  </div>
}

