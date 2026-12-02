import type { CSSProperties } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ReadingFontPreset =
  | 'inter'
  | 'geologica'
  | 'space-grotesk'
  | 'noto-serif'
  | 'jetbrains-mono'

export const READING_FONTS: Record<
  ReadingFontPreset,
  { label: string; family: string }
> = {
  inter: { label: 'Inter', family: "'Inter Variable', 'Inter', sans-serif" },
  geologica: {
    label: 'Geologica',
    family: "'Geologica Variable', sans-serif",
  },
  'space-grotesk': {
    label: 'Space Grotesk',
    family: "'Space Grotesk', sans-serif",
  },
  'noto-serif': { label: 'Noto Serif', family: "'Noto Serif', Georgia, serif" },
  'jetbrains-mono': {
    label: 'JetBrains Mono',
    family: "'JetBrains Mono', ui-monospace, monospace",
  },
}

export interface ReadingSettingsState {
  fontFamily: ReadingFontPreset
  fontSize: number
  lineHeight: number
  contentWidth: number
  paragraphIndent: number
  letterSpacing: number
  paragraphBlock: number
  setFontFamily: (v: ReadingFontPreset) => void
  setFontSize: (v: number) => void
  setLineHeight: (v: number) => void
  setContentWidth: (v: number) => void
  setParagraphIndent: (v: number) => void
  setLetterSpacing: (v: number) => void
  setParagraphBlock: (v: number) => void
  reset: () => void
}

const DEFAULTS = {
  fontFamily: 'inter' as ReadingFontPreset,
  fontSize: 18,
  lineHeight: 1.6,
  contentWidth: 85,
  paragraphIndent: 0,
  letterSpacing: 0,
  paragraphBlock: 12,
}

export const useReadingSettingsStore = create<ReadingSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setFontFamily: (fontFamily) => set({ fontFamily }),
      setFontSize: (fontSize) => set({ fontSize }),
      setLineHeight: (lineHeight) => set({ lineHeight }),
      setContentWidth: (contentWidth) =>
        set({ contentWidth: Math.min(100, Math.max(50, contentWidth)) }),
      setParagraphIndent: (paragraphIndent) => set({ paragraphIndent }),
      setLetterSpacing: (letterSpacing) => set({ letterSpacing }),
      setParagraphBlock: (paragraphBlock) => set({ paragraphBlock }),
      reset: () => set({ ...DEFAULTS }),
    }),
    { name: 'frisbee-wiki-reading-settings' },
  ),
)

export function useReadingCssVars(): CSSProperties {
  const fontFamily = useReadingSettingsStore((s) => s.fontFamily)
  const fontSize = useReadingSettingsStore((s) => s.fontSize)
  const lineHeight = useReadingSettingsStore((s) => s.lineHeight)
  const contentWidth = useReadingSettingsStore((s) => s.contentWidth)
  const paragraphIndent = useReadingSettingsStore((s) => s.paragraphIndent)
  const letterSpacing = useReadingSettingsStore((s) => s.letterSpacing)
  const paragraphBlock = useReadingSettingsStore((s) => s.paragraphBlock)

  return {
    '--editor-font-family': READING_FONTS[fontFamily].family,
    '--editor-font-size': `${fontSize}px`,
    '--editor-line-height': `${lineHeight}`,
    '--editor-content-width': `${contentWidth}%`,
    '--editor-first-line-indent': `${paragraphIndent}px`,
    '--editor-letter-spacing': `${letterSpacing}px`,
    '--editor-paragraph-block': `${paragraphBlock}px`,
  } as CSSProperties
}
