export type ReportTabMode = 'paths' | 'columns'

/** Existing oil-laboratory structures keep their familiar report presentation. */
export function defaultReportTabMode(name: string, profile?: string): ReportTabMode {
  return profile !== 'generic' && (name === 'Sample' || name === 'Studies') ? 'paths' : 'columns'
}

export function reportTabMode(node: { name_en: string; demo_report_tab_mode?: ReportTabMode; demo_behavior_profile?: string }): ReportTabMode {
  return node.demo_report_tab_mode ?? defaultReportTabMode(node.name_en, node.demo_behavior_profile)
}

