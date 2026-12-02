import { getIconSvg } from '@/lib/iconPack'
import { visit } from 'unist-util-visit'

type HastNode = {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

const ICON_RE = /\$([a-zA-Z0-9_:-]+)\$/g

/**
 * Rehype plugin running after rehypeSanitize that turns `$icon-name$` tokens
 * in text nodes (outside <code>/<pre>) into inline Phosphor SVG elements.
 */
export function rehypePhosphorIcons() {
  return (tree: HastNode) => {
    visit(
      tree as Parameters<typeof visit>[0],
      'text',
      (
        node: unknown,
        index: number | undefined,
        parent: unknown,
      ) => {
        const textNode = node as HastNode
        const parentNode = parent as HastNode | undefined
        if (
          !parentNode ||
          !Array.isArray(parentNode.children) ||
          index === undefined ||
          !textNode.value ||
          !textNode.value.includes('$')
        ) {
          return
        }
        if (
          parentNode.tagName === 'code' ||
          parentNode.tagName === 'pre' ||
          parentNode.tagName === 'script' ||
          parentNode.tagName === 'style'
        ) {
          return
        }

        const value = textNode.value
        let lastIndex = 0
        let match: RegExpExecArray | null
        const replacement: HastNode[] = []
        ICON_RE.lastIndex = 0

        while ((match = ICON_RE.exec(value)) !== null) {
          const [full, rawKey] = match
          const clean = rawKey.replace(/^ph:/, '')

          if (match.index > lastIndex) {
            replacement.push({
              type: 'text',
              value: value.slice(lastIndex, match.index),
            })
          }

          if (clean === 'currency-rub' || clean === 'money') {
            replacement.push({ type: 'text', value: '₽' })
          } else {
            const svg = getIconSvg(clean)
            if (svg) {
              replacement.push({
                type: 'element',
                tagName: 'span',
                properties: {
                  className: ['inline-phosphor-icon'],
                  'data-phosphor-icon': clean,
                  'aria-hidden': 'true',
                },
                children: [{ type: 'raw', value: svg }],
              })
            } else {
              replacement.push({ type: 'text', value: full })
            }
          }

          lastIndex = match.index + full.length
        }

        if (replacement.length === 0) return

        if (lastIndex < value.length) {
          replacement.push({ type: 'text', value: value.slice(lastIndex) })
        }

        parentNode.children.splice(index, 1, ...replacement)
      },
    )
  }
}
