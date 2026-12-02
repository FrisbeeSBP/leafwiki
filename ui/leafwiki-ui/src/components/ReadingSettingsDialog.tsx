import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Slider } from '@/components/ui/slider'
import {
  READING_FONTS,
  useReadingSettingsStore,
  type ReadingFontPreset,
} from '@/stores/readingSettings'
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { Gear } from '@phosphor-icons/react/dist/csr/Gear'
import type { ReactNode } from 'react'

type Props = {
  trigger?: ReactNode
}

export function ReadingSettingsDialog({ trigger }: Props) {
  const {
    fontFamily,
    fontSize,
    lineHeight,
    contentWidth,
    paragraphIndent,
    letterSpacing,
    paragraphBlock,
    setFontFamily,
    setFontSize,
    setLineHeight,
    setContentWidth,
    setParagraphIndent,
    setLetterSpacing,
    setParagraphBlock,
    reset,
  } = useReadingSettingsStore()

  const fontEntries = Object.entries(READING_FONTS) as [
    ReadingFontPreset,
    { label: string; family: string },
  ][]

  return (
    <Dialog>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 shrink-0 rounded-md"
            title="Настройки отображения текста"
            aria-label="Настройки отображения текста"
          >
            <Gear weight="bold" className="size-4" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Настройки отображения текста</DialogTitle>
          <DialogDescription>
            Настройте шрифт, размер и отступы для удобного чтения и
            редактирования статей
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="border-border hover:bg-accent/50 flex w-full items-center justify-between rounded-md border p-2.5 transition-colors"
              >
                <span className="text-sm font-medium">Шрифт текста</span>
                <span className="text-muted-foreground text-sm">
                  {READING_FONTS[fontFamily].label}
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56">
              {fontEntries.map(([id, meta]) => (
                <DropdownMenuItem
                  key={id}
                  className="flex cursor-pointer items-center justify-between"
                  onClick={() => setFontFamily(id)}
                >
                  <span style={{ fontFamily: meta.family }}>{meta.label}</span>
                  {fontFamily === id && (
                    <span className="text-primary text-xs">✓</span>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="space-y-2">
            <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
              <span>Размер шрифта</span>
              <span>{fontSize}px</span>
            </div>
            <Slider
              value={[fontSize]}
              min={12}
              max={28}
              step={1}
              onValueChange={([v]) => v !== undefined && setFontSize(v)}
            />
          </div>

          <div className="space-y-2">
            <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
              <span>Межстрочный интервал</span>
              <span>{lineHeight.toFixed(1)}</span>
            </div>
            <Slider
              value={[lineHeight]}
              min={1}
              max={2.5}
              step={0.1}
              onValueChange={([v]) =>
                v !== undefined && setLineHeight(Number(v.toFixed(1)))
              }
            />
          </div>

          <div className="space-y-2">
            <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
              <span>Ширина контента</span>
              <span>{contentWidth}%</span>
            </div>
            <Slider
              value={[contentWidth]}
              min={50}
              max={100}
              step={5}
              onValueChange={([v]) => v !== undefined && setContentWidth(v)}
            />
          </div>

          <div className="space-y-2">
            <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
              <span>Красная строка</span>
              <span>{paragraphIndent}px</span>
            </div>
            <Slider
              value={[paragraphIndent]}
              min={0}
              max={48}
              step={2}
              onValueChange={([v]) => v !== undefined && setParagraphIndent(v)}
            />
          </div>

          <div className="space-y-2">
            <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
              <span>Межбуквенный интервал</span>
              <span>{letterSpacing.toFixed(1)}px</span>
            </div>
            <Slider
              value={[letterSpacing]}
              min={-2}
              max={5}
              step={0.1}
              onValueChange={([v]) =>
                v !== undefined && setLetterSpacing(Number(v.toFixed(1)))
              }
            />
          </div>

          <div className="space-y-2">
            <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
              <span>Отступ между абзацами</span>
              <span>{paragraphBlock}px</span>
            </div>
            <Slider
              value={[paragraphBlock]}
              min={0}
              max={30}
              step={1}
              onValueChange={([v]) => v !== undefined && setParagraphBlock(v)}
            />
          </div>
        </div>

        <DialogFooter className="flex items-center justify-between sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={reset}
          >
            <ArrowCounterClockwise className="size-3.5" />
            Сбросить
          </Button>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Закрыть
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
