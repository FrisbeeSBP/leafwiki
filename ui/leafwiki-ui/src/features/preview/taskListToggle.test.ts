import { describe, expect, it } from 'vitest'
import { toggleMarkdownTaskCheckbox } from './taskListToggle'

describe('toggleMarkdownTaskCheckbox', () => {
  it('toggles the target checkbox and preserves other lines', () => {
    const src = '# Заголовок\n\n- [ ] Первая\n- [x] Вторая\n  - [ ] Вложенная\n'
    const res1 = toggleMarkdownTaskCheckbox(src, 0, true)
    expect(res1).toBe(
      '# Заголовок\n\n- [x] Первая\n- [x] Вторая\n  - [ ] Вложенная\n',
    )

    const res2 = toggleMarkdownTaskCheckbox(res1, 1, false)
    expect(res2).toBe(
      '# Заголовок\n\n- [x] Первая\n- [ ] Вторая\n  - [ ] Вложенная\n',
    )
  })

  it('ignores task syntax inside fenced code blocks', () => {
    const src = [
      '```markdown',
      '- [ ] Внутри кода',
      '```',
      '',
      '- [ ] Реальная задача',
    ].join('\n')

    const res = toggleMarkdownTaskCheckbox(src, 0, true)
    expect(res).toBe(
      [
        '```markdown',
        '- [ ] Внутри кода',
        '```',
        '',
        '- [x] Реальная задача',
      ].join('\n'),
    )
  })
})
