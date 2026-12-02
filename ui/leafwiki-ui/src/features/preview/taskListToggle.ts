const FENCE_RE = /^(\s*)(`{3,}|~{3,})/
const TASK_ITEM_LINE_RE = /^(\s*(?:[-*+]|\d+\.)\s+\[)([ xX])(\](?:\s|$).*)$/

/**
 * Toggles the N-th (0-based) GFM task list checkbox outside fenced code blocks
 * in a Markdown string, returning the updated Markdown.
 */
export function toggleMarkdownTaskCheckbox(
  markdown: string,
  targetIndex: number,
  checked: boolean,
): string {
  if (targetIndex < 0 || !markdown) return markdown

  const lines = markdown.split(/\r?\n/)
  let fenceChar: string | null = null
  let fenceLen = 0
  let currentIndex = 0
  let changed = false

  const nextLines = lines.map((line) => {
    const fenceMatch = FENCE_RE.exec(line)
    if (fenceMatch) {
      const marker = fenceMatch[2]
      if (fenceChar === null) {
        fenceChar = marker[0]
        fenceLen = marker.length
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        fenceChar = null
        fenceLen = 0
      }
      return line
    }

    if (fenceChar !== null) {
      return line
    }

    const taskMatch = TASK_ITEM_LINE_RE.exec(line)
    if (!taskMatch) {
      return line
    }

    if (currentIndex === targetIndex) {
      currentIndex += 1
      changed = true
      return `${taskMatch[1]}${checked ? 'x' : ' '}${taskMatch[3]}`
    }

    currentIndex += 1
    return line
  })

  if (!changed) return markdown
  const lineBreak = markdown.includes('\r\n') ? '\r\n' : '\n'
  return nextLines.join(lineBreak)
}
