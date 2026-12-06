import { BookOpen, Box, Calendar, ChevronDown, ChevronRight, FileText, FolderTree, Hash, Layers, List, MoreHorizontal, Paperclip, Pencil, Plus, Trash2, Type } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { AdminPanelField, AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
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
    showFields?: boolean
    directoryHref?: (directoryId: string) => string | null
    onToggle?: (item: Props['item']) => void
    onEdit?: () => void
    onDelete?: () => void
    onCreate?: () => void
    onOpenField?: (nodeId: number, tabId?: number) => void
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

function FieldTypeIcon({ type, linked }: { type: string; linked: boolean }) {
    const className = 'h-3.5 w-3.5 shrink-0 text-muted-foreground'
    if (linked) return <FolderTree className={className} aria-hidden />
    if (type === 'integer' || type === 'decimal') return <Hash className={className} aria-hidden />
    if (type === 'date') return <Calendar className={className} aria-hidden />
    if (type === 'file') return <Paperclip className={className} aria-hidden />
    if (type === 'dropdown') return <List className={className} aria-hidden />
    return <Type className={className} aria-hidden />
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

function FieldLine({
    field,
    query,
    directoryHref,
    onOpen,
}: {
    field: AdminPanelField
    query: string
    directoryHref?: (directoryId: string) => string | null
    onOpen?: () => void
}) {
    const { t, i18n } = useTranslation()
    const language = i18n.language === 'ru' ? 'ru' : 'en'
    const name = language === 'ru' ? field.name_ru || field.name_en : field.name_en || field.name_ru
    const href = field.type === 'dropdown' && field.directory_id ? directoryHref?.(field.directory_id) : null
    return (
        <div className="flex min-w-0 items-center gap-1.5 py-0.5">
            <FieldTypeIcon type={field.type} linked={field.relation_target_id != null} />
            <button type="button" className="min-w-0 flex-1 text-left" onClick={onOpen}>
                <Truncated text={name} query={query} />
            </button>
            {href && (
                <Link
                    to={href}
                    className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    title={t('db-constructor.open-directory')}
                    aria-label={t('db-constructor.open-directory')}
                    onClick={(event) => event.stopPropagation()}
                >
                    <BookOpen className="h-3.5 w-3.5" />
                </Link>
            )}
        </div>
    )
}

function TabBlock({
    tab,
    query,
    level,
    directoryHref,
    onOpen,
}: {
    tab: AdminPanelNodeTab
    query: string
    level: number
    directoryHref?: (directoryId: string) => string | null
    onOpen?: () => void
}) {
    const { i18n } = useTranslation()
    const language = i18n.language === 'ru' ? 'ru' : 'en'
    const name = language === 'ru' ? tab.name_ru || tab.name_en : tab.name_en || tab.name_ru
    return (
        <div className="relative" style={{ paddingLeft: `${level * 24 + 36}px` }}>
            <TreeGuides level={level + 1} />
            <div className="flex min-w-0 items-center gap-1.5 py-0.5 text-xs text-muted-foreground">
                <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={onOpen}>
                    <Truncated text={name} query={query} />
                </button>
            </div>
            <div className="pl-5">
                {(tab.structure_element_fields ?? []).map((field) => (
                    <FieldLine
                        key={field.id}
                        field={field}
                        query={query}
                        directoryHref={directoryHref}
                        onOpen={onOpen}
                    />
                ))}
            </div>
        </div>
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
    showFields = true,
    directoryHref,
    onOpenField,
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
            {showFields && (
                <div className="pb-1 text-xs text-muted-foreground">
                    {(node.pre_made_structure_elements ?? []).map((tab) => (
                        <TabBlock
                            key={tab.id ?? tab.name_en}
                            tab={tab}
                            query={query}
                            level={level}
                            directoryHref={directoryHref}
                            onOpen={() => onOpenField?.(node.id, tab.id)}
                        />
                    ))}
                    {(node.structure_element_fields ?? []).map((field) => (
                        <div key={field.id} className="relative" style={{ paddingLeft: `${level * 24 + 36}px` }}>
                            <TreeGuides level={level + 1} />
                            <FieldLine
                                field={field}
                                query={query}
                                directoryHref={directoryHref}
                                onOpen={() => onOpenField?.(node.id)}
                            />
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

export function TreeMatchText({ text, query }: { text: string; query: string }): ReactNode {
    return <MatchText text={text} query={query} />
}
