import DOMPurify from 'dompurify'
import { useEffect, useState } from 'react'

export interface PhosphorIconItem {
  name: string
  svg: string
}

const LEGACY_ICON_ALIASES: Record<string, string> = {
  app: 'devices',
  back: 'arrow-left',
  box: 'package',
  buy: 'shopping-bag',
  calendar: 'calendar-blank',
  card: 'credit-card',
  chart: 'chart-bar',
  'check-circle': 'seal-check',
  clock: 'clock-countdown',
  command: 'faders-horizontal',
  congratulations: 'trophy',
  cross: 'x-circle',
  device: 'device-mobile',
  eye: 'binoculars',
  hello: 'smiley',
  label: 'tag',
  'label-close': 'tag',
  lock: 'lock-simple',
  minus: 'minus-circle',
  news: 'megaphone',
  notification: 'bell',
  plus: 'plus-circle',
  'referral-icon': 'users',
  sad: 'smiley-sad',
  speaker: 'megaphone',
  stars: 'sparkle',
  support: 'wrench',
  'top-money': 'wallet',
  warning: 'warning-circle',
  warining: 'warning-circle',
  write: 'note-pencil',
  x: 'x-circle',
}

const SAME_ORIGIN_ICON_PACK_URL = '/api/icon-pack'
const FALLBACK_CDN_URL =
  'https://app.frisbeesbp.ru/api/files/8350c313-a84e-4eb9-be75-149496c1c73d/download/phosphor-icons.json'

let cachedIcons: PhosphorIconItem[] = []
let iconLookup = new Map<string, string>()
let loading = false
let fetchPromise: Promise<PhosphorIconItem[]> | null = null
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((fn) => fn())
}

function sanitizeSvg(rawSvg: string): string {
  return DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
  }).trim()
}

function normalizeRawItems(data: unknown): PhosphorIconItem[] {
  if (!Array.isArray(data)) return []
  return data
    .map((item: Record<string, unknown>) => ({
      name: String(item?.name || '')
        .replace(/^ph:/, '')
        .trim(),
      svg: sanitizeSvg(String(item?.svg || '')),
    }))
    .filter((x) => Boolean(x.name && x.svg))
}

export async function ensureIconPackLoaded(
  force = false,
): Promise<PhosphorIconItem[]> {
  if (!force && cachedIcons.length > 0) return cachedIcons
  if (!force && fetchPromise) return fetchPromise

  fetchPromise = (async () => {
    loading = true
    notify()
    const envUrl = import.meta.env.VITE_ICON_PACK_URL as string | undefined
    const urls = [envUrl, SAME_ORIGIN_ICON_PACK_URL, FALLBACK_CDN_URL].filter(
      Boolean,
    ) as string[]
    try {
      for (const url of urls) {
        try {
          const res = await fetch(url)
          if (!res.ok) continue
          const data = await res.json()
          const normalized = normalizeRawItems(data)
          if (normalized.length > 0) {
            cachedIcons = normalized
            iconLookup = new Map(normalized.map((item) => [item.name, item.svg]))
            return normalized
          }
        } catch {
          // try next url
        }
      }
      return cachedIcons
    } finally {
      loading = false
      fetchPromise = null
      notify()
    }
  })()

  return fetchPromise
}

export function getIconSvg(rawIcon: string | null | undefined): string | null {
  if (!rawIcon) return null
  const clean = String(rawIcon)
    .trim()
    .replace(/^\$|\$$/g, '')
    .replace(/^ph:/, '')
  if (!clean) return null
  if (iconLookup.has(clean)) return iconLookup.get(clean) || null
  const alias = LEGACY_ICON_ALIASES[clean]
  if (alias && iconLookup.has(alias)) return iconLookup.get(alias) || null
  return null
}

export function getIconPackSnapshot(): PhosphorIconItem[] {
  return cachedIcons
}

export function useIconPack() {
  const [, setTick] = useState(0)

  useEffect(() => {
    const onUpdate = () => setTick((n) => n + 1)
    listeners.add(onUpdate)
    void ensureIconPackLoaded()
    return () => {
      listeners.delete(onUpdate)
    }
  }, [])

  return {
    iconPack: cachedIcons,
    loadingIcons: loading,
    ensureLoaded: ensureIconPackLoaded,
    getIconSvg,
  }
}
