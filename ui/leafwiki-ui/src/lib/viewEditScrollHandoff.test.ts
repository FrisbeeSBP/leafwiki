import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyViewerScrollAnchor,
  captureViewerScrollAnchor,
  consumeViewerScrollAnchor,
} from './viewEditScrollHandoff'

describe('viewEditScrollHandoff', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    sessionStorage.clear()
  })

  it('captures, consumes once, and applies heading anchor scroll position', () => {
    const container = document.createElement('div')
    container.id = 'scroll-container'
    Object.defineProperty(container, 'scrollHeight', { value: 2000, configurable: true })
    Object.defineProperty(container, 'clientHeight', { value: 500, configurable: true })
    container.scrollTop = 750
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 500,
      x: 0,
      y: 100,
      toJSON: () => {},
    })

    const article = document.createElement('article')
    article.className = 'page-viewer__content'
    const h1 = document.createElement('h1')
    h1.textContent = 'Intro'
    vi.spyOn(h1, 'getBoundingClientRect').mockReturnValue({
      top: -400,
      left: 0,
      right: 800,
      bottom: -360,
      width: 800,
      height: 40,
      x: 0,
      y: -400,
      toJSON: () => {},
    })
    const h2 = document.createElement('h2')
    h2.textContent = 'Target Section'
    vi.spyOn(h2, 'getBoundingClientRect').mockReturnValue({
      top: 120,
      left: 0,
      right: 800,
      bottom: 150,
      width: 800,
      height: 30,
      x: 0,
      y: 120,
      toJSON: () => {},
    })
    article.append(h1, h2)
    container.appendChild(article)
    document.body.appendChild(container)

    const anchor = captureViewerScrollAnchor('/guides/setup/')
    expect(anchor).not.toBeNull()
    expect(anchor?.headingIndex).toBe(1)
    expect(anchor?.headingText).toBe('target section')
    expect(anchor?.headingOffsetPx).toBe(20)
    expect(anchor?.scrollRatio).toBeCloseTo(0.5, 4)

    const consumed = consumeViewerScrollAnchor('guides/setup')
    expect(consumed).toEqual(anchor)
    expect(consumeViewerScrollAnchor('guides/setup')).toBeNull()

    const editorScroll = document.createElement('div')
    Object.defineProperty(editorScroll, 'scrollHeight', { value: 2400, configurable: true })
    Object.defineProperty(editorScroll, 'clientHeight', { value: 600, configurable: true })
    editorScroll.scrollTop = 0
    vi.spyOn(editorScroll, 'getBoundingClientRect').mockReturnValue({
      top: 80,
      left: 0,
      right: 800,
      bottom: 680,
      width: 800,
      height: 600,
      x: 0,
      y: 80,
      toJSON: () => {},
    })
    const eh1 = document.createElement('h1')
    eh1.textContent = 'Intro'
    const eh2 = document.createElement('h2')
    eh2.textContent = 'Target Section'
    vi.spyOn(eh2, 'getBoundingClientRect').mockReturnValue({
      top: 1080,
      left: 0,
      right: 800,
      bottom: 1110,
      width: 800,
      height: 30,
      x: 0,
      y: 1080,
      toJSON: () => {},
    })
    editorScroll.append(eh1, eh2)
    const scrollTo = vi.fn()
    editorScroll.scrollTo = scrollTo

    applyViewerScrollAnchor(editorScroll, anchor!)
    expect(scrollTo).toHaveBeenCalledWith({ top: 980, behavior: 'auto' })
  })

  it('falls back to scrollRatio when no heading matches', () => {
    const editorScroll = document.createElement('div')
    Object.defineProperty(editorScroll, 'scrollHeight', { value: 1500, configurable: true })
    Object.defineProperty(editorScroll, 'clientHeight', { value: 500, configurable: true })
    const scrollTo = vi.fn()
    editorScroll.scrollTo = scrollTo

    applyViewerScrollAnchor(editorScroll, {
      path: 'plain',
      scrollTop: 400,
      scrollRatio: 0.4,
      headingIndex: null,
      headingText: null,
      headingOffsetPx: 0,
    })

    expect(scrollTo).toHaveBeenCalledWith({ top: 400, behavior: 'auto' })
  })
})
