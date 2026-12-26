import { describe, expect, it } from 'vitest'
import { extractTocEntries } from './extractTocEntries'

describe('extractTocEntries', () => {
  it('unescapes markdown backslash escapes and HTML entities in headings', () => {
    const markdown = [
      '## 1\\. Первый пункт',
      '### foo\\_bar &amp; baz',
      '## \\[Важно\\] \\*тест\\*',
      '### &lt;config&gt; &quot;prod&quot; &#39;ok&#39;',
    ].join('\n')

    const entries = extractTocEntries(markdown)
    expect(entries.map((entry) => entry.text)).toEqual([
      '1. Первый пункт',
      'foo_bar & baz',
      '[Важно] *тест*',
      '<config> "prod" \'ok\'',
    ])
    expect(entries[0].id).toBe('1-первыи-пункт')
    expect(entries[1].id).toBe('foobar-baz')
  })
})
