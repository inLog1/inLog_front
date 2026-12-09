export type StoredFile = {
  name: string
  mime: string
  size: number
  /** Present only when the mock field kept the bytes. Metadata alone cannot be downloaded. */
  data?: string
}

const MAX_FILE_BYTES = 1_500_000

export function parseStoredFile(value: unknown): StoredFile | null {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const parsed = JSON.parse(value) as { name?: unknown; mime?: unknown; size?: unknown; data?: unknown }
    if (typeof parsed.name !== 'string' || !parsed.name.trim()) return null
    const size = typeof parsed.size === 'number' && Number.isFinite(parsed.size) ? parsed.size : 0
    const data = typeof parsed.data === 'string' && parsed.data.startsWith('data:') ? parsed.data : undefined
    return {
      name: parsed.name.trim(),
      mime: typeof parsed.mime === 'string' ? parsed.mime : '',
      size,
      ...(data ? { data } : {}),
    }
  } catch {
    return null
  }
}

export function readPersonnelFile(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) {
    return Promise.resolve(JSON.stringify({ name: file.name, mime: file.type, size: file.size }))
  }
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onerror = () => resolve(JSON.stringify({ name: file.name, mime: file.type, size: file.size }))
    reader.onload = () => {
      const data = typeof reader.result === 'string' ? reader.result : ''
      resolve(JSON.stringify({
        name: file.name,
        mime: file.type,
        size: file.size,
        ...(data.startsWith('data:') ? { data } : {}),
      }))
    }
    reader.readAsDataURL(file)
  })
}

/** Downloads bytes that were stored with the field. Returns false when only the name was kept. */
export function downloadStoredFile(value: unknown): boolean {
  const file = parseStoredFile(value)
  if (!file?.data) return false
  const link = document.createElement('a')
  link.href = file.data
  link.download = file.name
  link.click()
  return true
}
