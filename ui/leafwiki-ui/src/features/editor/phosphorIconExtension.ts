import { mountSafeSvg } from '@/components/SafeSvg'
import { getIconSvg } from '@/lib/iconPack'
import { mergeAttributes, Node, nodeInputRule } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    phosphorIcon: {
      insertPhosphorIcon: (name: string) => ReturnType
    }
  }
}

export const PhosphorIconNode = Node.create({
  name: 'phosphorIcon',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      name: {
        default: 'sparkle',
        parseHTML: (el) =>
          (el as HTMLElement).getAttribute('data-phosphor-icon') || 'sparkle',
        renderHTML: (attrs) => ({
          'data-phosphor-icon': attrs.name,
        }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-phosphor-icon]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        class: 'inline-phosphor-icon',
        contenteditable: 'false',
      }),
    ]
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span')
      const name = String(node.attrs.name || '')
      dom.setAttribute('data-phosphor-icon', name)
      dom.className = 'inline-phosphor-icon'
      dom.contentEditable = 'false'
      dom.title = `$${name}$`
      const svg = getIconSvg(name)
      if (!svg || !mountSafeSvg(dom, svg)) {
        dom.textContent = `$${name}$`
      }
      return { dom }
    }
  },

  addCommands() {
    return {
      insertPhosphorIcon:
        (name: string) =>
        ({ commands }) => {
          const clean = name.trim().replace(/^\$|\$$/g, '')
          if (!clean) return false
          return commands.insertContent({
            type: this.name,
            attrs: { name: clean },
          })
        },
    }
  },

  addInputRules() {
    return [
      nodeInputRule({
        find: /\$([a-zA-Z0-9_-]+)\$$/,
        type: this.type,
        getAttributes: (match) => ({ name: match[1] }),
      }),
    ]
  },
})
