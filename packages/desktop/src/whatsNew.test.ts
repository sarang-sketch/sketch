// W9 invariant 6 — What's New lists only real, shipped changes.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { WHATS_NEW } from './whatsNew'

const packages = join(__dirname, '..', '..')

describe("What's New", () => {
  it('has entries, each short and plain', () => {
    expect(WHATS_NEW.length).toBeGreaterThan(0)
    for (const e of WHATS_NEW) {
      expect(e.text.trim().length).toBeGreaterThan(0)
      expect(e.text.length).toBeLessThanOrEqual(120)
    }
  })

  it('every entry cites a shipped implementation file', () => {
    for (const e of WHATS_NEW) {
      expect(e.source).toMatch(/^(desktop|core)\/src\/[\w/-]+\.(tsx?|css)$/)
      expect(existsSync(join(packages, e.source)), `missing source ${e.source}`).toBe(true)
    }
  })

  it('does not claim a split editor (a feature W8 recorded as absent)', () => {
    const joined = WHATS_NEW.map((e) => e.text.toLowerCase()).join(' ')
    expect(joined).not.toMatch(/split editor|split view/)
  })
})
