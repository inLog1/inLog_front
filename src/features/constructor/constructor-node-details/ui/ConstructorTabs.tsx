'use client'

import { MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { runCreateAgain } from '../../constructor-table/model/create-again'
import type { AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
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
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '../../../../shared/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../../shared/ui/dropdown-menu'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../shared/ui/select'
import { Tabs, TabsList, TabsTrigger } from '../../../../shared/ui/tabs'
import ConstructorTab from './ConstructorTab'
import ConstructorTabLinksField from './ConstructorTabLinksField'

interface Props {
    node?: AdminPanelNode
    addTab: (body: {
        name_en: string
        name_ru: string
        related_structure_elements?: number[]
        report_tab_mode?: 'paths' | 'columns'
    }) => Promise<unknown>
    updateTab: (tab: {
        id: number
        name_en: string
        name_ru: string
        related_structure_elements?: number[]
        report_tab_mode?: 'paths' | 'columns'
    }) => Promise<unknown>
    deleteTab: (tabId: number) => void
    organizationId: number
    access: {
        schemaCreate: boolean
        schemaUpdate: boolean
        schemaDelete: boolean
        recordsRead: boolean
        recordsCreate: boolean
        recordsUpdate: boolean
        recordsDelete: boolean
    }
    onOpenNode?: (nodeId: number, tabId?: number) => void
}

const ConstructorTabs = ({ node, addTab, updateTab, deleteTab, organizationId, access, onOpenNode }: Props) => {
    const { t, i18n } = useTranslation()
    const [searchParams, setSearchParams] = useSearchParams()
    const createNameRef = useRef<HTMLInputElement>(null)
    const createLock = useRef(false)
    const currentLang = i18n.language === 'ru' ? 'ru' : 'en'
    const [tabs, setTabs] = useState<AdminPanelNodeTab[]>([])

    useEffect(() => {
        if (node?.pre_made_structure_elements) {
            setTabs(node.pre_made_structure_elements.map((tab: AdminPanelNodeTab, i: number, arr: AdminPanelNodeTab[]) => {
                if (tab.id != null) return tab
                const previous = arr[i - 1]?.id ?? 0
                return { ...tab, id: i === 0 ? 0 : previous + 1 }
            }))
        }else{
            setTabs([])
        }
    }, [node?.pre_made_structure_elements])

    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
    const [isEditModalOpen, setIsEditModalOpen] = useState(false)
    const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false)
    const [selectedTab, setSelectedTab] = useState<AdminPanelNodeTab | null>(null)

    const [formData, setFormData] = useState({ ru: '', en: '', mode: 'paths' as 'paths' | 'columns' })
    const [linkedTabIds, setLinkedTabIds] = useState<number[]>([])
    const [pending, setPending] = useState(false)

    if (isCreateModalOpen && !access.schemaCreate) setIsCreateModalOpen(false)
    if (isEditModalOpen && !access.schemaUpdate) setIsEditModalOpen(false)
    if (isDeleteAlertOpen && !access.schemaDelete) setIsDeleteAlertOpen(false)

    const handleOpenCreateModal = () => {
        setFormData({ ru: '', en: '', mode: 'paths' })
        setLinkedTabIds([])
        setIsCreateModalOpen(true)
    }

    const handleOpenEditModal = (tab: AdminPanelNodeTab) => {
        setSelectedTab(tab)
        setFormData({
            ru: tab.name_ru,
            en: tab.name_en,
            mode: tab.report_tab_mode === 'columns' ? 'columns' : 'paths',
        })
        setLinkedTabIds(tab.related_structure_elements ?? [])
        setIsEditModalOpen(true)
    }

    const handleOpenDeleteAlert = (tab: AdminPanelNodeTab) => {
        setSelectedTab(tab)
        setIsDeleteAlertOpen(true)
    }

    const handleCloseModals = () => {
        setIsCreateModalOpen(false)
        setIsEditModalOpen(false)
        setIsDeleteAlertOpen(false)
        setSelectedTab(null)
        setFormData({ ru: '', en: '', mode: 'paths' })
        setLinkedTabIds([])
    }

    const handleCreateTab = async (again: boolean) => {
        if (createLock.current) return
        const valid = Boolean(formData.ru.trim() && formData.en.trim())
        if (!valid) return
        createLock.current = true
        setPending(true)
        const outcome = await runCreateAgain({
            pending: false,
            valid: true,
            again,
            submit: () => addTab({
                name_en: formData.en.trim(),
                name_ru: formData.ru.trim(),
                report_tab_mode: formData.mode,
                related_structure_elements: linkedTabIds,
            }),
        })
        if (outcome === 'again') {
            setFormData({ ru: '', en: '', mode: 'paths' })
            setLinkedTabIds([])
            requestAnimationFrame(() => createNameRef.current?.focus())
        } else if (outcome === 'closed') {
            handleCloseModals()
        }
        createLock.current = false
        setPending(false)
    }

    const handleUpdateTab = async () => {
        if (!selectedTab || !formData.ru || !formData.en || pending) return
        setPending(true)
        try {
            await updateTab({
                id: selectedTab.id!,
                name_en: formData.en,
                name_ru: formData.ru,
                report_tab_mode: formData.mode,
                related_structure_elements: linkedTabIds,
            })
            handleCloseModals()
        } catch {
            // The page shows the error and the draft stays in this dialog.
        } finally {
            setPending(false)
        }
    }

    // const handleChangeTabConnections = (tab: AdminPanelNodeTab) => {
    //     updateTab({
    //         id: tab.id!,
    //         name_en: tab.name_en,
    //         name_ru: tab.name_ru,
    //         related_structure_elements: tab.related_structure_elements || [],
    //     })
    // }

    const handleDeleteTab = () => {
        if (selectedTab) {
            deleteTab(selectedTab.id!)
            handleCloseModals()
        }
    }

    return (
        <div>
            {tabs.length === 0 && (
                <div className="h-full flex items-center justify-center flex-col gap-2">
                    <p className="text-muted-foreground">
                        {t('admin-page.no-tabs-available')}
                    </p>
                    {access.schemaCreate ? (
                        <Button variant="outline" onClick={handleOpenCreateModal}>
                            {t('admin-page.create-tab')}
                        </Button>
                    ) : (
                        <p className="text-sm text-muted-foreground">{t('admin-page.no-schema-create')}</p>
                    )}
                </div>
            )}

            {tabs.length > 0 && (
                <Tabs
                    value={tabs.some((tab) => String(tab.id) === searchParams.get('tab')) ? searchParams.get('tab')! : tabs[0]?.id?.toString()}
                    onValueChange={(value) => {
                        const next = new URLSearchParams(searchParams)
                        next.set('tab', value)
                        setSearchParams(next, { replace: true })
                    }}
                >
                    <TabsList className="flex h-auto w-full max-w-full flex-wrap">
                        {tabs.map((tab) => (
                            <div key={tab.id} className="relative">
                                <TabsTrigger
                                    value={tab.id!.toString()}
                                    className="group data-[state=active]:bg-background p-2 pr-8 my-auto cursor-pointer"
                                >
                                    <span className="max-w-[9rem] truncate">{tab[`name_${currentLang}`]}</span>
                                </TabsTrigger>

                                <div className="absolute right-1 top-1/2 -translate-y-[42%]">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-6 w-6 my-auto"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <MoreHorizontal className="h-3.5 w-3.5" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="w-48">
                                            {access.schemaUpdate && (
                                                <DropdownMenuItem onClick={() => handleOpenEditModal(tab)}>
                                                    <Pencil className="mr-2 h-4 w-4" />
                                                    <span>{t('buttons.edit')}</span>
                                                </DropdownMenuItem>
                                            )}
                                            {access.schemaDelete && (
                                                <DropdownMenuItem
                                                    onClick={() => handleOpenDeleteAlert(tab)}
                                                    className="text-destructive focus:text-destructive"
                                                >
                                                    <Trash2 className="mr-2 h-4 w-4" />
                                                    <span>{t('buttons.delete')}</span>
                                                </DropdownMenuItem>
                                            )}
                                            {!access.schemaUpdate && !access.schemaDelete && (
                                                <DropdownMenuItem disabled>
                                                    {t('admin-page.no-schema-update')}
                                                </DropdownMenuItem>
                                            )}
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            </div>
                        ))}

                        {access.schemaCreate && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={handleOpenCreateModal}
                                className="h-9 px-3 gap-1 text-muted-foreground hover:text-foreground"
                            >
                                <Plus className="h-4 w-4" />
                                <span className="hidden sm:inline">{t('admin-page.add-tab')}</span>
                            </Button>
                        )}
                    </TabsList>

                    {tabs.map((tab) => (
                        <ConstructorTab
                            key={tab.id}
                            tab={tab}
                            organizationId={organizationId}
                            access={access}
                            onOpenNode={onOpenNode}
                        />
                    ))}
                </Tabs>
            )}

            <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{t('admin-page.create-new-tab')}</DialogTitle>
                    </DialogHeader>
                    <div className="grid min-w-0 gap-4 py-4">
                        <div className="flex flex-col space-y-2">
                            <Label htmlFor="create-name-ru">
                                {t('fields.name-in-russian')} <span aria-hidden="true" className="text-destructive">*</span>
                                <span className="sr-only">{t('db-constructor.required')}</span>
                            </Label>
                            <Input
                                id="create-name-ru"
                                ref={createNameRef}
                                value={formData.ru}
                                onChange={(e) => setFormData({ ...formData, ru: e.target.value })}
                                className="w-full"
                                placeholder={t('fields.enter-name-in-russian')}
                                autoFocus
                            />
                        </div>
                        <div className="flex flex-col space-y-2">
                            <Label htmlFor="create-name-en">
                                {t('fields.name-in-english')} <span aria-hidden="true" className="text-destructive">*</span>
                                <span className="sr-only">{t('db-constructor.required')}</span>
                            </Label>
                            <Input
                                id="create-name-en"
                                value={formData.en}
                                onChange={(e) => setFormData({ ...formData, en: e.target.value })}
                                className="w-full"
                                placeholder={t('fields.enter-name-in-english')}
                            />
                        </div>
                        <div className="flex flex-col space-y-2">
                            <Label htmlFor="create-report-mode">{t('db-constructor.report-tab-mode')}</Label>
                            <Select value={formData.mode} onValueChange={(mode: 'paths' | 'columns') => setFormData({ ...formData, mode })}>
                                <SelectTrigger id="create-report-mode">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="paths">{t('db-constructor.report-tab-paths')}</SelectItem>
                                    <SelectItem value="columns">{t('db-constructor.report-tab-columns')}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        {node ? (
                            <ConstructorTabLinksField
                                fieldId="create"
                                node={node}
                                organizationId={organizationId}
                                selected={linkedTabIds}
                                onChange={setLinkedTabIds}
                            />
                        ) : null}
                    </div>
                    <DialogFooter className="min-w-0 gap-2 sm:flex-wrap sm:space-x-0">
                        <Button variant="outline" onClick={handleCloseModals} disabled={pending}>
                            {t('buttons.cancel')}
                        </Button>
                        <Button variant="outline" onClick={() => { void handleCreateTab(true) }} disabled={!formData.ru || !formData.en || pending}>
                            {t('db-constructor.save-and-add')}
                        </Button>
                        <Button onClick={() => { void handleCreateTab(false) }} disabled={!formData.ru || !formData.en || pending}>
                            {t('buttons.create')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Модальное окно для редактирования таба */}
            <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{t('admin-page.edit-tab')}</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="flex flex-col space-y-2">
                            <Label htmlFor="edit-name-ru">
                                {t('fields.name-in-russian')} <span aria-hidden="true" className="text-destructive">*</span>
                                <span className="sr-only">{t('db-constructor.required')}</span>
                            </Label>
                            <Input
                                id="edit-name-ru"
                                value={formData.ru}
                                onChange={(e) => setFormData({ ...formData, ru: e.target.value })}
                                className="w-full"
                                placeholder={t('fields.enter-name-in-russian')}
                                autoFocus
                            />
                        </div>
                        <div className="flex flex-col space-y-2">
                            <Label htmlFor="edit-name-en">
                                {t('fields.name-in-english')} <span aria-hidden="true" className="text-destructive">*</span>
                                <span className="sr-only">{t('db-constructor.required')}</span>
                            </Label>
                            <Input
                                id="edit-name-en"
                                value={formData.en}
                                onChange={(e) => setFormData({ ...formData, en: e.target.value })}
                                className="w-full"
                                placeholder={t('fields.enter-name-in-english')}
                            />
                        </div>
                        <div className="flex flex-col space-y-2">
                            <Label htmlFor="edit-report-mode">{t('db-constructor.report-tab-mode')}</Label>
                            <Select value={formData.mode} onValueChange={(mode: 'paths' | 'columns') => setFormData({ ...formData, mode })}>
                                <SelectTrigger id="edit-report-mode">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="paths">{t('db-constructor.report-tab-paths')}</SelectItem>
                                    <SelectItem value="columns">{t('db-constructor.report-tab-columns')}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        {node && selectedTab ? (
                            <ConstructorTabLinksField
                                fieldId="edit"
                                node={node}
                                organizationId={organizationId}
                                selected={linkedTabIds}
                                savedIds={selectedTab.related_structure_elements ?? []}
                                currentTabId={selectedTab.id}
                                onChange={setLinkedTabIds}
                            />
                        ) : null}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={handleCloseModals} disabled={pending}>
                            {t('buttons.cancel')}
                        </Button>
                        <Button onClick={() => { void handleUpdateTab() }} disabled={!formData.ru || !formData.en || pending}>
                            {t('buttons.save')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* AlertDialog для подтверждения удаления */}
            <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('admin-page.delete-tab-title')}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {t('admin-page.delete-tab-warning', {
                                tabName: selectedTab ? selectedTab[`name_${currentLang}`] : ''
                            })}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={handleCloseModals}>
                            {t('buttons.cancel')}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleDeleteTab}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {t('buttons.delete')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

export default ConstructorTabs