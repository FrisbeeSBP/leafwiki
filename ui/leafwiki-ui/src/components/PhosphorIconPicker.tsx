import { SafeSvg } from '@/components/SafeSvg'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useIconPack } from '@/lib/iconPack'
import { PAGE_COLOR_PRESETS, resolvePageColor } from '@/lib/pageColors'
import { cn } from '@/lib/utils'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { Smiley } from '@phosphor-icons/react/dist/csr/Smiley'
import { X } from '@phosphor-icons/react/dist/csr/X'
import { useMemo, useState, type ReactNode } from 'react'

type Props = {
  value?: string
  color?: string
  showColorPicker?: boolean
  clearable?: boolean
  placeholder?: string
  align?: 'start' | 'center' | 'end'
  onSelect: (iconName: string, color?: string) => void
  onColorChange?: (color: string) => void
  trigger?: ReactNode
}

export function PhosphorIconPicker({
  value = '',
  color = '',
  showColorPicker = false,
  clearable = true,
  placeholder = 'Иконка',
  align = 'start',
  onSelect,
  onColorChange,
  trigger,
}: Props) {
  const { iconPack, loadingIcons, getIconSvg } = useIconPack()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const cleanValue = value.replace(/^\$|\$$/g, '')
  const selectedSvg = useMemo(
    () => (iconPack.length >= 0 ? getIconSvg(cleanValue) : null),
    [cleanValue, getIconSvg, iconPack],
  )
  const resolvedColor = resolvePageColor(color)

  const filteredIcons = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = q
      ? iconPack.filter((i) => i.name.toLowerCase().includes(q))
      : iconPack
    return list.slice(0, 120)
  }, [iconPack, search])

  const pickIcon = (name: string) => {
    onSelect(name, color)
    if (!showColorPicker) {
      setOpen(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-xs font-normal"
          >
            {selectedSvg ? (
              <span
                className="inline-flex size-4 shrink-0 items-center"
                style={{ color: resolvedColor }}
              >
                <SafeSvg
                  svg={selectedSvg}
                  className="inline-flex size-4 items-center [&>svg]:size-full"
                />
              </span>
            ) : (
              <Smiley className="text-muted-foreground size-4 shrink-0" />
            )}
            <span className="max-w-[110px] truncate">
              {cleanValue || placeholder}
            </span>
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align={align} className="w-80 space-y-2.5 p-2.5">
        <div className="flex items-center gap-1">
          <div className="relative flex-1">
            <MagnifyingGlass className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск иконки..."
              className="h-8 pr-7 pl-8 text-xs"
              autoFocus
            />
            {search && (
              <button
                type="button"
                aria-label="Очистить поиск"
                className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer"
                onClick={() => setSearch('')}
              >
                <X className="size-3" />
              </button>
            )}
          </div>
          {clearable && (cleanValue || color) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive h-8 shrink-0 px-2 text-xs"
              onClick={() => {
                onSelect('', '')
                onColorChange?.('')
                setOpen(false)
              }}
            >
              Сброс
            </Button>
          )}
        </div>

        {showColorPicker && (
          <div className="border-border/60 flex items-center justify-between gap-1.5 border-b pb-2">
            <span className="text-muted-foreground text-[11px] font-medium">
              Цвет
            </span>
            <div className="flex items-center gap-1.5">
              {PAGE_COLOR_PRESETS.map((preset) => {
                const active = (color || '') === preset.id
                return (
                  <button
                    key={preset.id || 'default'}
                    type="button"
                    title={preset.label}
                    aria-label={preset.label}
                    className={cn(
                      'flex size-5 items-center justify-center rounded-full border transition-transform hover:scale-110',
                      active
                        ? 'ring-primary ring-2 ring-offset-1'
                        : 'border-border/80',
                    )}
                    style={{
                      backgroundColor:
                        preset.id === '' ? 'transparent' : preset.cssColor,
                    }}
                    onClick={() => {
                      onColorChange?.(preset.id)
                      if (cleanValue) {
                        onSelect(cleanValue, preset.id)
                      }
                    }}
                  >
                    {preset.id === '' && (
                      <span className="bg-muted-foreground/40 block size-2 rounded-full" />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {loadingIcons && iconPack.length === 0 ? (
          <div className="text-muted-foreground py-8 text-center text-xs">
            Загрузка иконок...
          </div>
        ) : filteredIcons.length === 0 ? (
          <div className="text-muted-foreground py-8 text-center text-xs">
            Ничего не найдено
          </div>
        ) : (
          <div className="grid max-h-60 grid-cols-7 gap-1 overflow-y-auto pr-0.5">
            {filteredIcons.map((icon) => {
              const isSelected = cleanValue === icon.name
              return (
                <button
                  key={icon.name}
                  type="button"
                  title={`$${icon.name}$`}
                  className={cn(
                    'hover:bg-primary/10 hover:border-primary/40 hover:text-primary flex size-9 cursor-pointer items-center justify-center rounded-md border border-transparent transition-colors',
                    isSelected &&
                      'bg-primary/15 border-primary/50 text-primary',
                  )}
                  style={
                    isSelected && resolvedColor
                      ? { color: resolvedColor }
                      : undefined
                  }
                  onClick={() => pickIcon(icon.name)}
                >
                  <SafeSvg
                    svg={icon.svg}
                    className="inline-flex size-6 items-center [&>svg]:size-full"
                  />
                </button>
              )
            })}
          </div>
        )}

        <div className="border-border/50 text-muted-foreground flex items-center justify-between border-t px-2 pt-2 text-[10px] tabular-nums">
          <span>Всего: {iconPack.length}</span>
          {iconPack.length > 120 && !search && (
            <span>Показаны первые 120</span>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
