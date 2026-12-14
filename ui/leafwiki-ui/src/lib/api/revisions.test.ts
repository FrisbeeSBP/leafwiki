import { describe, expect, it } from 'vitest'
import {
  buildRevisionPermalinkPath,
  extractRevisionSemver,
} from './revisions'

describe('revisions helpers', () => {
  it('extractRevisionSemver normalizes valid semver values', () => {
    expect(extractRevisionSemver({ properties: { version: '1.2.0' } })).toBe(
      'v1.2.0',
    )
    expect(extractRevisionSemver({ properties: { version: 'v2.0.1-rc.1' } })).toBe(
      'v2.0.1-rc.1',
    )
    expect(extractRevisionSemver({ properties: { version: '  3.4.5+build.7 ' } })).toBe(
      'v3.4.5+build.7',
    )
  })

  it('extractRevisionSemver ignores empty or non-semver values', () => {
    expect(extractRevisionSemver(null)).toBeNull()
    expect(extractRevisionSemver({ properties: {} })).toBeNull()
    expect(extractRevisionSemver({ properties: { version: 'draft' } })).toBeNull()
    expect(extractRevisionSemver({ properties: { version: '1.2' } })).toBeNull()
  })

  it('buildRevisionPermalinkPath builds /p/<doc-id>/<rev-id>', () => {
    expect(buildRevisionPermalinkPath('doc-123', 'rev-456')).toBe(
      '/p/doc-123/rev-456',
    )
  })
})
