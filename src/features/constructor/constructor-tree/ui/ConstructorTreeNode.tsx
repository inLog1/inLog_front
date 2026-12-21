import { Box, ChevronDown, ChevronRight, FileText, FolderTree, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { AdminPanelNode } from '../../../../entities/admin/model/types'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '../../../../shared/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../../shared/ui/tooltip'
import { splitHighlight } from '../model/tree-search'
import CrossLinkGuides from '../../../../shared/ui/tree-links/CrossLinkGuides'
import type { CrossLinkSegment } from '../../../../shared/ui/tree-links/tree-cross-links'

interface Props {
    item: {
        isFolder: () => boolean
        isExpanded: () => boolean
        isSelected: () => boolean
        expand: () => void
        collapse: () => void
        getItemMeta: () => { level: number }
        getProps: () => Record<string, unknown>
    }
    node: AdminPanelNode
    nodes: AdminPanelNode[]
    crossLinks: CrossLinkSegment[]
    activeNodeId: number | null
    onActiveNodeChange: (id: number | null) => void
    /** When set, sibling rails follow only these nodes. Search hides the rest. */
    visibleNodeIds?: readonly number[]
    query: string
    onPath: boolean
    onToggle?: (item: Props['item']) => void
    onEdit?: () => void
    onDelete?: () => void
    onCreate?: () => void
}

function MatchText({ text, query }: { text: string; query: string }) {
    const parts = splitHighlight(text, query)
    return (
        <>
            {parts.map((part, index) => part.match
                ? <mark key={index} className="rounded-sm bg-amber-200/90 px-0.5 text-inherit dark:bg-amber-400/40">{part.text}</mark>
                : <span key={index}>{part.text}</span>)}
        </>
    )
}

function Truncated({ text, query, className }: { text: string; query: string; className?: string }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span className={cn('whitespace-nowrap', className)}>
                    <MatchText text={text} query={query} />
                </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-sm break-words">{text}</TooltipContent>
        </Tooltip>
    )
}

const GUIDE_STEP = 24
const GUIDE_OFFSET = 22

function guideLeft(index: number) {
    return index * GUIDE_STEP + GUIDE_OFFSET
}

function sameParent(left: number | null | undefined, right: number | null | undefined) {
    return (left ?? null) === (right ?? null)
}

/** True when no later sibling in render order is shown. */
function siblingIsLast(node: AdminPanelNode, nodes: readonly AdminPanelNode[], visible: ReadonlySet<number> | null): boolean {
    let lastId = node.id
    let found = false
    for (const item of nodes) {
        if (visible && !visible.has(item.id)) continue
        if (!sameParent(item.parent, node.parent)) continue
        lastId = item.id
        found = true
    }
    return !found || lastId === node.id
}

/**
 * flags[depth] is whether the ancestor at that depth is the last shown sibling.
 * A rail continues only while a later sibling still needs it.
 */
function lastSiblingFlags(node: AdminPanelNode, nodes: readonly AdminPanelNode[], level: number, visible: ReadonlySet<number> | null): boolean[] {
    const byId = new Map(nodes.map((item) => [item.id, item]))
    const flags: boolean[] = []
    let current: AdminPanelNode | undefined = node
    for (let depth = level; depth >= 0 && current; depth -= 1) {
        flags[depth] = siblingIsLast(current, nodes, visible)
        const parentId: number | undefined = current.parent
        current = parentId ? byId.get(parentId) : undefined
    }
    return flags
}

function TreeGuides({ level, railFlags }: { level: number; railFlags: boolean[] }) {
    if (level <= 0) return null
    const continuing: number[] = []
    for (let index = 0; index < level; index += 1) {
        if (railFlags[index + 1] === false) continuing.push(index)
    }
    const stopAtElbow = railFlags[level] !== false
    return (
        <span className="pointer-events-none absolute inset-0 z-0" aria-hidden>
            {continuing.map((index) => (
                <span
                    key={index}
                    className="absolute -bottom-px top-0 w-px bg-border/80"
                    style={{ left: guideLeft(index) }}
                />
            ))}
            {stopAtElbow && (
                <span
                    className="absolute top-0 h-1/2 w-px bg-border/80"
                    style={{ left: guideLeft(level - 1) }}
                />
            )}
            <span
                className="absolute top-1/2 h-px w-3 bg-border/80"
                style={{ left: guideLeft(level - 1) }}
            />
        </span>
    )
}

