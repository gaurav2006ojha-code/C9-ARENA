import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let profile
let progress
let storage
const run = { score: 100, distance: 12.5, coins: 5, xp: 10 }
const defaults = { highScore: 0, totalDistance: 0, coins: 0, xp: 0, musicVolume: 100, effectsVolume: 100, unlockedLevel: 1 }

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

describe('Neon Rush progress', () => {
  it('requires a profile and isolates saves without affecting other data', async () => {
    expect(() => progress.getNeonRushProgress()).toThrow()
    const first = profile.registerProfile('Ada', 'girl')
    storage.setItem('other-save', 'keep')
    expect(progress.getNeonRushProgress()).toEqual(defaults)
    progress.recordNeonRushRun(run)
    progress.updateNeonRushSettings({ musicVolume: 25 })
    profile.updateProfile('Alex', 'boy')
    expect(progress.getNeonRushProgress().coins).toBe(5)
    profile.registerProfile('Bob', 'boy')
    expect(progress.getNeonRushProgress()).toEqual(defaults)
    expect(JSON.parse(storage.getItem(`c9-arena-neon-rush-progress:${first.id}`))).toMatchObject({ coins: 5, musicVolume: 25, effectsVolume: 100 })
    expect(storage.getItem('other-save')).toBe('keep')
    expect(profile.getProfile().adventure.coins).toBe(0)
  })

  it('accumulates runs, keeps the high score, and reloads independent settings', async () => {
    profile.registerProfile('Ada', 'girl')
    progress.recordNeonRushRun(run)
    const result = progress.recordNeonRushRun({ ...run, score: 2 })
    expect(result).toEqual({ ...defaults, highScore: 100, totalDistance: 25, coins: 10, xp: 20 })
    result.coins = 999
    progress.updateNeonRushSettings({ musicVolume: 0 })
    progress.updateNeonRushSettings({ effectsVolume: 45 })
    vi.resetModules()
    progress = await import('./progress.js')
    expect(progress.getNeonRushProgress()).toEqual({ ...defaults, highScore: 100, totalDistance: 25, coins: 10, xp: 20, musicVolume: 0, effectsVolume: 45 })
  })

  it('rejects invalid updates and overflow atomically', () => {
    profile.registerProfile('Ada', 'girl')
    const before = progress.getNeonRushProgress()
    const writes = storage.setItem.mock.calls.length
    for (const invalid of [null, [], { ...run, score: -1 }, { ...run, distance: Infinity }, { ...run, coins: 1.5 }, { ...run, xp: NaN }, { ...run, extra: 1 }]) {
      expect(() => progress.recordNeonRushRun(invalid)).toThrow(TypeError)
    }
    for (const invalid of [null, [], { musicVolume: -1 }, { effectsVolume: 101 }, { musicVolume: 1.5 }, { musicVolume: '20' }, { extra: 1 }]) {
      expect(() => progress.updateNeonRushSettings(invalid)).toThrow(TypeError)
    }
    expect(progress.getNeonRushProgress()).toEqual(before)
    expect(storage.setItem).toHaveBeenCalledTimes(writes)
    progress.recordNeonRushRun({ ...run, coins: Number.MAX_SAFE_INTEGER })
    const max = progress.getNeonRushProgress()
    expect(() => progress.recordNeonRushRun(run)).toThrow(RangeError)
    expect(progress.getNeonRushProgress()).toEqual(max)
  })

  it('recovers corrupt fields and works in memory when storage is unavailable', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-neon-rush-progress:${id}`
    storage.setItem(key, '{')
    expect(progress.getNeonRushProgress()).toEqual(defaults)
    storage.setItem(key, JSON.stringify({ ...defaults, coins: -1, xp: 7, musicVolume: 101, effectsVolume: 30 }))
    vi.resetModules()
    progress = await import('./progress.js')
    expect(progress.getNeonRushProgress()).toEqual({ ...defaults, xp: 7, effectsVolume: 30 })
    storage.setItem.mockImplementation(() => { throw new Error('blocked') })
    progress.recordNeonRushRun(run)
    expect(progress.getNeonRushProgress().coins).toBe(5)
    vi.resetModules()
    storage.getItem.mockImplementation(() => { throw new Error('blocked') })
    progress = await import('./progress.js')
    // The profile module also needs storage on reload, so establish the profile first.
    profile = await import('../../profile.js')
    profile.registerProfile('Bob', 'boy')
    expect(progress.getNeonRushProgress()).toEqual(defaults)
  })

  it('unlocks levels sequentially, preserves progress on replay, and persists per profile', async () => {
    expect(progress.NEON_RUSH_LEVELS).toBe(7)
    expect(() => progress.completeNeonRushLevel(1)).toThrow()
    const first = profile.registerProfile('Ada', 'girl')
    expect(() => progress.completeNeonRushLevel(2)).toThrow(RangeError)
    for (let level = 1; level <= 7; level++) {
      expect(progress.completeNeonRushLevel(level).unlockedLevel).toBe(Math.min(7, level + 1))
    }
    expect(progress.completeNeonRushLevel(1).unlockedLevel).toBe(7)
    progress.recordNeonRushRun(run)
    progress.updateNeonRushSettings({ musicVolume: 20 })
    const key = `c9-arena-neon-rush-progress:${first.id}`
    expect(JSON.parse(storage.getItem(key))).toMatchObject({ unlockedLevel: 7, coins: 5, musicVolume: 20 })
    vi.resetModules()
    progress = await import('./progress.js')
    expect(progress.getNeonRushProgress()).toMatchObject({ unlockedLevel: 7, coins: 5, musicVolume: 20 })
    profile = await import('../../profile.js')
    profile.registerProfile('Bob', 'boy')
    expect(progress.getNeonRushProgress().unlockedLevel).toBe(1)
  })

  it('validates levels atomically and migrates legacy or corrupt unlocks', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-neon-rush-progress:${id}`
    for (const unlockedLevel of [undefined, 0, 8, 1.5, '2', null]) {
      storage.setItem(key, JSON.stringify({ highScore: 42, coins: 3, unlockedLevel }))
      vi.resetModules()
      progress = await import('./progress.js')
      expect(progress.getNeonRushProgress()).toMatchObject({ highScore: 42, coins: 3, unlockedLevel: 1 })
    }
    const writes = storage.setItem.mock.calls.length
    for (const level of [0, 8, -1, 1.5, '1', null, NaN, Infinity]) {
      expect(() => progress.completeNeonRushLevel(level)).toThrow(TypeError)
    }
    expect(() => progress.completeNeonRushLevel(2)).toThrow(RangeError)
    expect(storage.setItem).toHaveBeenCalledTimes(writes)
    expect(progress.getNeonRushProgress().unlockedLevel).toBe(1)
    storage.setItem.mockImplementation(() => { throw new Error('blocked') })
    expect(progress.completeNeonRushLevel(1).unlockedLevel).toBe(2)
    expect(progress.getNeonRushProgress().unlockedLevel).toBe(2)
  })
})