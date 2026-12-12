import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let profile
let progress
let storage
const defaults = { highScore: 0, xp: 0, unlockedLevel: 1, musicEnabled: true, effectsEnabled: true, musicVolume: 100, effectsVolume: 100, graphicsQuality: 'auto' }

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
  progress = await import('./progress.js')
})

afterEach(() => vi.unstubAllGlobals())

describe('C9 Survival progress', () => {
  it('requires a profile and isolates progress from profiles and shared scores', () => {
    expect(() => progress.getC9SurvivalProgress()).toThrow()
    const first = profile.registerProfile('Ada', 'girl')
    progress.recordC9SurvivalRun({ score: 100, xp: 10 })
    profile.updateProfile('Alex', 'boy')
    expect(progress.getC9SurvivalProgress().highScore).toBe(100)
    expect(profile.getProfile().results).toEqual([])
    expect(profile.getProfile().adventure.xp).toBe(0)
    profile.registerProfile('Bob', 'boy')
    expect(progress.getC9SurvivalProgress()).toEqual(defaults)
    expect(JSON.parse(storage.getItem(`c9-arena-c9-survival-progress:${first.id}`)).xp).toBe(10)
  })

  it('accumulates XP, retains best score, unlocks sequentially and persists settings', async () => {
    profile.registerProfile('Ada', 'girl')
    progress.recordC9SurvivalRun({ score: 100, xp: 10 })
    progress.recordC9SurvivalRun({ score: 20, xp: 5 })
    expect(() => progress.completeC9SurvivalLevel(2)).toThrow(RangeError)
    progress.completeC9SurvivalLevel(1)
    progress.completeC9SurvivalLevel(2)
    expect(progress.completeC9SurvivalLevel(1).unlockedLevel).toBe(3)
    progress.updateC9SurvivalSettings({ musicEnabled: false, effectsVolume: 0, graphicsQuality: 'medium' })
    const result = progress.getC9SurvivalProgress()
    result.xp = 999
    vi.resetModules()
    progress = await import('./progress.js')
    expect(progress.getC9SurvivalProgress()).toEqual({ ...defaults, highScore: 100, xp: 15, unlockedLevel: 3, musicEnabled: false, effectsVolume: 0, graphicsQuality: 'medium' })
  })

  it('rejects invalid changes and overflow without writing', () => {
    profile.registerProfile('Ada', 'girl')
    const writes = storage.setItem.mock.calls.length
    for (const run of [null, [], {}, { score: -1, xp: 0 }, { score: 0, xp: 1.5 }, { score: 0, xp: Infinity }, { score: 0, xp: 0, extra: 1 }]) {
      expect(() => progress.recordC9SurvivalRun(run)).toThrow(TypeError)
    }
    for (const settings of [null, [], { xp: 5 }, { musicEnabled: 1 }, { effectsVolume: 101 }, { musicVolume: 0.5 }, { graphicsQuality: 'ultra' }]) {
      expect(() => progress.updateC9SurvivalSettings(settings)).toThrow(TypeError)
    }
    for (const level of [0, -1, 1.5, '1', Infinity]) expect(() => progress.completeC9SurvivalLevel(level)).toThrow(TypeError)
    expect(storage.setItem).toHaveBeenCalledTimes(writes)
    progress.recordC9SurvivalRun({ score: 1, xp: Number.MAX_SAFE_INTEGER })
    expect(() => progress.recordC9SurvivalRun({ score: 100, xp: 1 })).toThrow(RangeError)
    expect(progress.getC9SurvivalProgress()).toMatchObject({ highScore: 1, xp: Number.MAX_SAFE_INTEGER })
  })

  it('validates saved fields and falls back to memory when storage fails', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-c9-survival-progress:${id}`
    storage.setItem(key, '{')
    expect(progress.getC9SurvivalProgress()).toEqual(defaults)
    storage.setItem(key, JSON.stringify({ highScore: 20, xp: -1, unlockedLevel: 0, musicEnabled: 'yes', effectsVolume: 42 }))
    vi.resetModules()
    progress = await import('./progress.js')
    expect(progress.getC9SurvivalProgress()).toEqual({ ...defaults, highScore: 20, effectsVolume: 42 })
    storage.setItem.mockImplementation(() => { throw new Error('blocked') })
    progress.recordC9SurvivalRun({ score: 30, xp: 5 })
    expect(progress.getC9SurvivalProgress()).toMatchObject({ highScore: 30, xp: 5 })
  })

  it('migrates legacy saves and tracks mission statistics across reloads', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-c9-survival-progress:${id}`
    storage.setItem(key, JSON.stringify({ ...defaults, xp: 12, extra: 'preserve' }))
    expect(progress.getC9SurvivalMissions()).toEqual({ bestSurvivalSeconds: 0, totalKills: 0, collectedWeapons: [] })
    progress.recordC9SurvivalMissionRun({ survivalSeconds: 12.5, kills: 3, collectedWeapons: ['rifle', 'rifle'] })
    const result = progress.recordC9SurvivalMissionRun({ survivalSeconds: 8, kills: 2, collectedWeapons: ['shotgun'] })
    expect(result).toEqual({ bestSurvivalSeconds: 12.5, totalKills: 5, collectedWeapons: ['rifle', 'shotgun'] })
    result.collectedWeapons.push('mutated')
    expect(JSON.parse(storage.getItem(key))).toMatchObject({ version: 1, xp: 12, extra: 'preserve' })
    vi.resetModules()
    progress = await import('./progress.js')
    expect(progress.getC9SurvivalMissions()).toEqual({ bestSurvivalSeconds: 12.5, totalKills: 5, collectedWeapons: ['rifle', 'shotgun'] })
    expect(progress.getC9SurvivalProgress().xp).toBe(12)
  })

  it('validates mission data and rejects unsupported versions without overwriting', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-c9-survival-progress:${id}`
    storage.setItem(key, JSON.stringify({ version: 1, missions: { bestSurvivalSeconds: -1, totalKills: 4, collectedWeapons: ['rifle', '', 3] } }))
    expect(progress.getC9SurvivalMissions()).toEqual({ bestSurvivalSeconds: 0, totalKills: 4, collectedWeapons: [] })
    for (const run of [null, {}, { survivalSeconds: Infinity, kills: 0, collectedWeapons: [] }, { survivalSeconds: 0, kills: -1, collectedWeapons: [] }, { survivalSeconds: 0, kills: 0, collectedWeapons: [''] }, { survivalSeconds: 0, kills: 0, collectedWeapons: [], extra: true }]) {
      expect(() => progress.recordC9SurvivalMissionRun(run)).toThrow(TypeError)
    }
    progress.recordC9SurvivalMissionRun({ survivalSeconds: 0, kills: Number.MAX_SAFE_INTEGER - 4, collectedWeapons: [] })
    expect(() => progress.recordC9SurvivalMissionRun({ survivalSeconds: 0, kills: 1, collectedWeapons: [] })).toThrow(RangeError)
    storage.setItem(key, JSON.stringify({ version: 2, xp: 99 }))
    vi.resetModules()
    progress = await import('./progress.js')
    expect(() => progress.recordC9SurvivalRun({ score: 1, xp: 1 })).toThrow()
    expect(JSON.parse(storage.getItem(key))).toEqual({ version: 2, xp: 99 })
  })

  it('isolates missions by profile and retains them in memory when writes fail', () => {
    expect(() => progress.getC9SurvivalMissions()).toThrow()
    profile.registerProfile('Ada', 'girl')
    storage.setItem.mockImplementation(() => { throw new Error('blocked') })
    progress.recordC9SurvivalMissionRun({ survivalSeconds: 2, kills: 1, collectedWeapons: ['rifle'] })
    expect(progress.getC9SurvivalMissions()).toEqual({ bestSurvivalSeconds: 2, totalKills: 1, collectedWeapons: ['rifle'] })
    storage.setItem.mockImplementation(() => {})
    profile.registerProfile('Bob', 'boy')
    expect(progress.getC9SurvivalMissions()).toEqual({ bestSurvivalSeconds: 0, totalKills: 0, collectedWeapons: [] })
  })
})