export const ConstructorTreeNode = ({
    item,
    node,
    nodes,
    crossLinks,
    activeNodeId,
    onActiveNodeChange,
    visibleNodeIds,
    query,
    onPath,
    onToggle,
    onEdit,
    onDelete,
    onCreate,
}: Props) => {
    const { t, i18n } = useTranslation()
    const currentLang = i18n.language === 'ru' ? 'ru' : 'en'
    const displayName = currentLang === 'ru' ? node.name_ru : node.name_en

    const hasChildren = item.isFolder()
    const isExpanded = item.isExpanded()
    const isSelected = item.isSelected()
    const level = item.getItemMeta().level
    const entityClass = 'relative z-[1] h-4 w-4 shrink-0 text-muted-foreground'
    const railFlags = useMemo(() => {
        const visible = visibleNodeIds ? new Set(visibleNodeIds) : null
        return lastSiblingFlags(node, nodes, level, visible)
    }, [node, nodes, level, visibleNodeIds])

    return (
        <div className="relative w-max min-w-full select-none" data-tree-node={node.id}
            onMouseEnter={() => onActiveNodeChange(node.id)} onMouseLeave={() => onActiveNodeChange(null)}
            onFocusCapture={() => onActiveNodeChange(node.id)} onBlurCapture={() => onActiveNodeChange(null)}>
            <CrossLinkGuides segments={crossLinks} rowCenter={20} activeNodeId={activeNodeId} overlay />
            <div
                {...item.getProps()}
                className={cn(
                    'relative flex min-h-10 w-max min-w-full cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 transition-colors group',
                    isSelected
                        ? 'bg-primary/15 font-medium text-primary ring-1 ring-inset ring-primary/30'
                        : onPath
                            ? 'bg-muted/80 text-foreground'
                            : 'hover:bg-accent hover:text-accent-foreground',
                )}
                style={{ paddingLeft: `${level * 24 + 12}px` }}
            >
                <TreeGuides level={level} railFlags={railFlags} />
                {hasChildren ? (
                    <button
                        type="button"
                        onClick={(event) => {
                            event.stopPropagation()
                            onToggle?.(item)
                        }}
                        className="relative z-[1] shrink-0 rounded p-0.5 hover:bg-muted"
                        aria-label={isExpanded ? t('buttons.collapse-all') : t('buttons.expand-all')}
                    >
                        {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        )}
                    </button>
                ) : (
                    <span className="w-5 shrink-0" />
                )}
                {hasChildren ? (
                    <FolderTree className={entityClass} aria-hidden />
                ) : node.structure_element_fields?.length ? (
                    <Box className={entityClass} aria-hidden />
                ) : (
                    <FileText className={entityClass} aria-hidden />
                )}
                <span className="relative z-[1] shrink-0 whitespace-nowrap text-[12px]">
                    <Truncated text={displayName} query={query} />
                </span>
                {(onEdit || onDelete || onCreate) && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="relative z-[1] ml-auto h-7 w-7 shrink-0"
                                onClick={(event) => event.stopPropagation()}
                            >
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            {onCreate && (
                                <DropdownMenuItem onClick={() => onCreate()}>
                                    <Plus className="mr-2 h-4 w-4" />
                                    {t('admin-page.create-node')}
                                </DropdownMenuItem>
                            )}
                            {onEdit && (
                                <DropdownMenuItem onClick={() => onEdit()}>
                                    <Pencil className="mr-2 h-4 w-4" />
                                    {t('buttons.edit')}
                                </DropdownMenuItem>
                            )}
                            {onDelete && (
                                <DropdownMenuItem onClick={() => onDelete()} className="text-destructive focus:text-destructive">
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    {t('buttons.delete')}
                                </DropdownMenuItem>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
        </div>
    )
}

export function TreeMatchText({ text, query }: { text: string; query: string }): ReactNode {
    return <MatchText text={text} query={query} />
}
