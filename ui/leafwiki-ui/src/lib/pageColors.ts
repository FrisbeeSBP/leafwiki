export type PageColorPreset = {
  id: string
  label: string
  cssColor: string
}

export const PAGE_COLOR_PRESETS: PageColorPreset[] = [
  { id: '', label: 'По умолчанию', cssColor: 'currentColor' },
  { id: 'white', label: 'Белый', cssColor: '#ffffff' },
  { id: 'violet', label: 'Фиолетовый', cssColor: 'var(--primary)' },
  { id: 'blue', label: 'Синий', cssColor: '#3b82f6' },
  { id: 'cyan', label: 'Голубой', cssColor: '#06b6d4' },
  { id: 'emerald', label: 'Изумрудный', cssColor: '#10b981' },
  { id: 'amber', label: 'Янтарный', cssColor: '#f59e0b' },
  { id: 'orange', label: 'Оранжевый', cssColor: '#f97316' },
  { id: 'rose', label: 'Розовый', cssColor: '#f43f5e' },
  { id: 'slate', label: 'Серый', cssColor: '#64748b' },
]

export function resolvePageColor(color?: string | null): string | undefined {
  if (!color) return undefined
  const trimmed = color.trim()
  if (!trimmed) return undefined
  const preset = PAGE_COLOR_PRESETS.find((p) => p.id === trimmed)
  if (preset) return preset.cssColor === 'currentColor' ? undefined : preset.cssColor
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) return trimmed
  return undefined
}
