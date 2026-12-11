import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGame } from './engine.js'

let profile, campaign, progress, storage
const victory = (score = 10, survivalSeconds = 12.5) => ({ status: 'victory', score, survivalSeconds })

beforeEach(async () => {
  vi.resetModules()
  const data = new Map()
  storage = {
    getItem: vi.fn(key => data.get(key) ?? null),
    setItem: vi.fn((key, value) => data.set(key, value)),
    removeItem: vi.fn(key => data.delete(key)),
  }
  vi.stubGlobal('localStorage', storage)
  profile = await import('../../profile.js')
  campaign = await import('./campaign.js')
  progress = await import('./progress.js')
})

afterEach(() => vi.unstubAllGlobals())

describe('C9 Survival campaign', () => {
  it('provides five immutable engine-compatible themed configurations', () => {
    expect(campaign.CAMPAIGN_LEVELS.map(level => level.level)).toEqual([1, 2, 3, 4, 5])
    expect(new Set(campaign.CAMPAIGN_LEVELS.map(level => level.theme)).size).toBe(5)
    for (const level of campaign.CAMPAIGN_LEVELS) {
      expect(createGame({ zone: level.zone }).zoneConfig).toEqual(level.zone)
      expect(Object.isFrozen(level.zone.stages[0])).toBe(true)
    }
  })

  it('requires a profile and unlocks only successive victories, including replays and final level', async () => {
    expect(() => campaign.getC9SurvivalCampaign()).toThrow()
    profile.registerProfile('Ada', 'girl')
    expect(() => campaign.recordC9SurvivalCampaignResult(2, victory())).toThrow(RangeError)
    expect(campaign.recordC9SurvivalCampaignResult(1, { ...victory(), status: 'defeat' })).toEqual({ unlockedLevel: 1, records: {} })
    campaign.recordC9SurvivalCampaignResult(1, { ...victory(20, 10), eliminations: 4 })
    campaign.recordC9SurvivalCampaignResult(1, { ...victory(10, 20), eliminations: 2 })
    for (let level = 2; level <= 5; level++) campaign.recordC9SurvivalCampaignResult(level, victory())
    const state = campaign.getC9SurvivalCampaign()
    expect(state.unlockedLevel).toBe(5)
    expect(state.records[1]).toEqual({ bestScore: 20, bestSurvivalSeconds: 20, bestEliminations: 4 })
    expect(Object.keys(state.records)).toHaveLength(5)
    state.records[1].bestScore = 999
    vi.resetModules()
    campaign = await import('./campaign.js')
    expect(campaign.getC9SurvivalCampaign().records[1].bestScore).toBe(20)
  })

  it('isolates profiles and reset from existing progress and settings', async () => {
    const ada = profile.registerProfile('Ada', 'girl')
    progress.recordC9SurvivalRun({ score: 42, xp: 7 })
    campaign.recordC9SurvivalCampaignResult(1, victory())
    profile.registerProfile('Bob', 'boy')
    expect(campaign.getC9SurvivalCampaign()).toEqual({ unlockedLevel: 1, records: {} })
    campaign.recordC9SurvivalCampaignResult(1, victory(50))
    campaign.resetC9SurvivalCampaign()
    expect(campaign.getC9SurvivalCampaign()).toEqual({ unlockedLevel: 1, records: {} })
    expect(JSON.parse(storage.getItem(`c9-arena-c9-survival-campaign:${ada.id}`)).unlockedLevel).toBe(2)
    vi.resetModules()
    campaign = await import('./campaign.js')
    expect(campaign.getC9SurvivalCampaign()).toEqual({ unlockedLevel: 1, records: {} })
    expect(JSON.parse(storage.getItem(`c9-arena-c9-survival-progress:${ada.id}`))).toMatchObject({ highScore: 42, xp: 7 })
  })

  it('rejects invalid results and levels without writes', () => {
    profile.registerProfile('Ada', 'girl')
    const writes = storage.setItem.mock.calls.length
    for (const level of [0, 6, 1.5, '1', Infinity]) expect(() => campaign.recordC9SurvivalCampaignResult(level, victory())).toThrow(TypeError)
    for (const result of [null, [], {}, { ...victory(), status: 'running' }, { ...victory(), score: -1 }, { ...victory(), score: 1.5 }, { ...victory(), survivalSeconds: Infinity }, { ...victory(), extra: true }]) {
      expect(() => campaign.recordC9SurvivalCampaignResult(1, result)).toThrow(TypeError)
    }
    expect(storage.setItem).toHaveBeenCalledTimes(writes)
  })

  it('validates stored records, refuses future versions and falls back to memory', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-c9-survival-campaign:${id}`
    storage.setItem(key, JSON.stringify({ version: 1, unlockedLevel: 5, records: { 1: { bestScore: 5, bestSurvivalSeconds: 3 }, 2: { bestScore: -1, bestSurvivalSeconds: 3 }, 3: { bestScore: 9, bestSurvivalSeconds: 3 } } }))
    expect(campaign.getC9SurvivalCampaign()).toEqual({ unlockedLevel: 2, records: { 1: { bestScore: 5, bestSurvivalSeconds: 3, bestEliminations: 0 } } })
    storage.setItem.mockImplementation(() => { throw new Error('blocked') })
    campaign.recordC9SurvivalCampaignResult(2, victory())
    expect(campaign.getC9SurvivalCampaign().unlockedLevel).toBe(3)
    storage.setItem.mockImplementation((key, value) => { if (key === `c9-arena-c9-survival-campaign:${id}`) throw new Error('blocked') })
    vi.resetModules()
    campaign = await import('./campaign.js')
    expect(campaign.getC9SurvivalCampaign().unlockedLevel).toBe(2)
  })

  it('does not overwrite unsupported saves', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-c9-survival-campaign:${id}`
    storage.setItem(key, JSON.stringify({ version: 2, records: {} }))
    expect(() => campaign.resetC9SurvivalCampaign()).toThrow('Unsupported')
    expect(JSON.parse(storage.getItem(key))).toEqual({ version: 2, records: {} })
  })
})