import MarkdownIt from 'markdown-it'

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: false,
  breaks: false,
})

const TASK_ITEM_RE = /^\[([ xX])\]\s+/

// Convert GFM task list items (`- [ ] ...` / `- [x] ...`) into TipTap's
// `<ul data-type="taskList"><li data-type="taskItem" data-checked="...">` HTML.
md.core.ruler.after('inline', 'tiptap_task_lists', (state) => {
  const tokens = state.tokens
  const listStack: { openIdx: number; hasTaskItem: boolean }[] = []

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok.type === 'bullet_list_open') {
      listStack.push({ openIdx: i, hasTaskItem: false })
      continue
    }
    if (tok.type === 'bullet_list_close') {
      const top = listStack.pop()
      if (top?.hasTaskItem) {
        tokens[top.openIdx].attrSet('data-type', 'taskList')
      }
      continue
    }
    if (tok.type === 'list_item_open' && listStack.length > 0) {
      // Pattern: list_item_open -> paragraph_open -> inline
      const pOpen = tokens[i + 1]
      const inline = tokens[i + 2]
      if (
        pOpen?.type === 'paragraph_open' &&
        inline?.type === 'inline' &&
        inline.children &&
        inline.children.length > 0 &&
        inline.children[0].type === 'text'
      ) {
        const match = TASK_ITEM_RE.exec(inline.children[0].content)
        if (match) {
          const checked = match[1].toLowerCase() === 'x'
          inline.children[0].content = inline.children[0].content.slice(
            match[0].length,
          )
          inline.content = inline.content.replace(TASK_ITEM_RE, '')
          tok.attrSet('data-type', 'taskItem')
          tok.attrSet('data-checked', checked ? 'true' : 'false')
          listStack[listStack.length - 1].hasTaskItem = true
        }
      }
    }
  }
})

const ICON_TOKEN_RE = /\$([a-zA-Z0-9_:-]+)\$/g
const CODE_SEGMENT_RE = /(```[\s\S]*?```|`[^`\n]*`)/g

/**
 * Converts stored GFM Markdown into clean HTML suitable for TipTap's ProseMirror
 * document model, preserving `$icon-name$` tokens outside code blocks as
 * `<span data-phosphor-icon="icon-name"></span>` inline atom nodes.
 */
export function markdownToEditorHtml(markdown: string): string {
  if (!markdown || markdown.trim() === '') return ''

  const withIconPlaceholders = markdown
    .split(CODE_SEGMENT_RE)
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment
      return segment.replace(ICON_TOKEN_RE, (_m, key: string) => {
        const clean = key.replace(/^ph:/, '')
        return `<span data-phosphor-icon="${clean}"></span>`
      })
    })
    .join('')

  return md.render(withIconPlaceholders)
}
