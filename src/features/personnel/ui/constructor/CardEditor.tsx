import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useGetDirectoriesQuery } from '../../../../entities/personnel'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import {
  addBlock,
  addTab,
  type ConstructorDraft,
  type DraftFailure,
} from '../../model/constructor-draft'
import { CardTree } from './CardTree'
import { PropertiesPanel, type CardSelection } from './PropertiesPanel'

const FAILURE_KEY: Record<DraftFailure, string> = {
  protected: 'personnel.constructor.cannot-change',
  field_in_use: 'personnel.errors.field_in_use',
  block_in_use: 'personnel.errors.block_in_use',
  tab_in_use: 'personnel.errors.tab_in_use',
  placement_blocked: 'personnel.errors.placement_blocked',
}

export function CardEditor({
  organizationId,
  draft,
  roles,
  occupied,
  onChange,
}: {
  organizationId: number
  draft: ConstructorDraft
  roles: { id: string; displayName: string }[]
  occupied: ReadonlySet<string>
  onChange: (draft: ConstructorDraft) => void
}) {
  const { t } = useTranslation()
  const directories = useGetDirectoriesQuery({ organizationId })
  const [selection, setSelection] = useState<CardSelection | null>(draft.tabs[0] ? { kind: 'tab', id: draft.tabs[0].id } : null)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [pane, setPane] = useState<'structure' | 'properties'>('structure')
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const [composer, setComposer] = useState<{ tabId: string; blockId: string | null } | null>(null)
  const [focusToken, setFocusToken] = useState(0)
  const [notice, setNotice] = useState('')

  const fail = (failure: DraftFailure) => {
    setNotice(t(FAILURE_KEY[failure]))
    setPane('properties')
  }
  const select = (next: CardSelection) => {
    setSelection(next)
    setComposer(null)
    setNotice('')
    setPane('properties')
  }
  const focus = (next: CardSelection) => {
    select(next)
    setFocusToken((value) => value + 1)
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 gap-2 border-b border-border p-2 lg:hidden">
        <Button type="button" size="sm" variant={pane === 'structure' ? 'default' : 'outline'} onClick={() => setPane('structure')}>{t('personnel.constructor.structure-pane')}</Button>
        <Button type="button" size="sm" variant={pane === 'properties' ? 'default' : 'outline'} onClick={() => setPane('properties')}>{t('personnel.constructor.properties-pane')}</Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.85fr)]">
        <div className={cn('min-h-0 min-w-0 lg:border-r lg:border-border', pane === 'structure' ? 'flex flex-col' : 'hidden lg:flex')}>
          <CardTree
            draft={draft}
            selection={selection}
            query={query}
            collapsed={collapsed}
            hiddenOpen={hiddenOpen}
            occupied={occupied}
            onQuery={setQuery}
            onCollapsed={setCollapsed}
            onHiddenOpen={setHiddenOpen}
            onSelect={select}
            onChange={onChange}
            onFailure={fail}
            onRename={focus}
            onAddTab={() => {
              const created = addTab(draft, t('personnel.new-tab'))
              onChange(created.draft)
              focus({ kind: 'tab', id: created.id })
            }}
            onAddBlock={(tabId, kind) => {
              const created = addBlock(draft, tabId, kind, t(kind === 'repeating' ? 'personnel.constructor.new-repeating' : 'personnel.constructor.new-block'))
              onChange(created.draft)
              focus({ kind: 'block', id: created.id })
            }}
            onAddField={(tabId, blockId) => {
              setComposer({ tabId, blockId })
              setSelection({ kind: 'block', id: blockId })
              setPane('properties')
            }}
          />
        </div>
        <div className={cn('min-h-0 min-w-0 overflow-y-auto', pane === 'properties' ? 'block' : 'hidden lg:block')}>
          <div className="border-b border-border p-2 lg:hidden">
            <Button type="button" size="sm" variant="ghost" onClick={() => setPane('structure')}>{t('personnel.constructor.back-structure')}</Button>
          </div>
          <PropertiesPanel
            draft={draft}
            selection={selection}
            roles={roles}
            occupied={occupied}
            directories={directories.data?.directories ?? []}
            composer={composer}
            focusToken={focusToken}
            notice={notice}
            onChange={onChange}
            onSelect={select}
            onCompose={setComposer}
            onFailure={fail}
            onClearNotice={() => setNotice('')}
          />
        </div>
      </div>
    </div>
  )
}
