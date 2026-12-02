import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from './htmlToMarkdown'
import { markdownToEditorHtml } from './markdownBridge'

describe('markdownBridge & htmlToMarkdown round-trip', () => {
  it('preserves custom Phosphor icons outside code spans', () => {
    const src = 'Привет $sparkle$ и `$keep-raw$`!'
    const html = markdownToEditorHtml(src)
    expect(html).toContain('data-phosphor-icon="sparkle"')
    expect(html).toContain('<code>$keep-raw$</code>')

    const roundTrip = htmlToMarkdown(html)
    expect(roundTrip).toContain('$sparkle$')
    expect(roundTrip).toContain('`$keep-raw$`')
  })

  it('converts headings, bold, links, and lists cleanly', () => {
    const src = '## Заголовок\n\nТекст **жирный** и [ссылка](https://frisbeesbp.ru).'
    const html = markdownToEditorHtml(src)
    const md = htmlToMarkdown(html)
    expect(md).toContain('## Заголовок')
    expect(md).toContain('**жирный**')
    expect(md).toContain('[ссылка](https://frisbeesbp.ru)')
  })

  it('round-trips GFM task lists to/from TipTap taskList HTML', () => {
    const src = '- [ ] Невыполнено\n- [x] Готово'
    const html = markdownToEditorHtml(src)
    expect(html).toContain('data-type="taskList"')
    expect(html).toContain('data-type="taskItem" data-checked="false"')
    expect(html).toContain('data-type="taskItem" data-checked="true"')

    const backFromBridge = htmlToMarkdown(html)
    expect(backFromBridge).toContain('- [ ] Невыполнено')
    expect(backFromBridge).toContain('- [x] Готово')

    // Also test TipTap's rendered DOM structure with <label><input></label><div><p>
    const tiptapHtml =
      '<ul data-type="taskList">' +
      '<li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Задача 1</p></div></li>' +
      '<li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Задача 2</p></div></li>' +
      '</ul>'
    const backFromTipTap = htmlToMarkdown(tiptapHtml)
    expect(backFromTipTap).toBe('- [ ] Задача 1\n- [x] Задача 2')
  })
})
