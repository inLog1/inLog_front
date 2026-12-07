import { Box, ChevronDown, ChevronRight, FileText, FolderTree, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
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
                <span className={cn('block min-w-0 truncate', className)}>
                    <MatchText text={text} query={query} />
                </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-sm break-words">{text}</TooltipContent>
        </Tooltip>
    )
}

function TreeGuides({ level }: { level: number }) {
    if (level <= 0) return null
    return (
        <span className="pointer-events-none absolute inset-y-0 left-0" aria-hidden>
            {Array.from({ length: level }, (_, index) => (
                <span
                    key={index}
                    className="absolute bottom-0 top-0 w-px bg-border/80"
                    style={{ left: `${index * 24 + 22}px` }}
                />
            ))}
            <span
                className="absolute top-1/2 h-px bg-border/80"
                style={{ left: `${(level - 1) * 24 + 22}px`, width: 12 }}
            />
        </span>
    )
}

export const ConstructorTreeNode = ({
    item,
    node,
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

    return (
        <div className="select-none">
            <div
                {...item.getProps()}
                className={cn(
                    'relative flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 transition-colors group',
                    isSelected
                        ? 'bg-primary/15 font-medium text-primary ring-1 ring-inset ring-primary/30'
                        : onPath
                            ? 'bg-muted/80 text-foreground'
                            : 'hover:bg-accent hover:text-accent-foreground',
                )}
                style={{ paddingLeft: `${level * 24 + 12}px` }}
            >
                <TreeGuides level={level} />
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
                <span className="relative z-[1] min-w-0 flex-1 text-sm">
                    <Truncated text={displayName} query={query} />
                </span>
                {(onEdit || onDelete || onCreate) && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="relative z-[1] h-7 w-7"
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
