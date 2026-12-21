import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

type PageActionSlotValue = {
  slot: HTMLElement | null
  setSlot: (node: HTMLElement | null) => void
}

const PageActionSlotContext = createContext<PageActionSlotValue | null>(null)

export function PageActionSlotProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const value = useMemo(() => ({ slot, setSlot }), [slot])
  return <PageActionSlotContext.Provider value={value}>{children}</PageActionSlotContext.Provider>
}

/** Empty host in the shell header. Page content portals its actions here. */
export function PageActionSlot({ className }: { className?: string }) {
  const setSlot = useContext(PageActionSlotContext)?.setSlot
  return <div ref={setSlot} className={className} />
}

export function PageActions({ children }: { children: ReactNode }) {
  const slot = useContext(PageActionSlotContext)?.slot
  if (!slot) return null
  return createPortal(children, slot)
}
