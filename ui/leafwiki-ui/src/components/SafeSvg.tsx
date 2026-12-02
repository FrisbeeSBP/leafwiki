import { createElement, useMemo, type ReactNode } from 'react'

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'defs',
  'clippath',
  'lineargradient',
  'radialgradient',
  'stop',
])

const ATTR_MAP: Record<string, string> = {
  class: 'className',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-miterlimit': 'strokeMiterlimit',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset',
  'stroke-opacity': 'strokeOpacity',
  'fill-opacity': 'fillOpacity',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  viewbox: 'viewBox',
  preserveaspectratio: 'preserveAspectRatio',
}

function parseSvgElement(svgString: string): SVGElement | null {
  if (!svgString || typeof DOMParser === 'undefined') return null
  const doc = new DOMParser().parseFromString(svgString, 'image/svg+xml')
  const svg = doc.documentElement
  if (!svg || svg.tagName.toLowerCase() !== 'svg') return null
  return svg as unknown as SVGElement
}

function domNodeToReact(el: Element, key: number): ReactNode {
  const tag = el.tagName.toLowerCase()
  if (!ALLOWED_SVG_TAGS.has(tag)) return null

  const props: Record<string, unknown> = { key }
  for (const attr of Array.from(el.attributes)) {
    const lower = attr.name.toLowerCase()
    if (lower.startsWith('on') || lower === 'href' || lower === 'xlink:href') {
      continue
    }
    const reactName = ATTR_MAP[lower] || attr.name
    props[reactName] = attr.value
  }

  const children = Array.from(el.children)
    .map((child, idx) => domNodeToReact(child, idx))
    .filter(Boolean)

  return createElement(tag, props, children.length > 0 ? children : undefined)
}

export function mountSafeSvg(container: HTMLElement, svgString: string): boolean {
  const svgEl = parseSvgElement(svgString)
  if (!svgEl) return false
  const imported = document.importNode(svgEl, true)
  container.replaceChildren(imported)
  return true
}

export function SafeSvg({
  svg,
  className,
}: {
  svg: string
  className?: string
}) {
  const element = useMemo(() => {
    const svgEl = parseSvgElement(svg)
    if (!svgEl) return null
    return domNodeToReact(svgEl, 0)
  }, [svg])

  if (!element) return null
  return <span className={className}>{element}</span>
}
