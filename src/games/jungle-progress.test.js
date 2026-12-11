import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let profile
let jungle
let storage
const rewards = { score: 100, coins: 5, diamonds: 2, xp: 10 }

beforeEach(async () => {
  vi.resetModules()
  const data = new Map()
  storage = {
    getItem: vi.fn(key => data.get(key) ?? null),
    setItem: vi.fn((key, value) => data.set(key, value)),
    removeItem: vi.fn(key => data.delete(key)),
  }
  vi.stubGlobal('localStorage', storage)
  profile = await import('../profile.js')
  jungle = await import('./jungle-progress.js')
})

afterEach(() => vi.unstubAllGlobals())

describe('Jungle progress', () => {
  it('requires a profile and isolates progress by profile id', async () => {
    expect(() => jungle.getJungleProgress()).toThrow()
    const first = profile.registerProfile('Ada', 'girl')
    expect(jungle.getJungleProgress()).toEqual({ unlockedLevel: 1, coins: 0, diamonds: 0, xp: 0, bestScores: {}, bestStars: {} })
    jungle.completeJungleLevel(1, rewards)
    profile.updateProfile('Alex', 'boy')
    expect(jungle.getJungleProgress().unlockedLevel).toBe(2)
    profile.registerProfile('Bob', 'boy')
    expect(jungle.getJungleProgress().unlockedLevel).toBe(1)
    expect(JSON.parse(storage.getItem(`c9-arena-jungle-progress:${first.id}`)).coins).toBe(5)
    expect(profile.getProfile().adventure.coins).toBe(0)
  })

  it('persists completion, keeps best scores, and caps unlocks at 30', async () => {
    profile.registerProfile('Ada', 'girl')
    for (let level = 1; level <= 30; level++) jungle.completeJungleLevel(level, rewards)
    const result = jungle.completeJungleLevel(1, { ...rewards, score: 1 })
    expect(result).toMatchObject({ unlockedLevel: 30, coins: 155, diamonds: 62, xp: 310 })
    expect(result.bestScores[1]).toBe(100)
    result.bestScores[1] = 999
    vi.resetModules()
    jungle = await import('./jungle-progress.js')
    expect(jungle.getJungleProgress().bestScores[1]).toBe(100)
  })

  it('migrates old saves and persists the best supplied star rating independently of score', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-jungle-progress:${id}`
    storage.setItem(key, JSON.stringify({ unlockedLevel: 2, coins: 8, diamonds: 1, xp: 4, bestScores: { 1: 200 } }))
    expect(jungle.getJungleProgress()).toMatchObject({ coins: 8, bestScores: { 1: 200 }, bestStars: {} })
    jungle.completeJungleLevel(1, { ...rewards, stars: 2 })
    jungle.completeJungleLevel(1, { ...rewards, score: 1, stars: 3 })
    const result = jungle.completeJungleLevel(1, { ...rewards, stars: 1 })
    jungle.completeJungleLevel(1, rewards)
    expect(result.bestStars).toEqual({ 1: 3 })
    expect(result.bestScores[1]).toBe(200)
    result.bestStars[1] = 0
    expect(jungle.getJungleProgress().bestStars[1]).toBe(3)
    vi.resetModules()
    jungle = await import('./jungle-progress.js')
    expect(jungle.getJungleProgress().bestStars).toEqual({ 1: 3 })
  })

  it('rejects invalid stars without changing or persisting progress', () => {
    profile.registerProfile('Ada', 'girl')
    const before = jungle.getJungleProgress()
    const writes = storage.setItem.mock.calls.length
    for (const stars of [0, 4, -1, 1.5, NaN, Infinity, '3', null, undefined]) {
      expect(() => jungle.completeJungleLevel(1, { ...rewards, stars })).toThrow(TypeError)
      expect(jungle.getJungleProgress()).toEqual(before)
    }
    expect(storage.setItem).toHaveBeenCalledTimes(writes)
  })

  it('ignores malformed saved ratings without losing valid legacy progress', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-jungle-progress:${id}`
    for (const bestStars of [null, [], { 1: 0 }, { 1: 4 }, { 1: 1.5 }, { 2: 3 }, { 31: 3 }, { '01': 3 }]) {
      storage.setItem(key, JSON.stringify({ unlockedLevel: 2, coins: 8, diamonds: 1, xp: 4, bestScores: { 1: 200 }, bestStars }))
      vi.resetModules()
      jungle = await import('./jungle-progress.js')
      expect(jungle.getJungleProgress()).toMatchObject({ unlockedLevel: 2, coins: 8, bestScores: { 1: 200 }, bestStars: {} })
    }
  })

  it('rejects invalid or locked completions atomically', () => {
    profile.registerProfile('Ada', 'girl')
    const before = jungle.getJungleProgress()
    for (const [level, value] of [[0, rewards], [31, rewards], [1.5, rewards], [2, rewards], [1, null], [1, { ...rewards, score: -1 }], [1, { ...rewards, coins: NaN }], [1, { ...rewards, xp: 1.5 }], [1, { ...rewards, diamonds: Number.MAX_SAFE_INTEGER + 1 }], [1, { ...rewards, extra: 1 }]]) {
      expect(() => jungle.completeJungleLevel(level, value)).toThrow()
      expect(jungle.getJungleProgress()).toEqual(before)
    }
    jungle.completeJungleLevel(1, { ...rewards, coins: Number.MAX_SAFE_INTEGER })
    const max = jungle.getJungleProgress()
    expect(() => jungle.completeJungleLevel(1, rewards)).toThrow()
    expect(jungle.getJungleProgress()).toEqual(max)
  })

  it('falls back for corrupt data and continues in memory when storage fails', async () => {
    const { id } = profile.registerProfile('Ada', 'girl')
    const key = `c9-arena-jungle-progress:${id}`
    for (const value of ['{', JSON.stringify({ unlockedLevel: 31, coins: 0, diamonds: 0, xp: 0, bestScores: {} }), JSON.stringify({ unlockedLevel: 1, coins: 0, diamonds: 0, xp: 0, bestScores: { 31: 1 } })]) {
      storage.setItem(key, value)
      vi.resetModules()
      jungle = await import('./jungle-progress.js')
      expect(jungle.getJungleProgress().unlockedLevel).toBe(1)
      expect(jungle.getJungleProgress().bestScores).toEqual({})
    }
    storage.setItem.mockImplementation(() => { throw new Error('blocked') })
    jungle.completeJungleLevel(1, { ...rewards, stars: 3 })
    expect(jungle.getJungleProgress().coins).toBe(5)
    expect(jungle.getJungleProgress().bestStars).toEqual({ 1: 3 })
  })
})