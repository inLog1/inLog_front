import { Bell, BookOpen, Building2, ClipboardList, FileText, LayoutDashboard, ListTodo, Network, PanelsTopLeft, PieChart, Shield, TestTubes, Users, Wrench } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export const SECTION_ICONS: Record<string, LucideIcon> = {
  home: LayoutDashboard,
  tasks: ListTodo,
  requests: ClipboardList,
  samples: TestTubes,
  constructor: Wrench,
  forms: FileText,
  reports: PieChart,
  notifications: Bell,
  access: Shield,
  sections: PanelsTopLeft,
  'organizations-settings': Building2,
  'organization-personnel': Users,
  'organization-org-structure': Network,
  'organization-reference': BookOpen,
}
