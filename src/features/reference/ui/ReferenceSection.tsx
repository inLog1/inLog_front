import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import {
  personnelError,
  useGetDirectoriesQuery,
  useGetDirectoryQuery,
  useInitializePersonnelWorkspaceMutation,
} from '../../../entities/personnel'
import { allowedDirectoryQueryData, isDirectoryQueryAccessDenied } from '../../../entities/personnel/model/directory-query'
import { Button } from '../../../shared/ui/button'
import { PageState } from '../../../shared/ui/page'
import { TabButton } from '../../../shared/ui/tab-button'
import type { DirectoryPermissions } from '../../../entities/personnel/model/types'
import { SAMPLE_ATTRIBUTE_CATALOG_ID } from '../../../entities/sample/model/section-schema'
import { canAddAttribute, isCatalogAllView } from '../model/attribute-catalog'
import { sortDirectories } from '../model/directory-list'
import { AttributeCatalogTab } from './AttributeCatalogTab'
import { ConstructorAttributeCatalog } from './ConstructorAttributeCatalog'
import { DirectoriesWorkspace } from './DirectoriesWorkspace'
import { DirectoryEditorPanel } from './DirectoryEditorPanel'
import { CreateDirectoryDialog, StructureDialog } from './directory-dialogs'

export function ReferenceSection({ organizationId, canConfigureSamples = false }: { organizationId: number; canConfigureSamples?: boolean }) {
  const { t } = useTranslation()
  const [search, setSearch] = useSearchParams()
  const list = useGetDirectoriesQuery({ organizationId }, { refetchOnMountOrArgChange: true })
  const [initialize, initializeState] = useInitializePersonnelWorkspaceMutation()
  const [structureDirectoryId, setStructureDirectoryId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const tab = search.get('tab') === 'attributes'
    ? 'attributes'
    : search.get('tab') === 'constructor'
      ? 'constructor'
      : 'directories'
  const openDirectoryId = search.get('directory')
  const directories = list.currentData?.directories ?? []
  const structureDirectory = structureDirectoryId
    ? directories.find((item) => item.id === structureDirectoryId) ?? null
    : null

  const detail = useGetDirectoryQuery(
    { organizationId, directoryId: openDirectoryId ?? '' },
    { skip: openDirectoryId == null },
  )
  const detailIdentity = openDirectoryId ? { organizationId, directoryId: openDirectoryId } : undefined
  const detailData = detailIdentity ? allowedDirectoryQueryData(detail, detailIdentity) : undefined
  const detailDenied = detailIdentity != null && (
    isDirectoryQueryAccessDenied(detailIdentity)
    || (detail.isError && detailData == null)
  )

  const setTab = (value: string) => {
    setSearch((prev) => {
      const next = new URLSearchParams(prev)
      if (value === 'directories') next.delete('tab')
      else next.set('tab', value)
      next.delete('directory')
      return next
    }, { replace: true })
  }

  const openDirectory = (directoryId: string) => {
    setSearch((prev) => {
      const next = new URLSearchParams(prev)
      next.set('directory', directoryId)
      if (tab === 'attributes') next.set('tab', 'attributes')
      return next
    }, { replace: true })
  }

  const closeDirectory = () => {
    setSearch((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('directory')
      return next
    }, { replace: true })
  }

  const permissions: DirectoryPermissions = list.currentData?.permissions ?? {
    read: false,
    create: false,
    update: false,
    archive: false,
    delete: false,
    structure: false,
    schemaRead: false,
    schemaCreate: false,
    schemaUpdate: false,
    schemaDelete: false,
  }
  const catalogDirectories = useMemo(
    () => sortDirectories(directories, 'title', 'asc'),
    [directories],
  )
  const catalogId = search.get('catalog')
  const catalogAllView = isCatalogAllView(catalogId, catalogDirectories)
  const catalogDirectory = catalogAllView
    ? null
    : catalogDirectories.find((item) => item.id === catalogId) ?? catalogDirectories[0] ?? null
  const catalogCanAdd = catalogId === SAMPLE_ATTRIBUTE_CATALOG_ID ? false : catalogAllView
    ? catalogDirectories.some((item) => canAddAttribute(item, item.permissions ?? permissions))
    : catalogDirectory != null
      && canAddAttribute(catalogDirectory, catalogDirectory.permissions ?? permissions)
  const openAddAttribute = useRef<(() => void) | null>(null)
  const bindAddAttribute = useCallback((open: (() => void) | null) => {
    openAddAttribute.current = open
  }, [])

  useEffect(() => {
    if (openDirectoryId == null || !list.currentData || list.isFetching) return
    if (directories.some((item) => item.id === openDirectoryId)) return
    closeDirectory()
  }, [directories, list.currentData, list.isFetching, openDirectoryId])

  if (!list.currentData && (list.isFetching || list.isLoading || list.isUninitialized)) {
    return <PageState kind="loading" description={t('directories.loading')} />
  }
  if (list.isError || !list.currentData) {
    return (
      <PageState
        kind="error"
        description={t(`directories.errors.${personnelError(list.error).code}`, { defaultValue: t('directories.errors.generic') })}
        action={<Button type="button" variant="outline" onClick={() => void list.refetch()}>{t('workspace.retry')}</Button>}
      />
    )
  }
  if (list.currentData && !list.currentData.initialized) {
    return (
      <section className="space-y-4">
        <PageState
          kind="empty"
          description={t('directories.missing')}
          action={list.currentData.canInitialize ? (
            <Button type="button" disabled={initializeState.isLoading} onClick={() => void initialize({ organizationId })}>
              {t('directories.prepare')}
            </Button>
          ) : undefined}
        />
      </section>
    )
  }

  return (
    <section className="space-y-4">
      {openDirectoryId == null ? (
        <div className="min-w-0 space-y-4">
          <div className="flex flex-col gap-3 border-b border-border sm:flex-row sm:items-end sm:justify-between">
            <div className="flex gap-4" role="tablist" aria-label={t('nav.reference')}>
              <TabButton active={tab === 'directories'} onClick={() => setTab('directories')}>
                {t('directories.tabs.directories')}
              </TabButton>
              <TabButton active={tab === 'attributes'} onClick={() => setTab('attributes')}>
                {t('directories.tabs.attributes')}
              </TabButton>
              <TabButton active={tab === 'constructor'} onClick={() => setTab('constructor')}>
                {t('directories.tabs.constructor')}
              </TabButton>
            </div>
            {tab === 'directories' && permissions.structure ? (
              <div className="pb-2">
                <Button type="button" className="shrink-0" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" />
                  {t('directories.create')}
                </Button>
              </div>
            ) : null}
            {tab === 'attributes' && catalogCanAdd ? (
              <div className="pb-2">
                <Button
                  type="button"
                  className="shrink-0"
                  onClick={() => openAddAttribute.current?.()}
                >
                  <Plus className="h-4 w-4" />
                  {t('directories.catalog.add')}
                </Button>
              </div>
            ) : null}
          </div>
          {tab === 'directories' ? (
            <DirectoriesWorkspace
              organizationId={organizationId}
              directories={directories}
              permissions={permissions}
              onOpen={openDirectory}
              onEditStructure={(directoryId) => setStructureDirectoryId(directoryId)}
              onDeleted={(directoryId) => {
                if (openDirectoryId === directoryId) closeDirectory()
                if (structureDirectoryId === directoryId) setStructureDirectoryId(null)
              }}
            />
          ) : tab === 'constructor' ? (
            <ConstructorAttributeCatalog organizationId={organizationId} />
          ) : (
            <AttributeCatalogTab
              organizationId={organizationId}
              directories={directories}
              permissions={permissions}
              bindAddAttribute={bindAddAttribute}
              canConfigureSamples={canConfigureSamples}
            />
          )}
        </div>
      ) : null}

      {openDirectoryId != null ? (
        !detailData && (detail.isLoading || detail.isFetching) ? (
          <PageState kind="loading" description={t('directories.loading')} />
        ) : detailData ? (
          <DirectoryEditorPanel
            organizationId={organizationId}
            directory={detailData.directory}
            records={detailData.records}
            permissions={detailData.permissions}
          />
        ) : detail.isError || detailDenied ? (
          <PageState
            kind="error"
            description={t(`directories.errors.${personnelError(detail.error).code}`, { defaultValue: t('directories.errors.generic') })}
            action={<Button type="button" variant="outline" onClick={closeDirectory}>{t('directories.back')}</Button>}
          />
        ) : null
      ) : null}

      {structureDirectory ? (
        <StructureDialog
          open
          organizationId={organizationId}
          directory={structureDirectory}
          onClose={() => setStructureDirectoryId(null)}
        />
      ) : null}

      <CreateDirectoryDialog
        organizationId={organizationId}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={openDirectory}
      />
    </section>
  )
}
