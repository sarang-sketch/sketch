import { describe, expect, it } from 'vitest'
import { DEFAULT_BOTS, MAX_BOT_INSTRUCTIONS, MAX_BOT_PROFILES, botThreadHistory, implementationBrief, normalizeProfiles, normalizeSessions, sameWorkspace, teamHistory } from './catalog'

const session = { id: 'team-1', root: 'C:/work/app', goal: 'Plan an accessible checkout', createdAt: '2026-11-21T00:00:00Z', summary: 'Agree on the API before implementation.', ok: true, cancelled: false, bots: [{ id: 'frontend', name: 'Frontend', role: 'Interface engineer', status: 'done', text: 'Use a native form.' }], messages: [{ id: 'm1', from: 'frontend', to: 'team', round: 1, text: 'Which API handles checkout?' }] }

describe('bot profiles', () => {
  it('keeps four useful defaults when local storage is empty or malformed', () => {
    expect(normalizeProfiles(null)).toEqual(DEFAULT_BOTS)
    expect(normalizeProfiles([null, {}, { id: 'bad', name: ' ', role: 'x', instructions: 'x' }])).toEqual(DEFAULT_BOTS)
  })
  it('allows built-in customization and caps custom instructions and profiles', () => {
    const profiles = normalizeProfiles([{ ...DEFAULT_BOTS[0], name: 'Pixel', instructions: 'Read the design guidelines.' }, ...Array.from({ length: 30 }, (_, i) => ({ id: 'custom-' + i, name: 'Bot ' + i, role: 'Reviewer', instructions: 'x'.repeat(9_000) }))])
    expect(profiles[0]?.name).toBe('Pixel')
    expect(profiles).toHaveLength(MAX_BOT_PROFILES)
    expect(profiles.find((bot) => bot.id === 'custom-0')?.instructions).toHaveLength(MAX_BOT_INSTRUCTIONS)
  })
})
describe('saved bot sessions', () => {
  it('validates storage and keeps project scope distinct, including Windows case', () => {
    const saved = normalizeSessions([session, session, { ...session, id: 'broken', createdAt: '?' }, null])
    expect(saved).toHaveLength(1)
    expect(sameWorkspace('c:/WORK/app', saved[0]!.root)).toBe(true)
    expect(sameWorkspace('C:/work', saved[0]!.root)).toBe(false)
    expect(sameWorkspace('C:/work/another', saved[0]!.root)).toBe(false)
  })
  it('hands off actual findings and bounds shared follow-up context', () => {
    const [saved] = normalizeSessions([{ ...session, summary: 'x'.repeat(40_000) }])
    expect(saved).toBeDefined()
    const history = teamHistory(saved!)
    expect(history).toHaveLength(2)
    expect(history[1]!.content.length).toBeLessThanOrEqual(24_000)
    expect(implementationBrief(normalizeSessions([session])[0]!)).toContain('Frontend (done):\nUse a native form.')
    expect(teamHistory(null)).toEqual([])
  })

  it('refuses a mixed lane record and bounds valid private histories', () => {
    const privateSession = { ...session, id: 'swarm-test-frontend', kind: 'swarm', swarmId: 'swarm-test', laneId: 'frontend',
      history: Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(24_000) })) }
    const [saved] = normalizeSessions([privateSession])
    expect(saved).toBeDefined()
    expect(saved?.history?.reduce((sum, turn) => sum + turn.content.length, 0)).toBeLessThanOrEqual(48_000)
    expect(botThreadHistory(saved!)).not.toHaveLength(0)
    expect(teamHistory(saved!)).toEqual([])
    expect(normalizeSessions([{ ...privateSession, laneId: 'backend' }])).toEqual([])
    expect(normalizeSessions([{ ...privateSession, bots: [...session.bots, { ...session.bots[0], id: 'backend' }] }])).toEqual([])
    expect(normalizeProfiles([{ id: 'team', name: 'Invalid ID', role: 'Bot', instructions: 'Test' }])).toEqual(DEFAULT_BOTS)
  })
})
