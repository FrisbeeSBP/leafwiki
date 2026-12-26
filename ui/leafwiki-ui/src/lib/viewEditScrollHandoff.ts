export type ViewScrollAnchor = {
  path: string
  scrollTop: number
  scrollRatio: number
  headingIndex: number | null
  headingText: string | null
  headingOffsetPx: number
}

const DEFAULT_SCROLL_CONTAINER_ID = 'scroll-container'
const STORAGE_PREFIX = 'leafwiki:view-edit-scroll:'
const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6'

function normalizePath(path: string): string {
  return (path || '').replace(/^\/+|\/+$/g, '')
}

function normalizeHeadingText(text: string): string {
  return (text || '').replace(/\s+/g, ' ').trim().toLowerCase()
}

function isValidAnchor(value: unknown): value is ViewScrollAnchor {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.path === 'string' &&
    typeof candidate.scrollTop === 'number' &&
    typeof candidate.scrollRatio === 'number' &&
    typeof candidate.headingOffsetPx === 'number'
  )
}

export function captureViewerScrollAnchor(
  path: string,
  containerId: string = DEFAULT_SCROLL_CONTAINER_ID,
): ViewScrollAnchor | null {
  if (typeof document === 'undefined') return null
  const container = document.getElementById(containerId)
  if (!container) return null

  const normalizedPath = normalizePath(path)
  const scrollTop = container.scrollTop
  const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight)
  const scrollRatio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0

  const articleRoot = container.querySelector('article.page-viewer__content')
  const headings = Array.from(
    (articleRoot ?? container).querySelectorAll(HEADING_SELECTOR),
  )
  const containerTop = container.getBoundingClientRect().top

  let headingIndex: number | null = null
  let headingText: string | null = null
  let headingOffsetPx = 0

  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index]
    const relativeTop = heading.getBoundingClientRect().top - containerTop
    if (relativeTop <= 80) {
      headingIndex = index
      headingText = normalizeHeadingText(heading.textContent ?? '')
      headingOffsetPx = Math.round(relativeTop)
    } else {
      break
    }
  }

  const anchor: ViewScrollAnchor = {
    path: normalizedPath,
    scrollTop,
    scrollRatio,
    headingIndex,
    headingText: headingText || null,
    headingOffsetPx,
  }

  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${normalizedPath}`, JSON.stringify(anchor))
  } catch {
    // ignore storage quota errors
  }

  return anchor
}

export function consumeViewerScrollAnchor(
  path: string,
  routeState?: unknown,
): ViewScrollAnchor | null {
  const normalizedPath = normalizePath(path)
  const storageKey = `${STORAGE_PREFIX}${normalizedPath}`

  let anchor: ViewScrollAnchor | null = null
  if (routeState && typeof routeState === 'object') {
    const maybeAnchor = (routeState as { viewScrollAnchor?: unknown }).viewScrollAnchor
    if (isValidAnchor(maybeAnchor) && normalizePath(maybeAnchor.path) === normalizedPath) {
      anchor = maybeAnchor
    }
  }

  try {
    if (!anchor) {
      const raw = sessionStorage.getItem(storageKey)
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (isValidAnchor(parsed) && normalizePath(parsed.path) === normalizedPath) {
          anchor = parsed
        }
      }
    }
    sessionStorage.removeItem(storageKey)
  } catch {
    // ignore storage errors
  }

  return anchor
}

export function applyViewerScrollAnchor(
  scrollEl: HTMLElement,
  anchor: ViewScrollAnchor,
): void {
  const headings = Array.from(scrollEl.querySelectorAll(HEADING_SELECTOR))
  let targetHeading: Element | null = null

  if (anchor.headingIndex !== null && anchor.headingText) {
    const atIndex = headings[anchor.headingIndex]
    if (atIndex && normalizeHeadingText(atIndex.textContent ?? '') === anchor.headingText) {
      targetHeading = atIndex
    }
  }

  if (!targetHeading && anchor.headingText) {
    targetHeading =
      headings.find(
        (heading) => normalizeHeadingText(heading.textContent ?? '') === anchor.headingText,
      ) ?? null
  }

  if (!targetHeading && anchor.headingIndex !== null && headings[anchor.headingIndex]) {
    targetHeading = headings[anchor.headingIndex]
  }

  const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight)
  if (targetHeading) {
    const containerTop = scrollEl.getBoundingClientRect().top
    const headingTopRelative = targetHeading.getBoundingClientRect().top - containerTop + scrollEl.scrollTop
    const targetScrollTop = Math.max(0, Math.min(maxScroll, headingTopRelative - anchor.headingOffsetPx))
    scrollEl.scrollTo({ top: targetScrollTop, behavior: 'auto' })
    return
  }

  const fallbackTop = Math.max(0, Math.min(maxScroll, Math.round(anchor.scrollRatio * maxScroll)))
  scrollEl.scrollTo({ top: fallbackTop, behavior: 'auto' })
}
