import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

const result = { score: 100, enemiesDefeated: 3, level: 2, time: 12.5, shots: 5, hits: 3 }
let storage
let profile

beforeEach(async () => {
  vi.resetModules()
  const data = new Map()
  storage = {
    getItem: vi.fn(key => data.get(key) ?? null),
    setItem: vi.fn((key, value) => data.set(key, value)),
    removeItem: vi.fn(key => data.delete(key)),
  }
  vi.stubGlobal('localStorage', storage)
  profile = await import('./profile.js')
})

afterEach(() => vi.unstubAllGlobals())

describe('profile', () => {
  it('migrates legacy profiles and persists adventure progress across edits and reloads', async () => {
    const original = profile.registerProfile('Ada', 'girl')
    profile.recordResult(result)
    const legacy = profile.getProfile()
    delete legacy.adventure
    storage.setItem('c9-arena-profile', JSON.stringify(legacy))
    vi.resetModules()
    profile = await import('./profile.js')
    expect(profile.getProfile()).toMatchObject({ id: original.id, results: [result], adventure: { unlockedLevel: 1, xp: 0, coins: 0, musicEnabled: true, effectsEnabled: true } })
    const updated = profile.updateAdventureProgress({ unlockedLevel: 20, xp: 100, coins: 25, musicEnabled: false, musicVolume: 42, effectsVolume: 75 })
    updated.adventure.xp = 999
    profile.updateProfile('Alex', 'boy')
    vi.resetModules()
    expect((await import('./profile.js')).getProfile()).toMatchObject({ id: original.id, name: 'Alex', results: [result], adventure: { unlockedLevel: 20, xp: 100, coins: 25, musicEnabled: false, effectsEnabled: true, musicVolume: 42, effectsVolume: 75 } })
  })

  it('validates adventure changes atomically and prevents progress decreases', () => {
    expect(() => profile.updateAdventureProgress({ xp: 1 })).toThrow()
    profile.registerProfile('Ada', 'girl')
    profile.updateAdventureProgress({ unlockedLevel: 2, xp: 10, coins: 5 })
    const before = profile.getProfile()
    for (const invalid of [null, [], { unlockedLevel: 0 }, { unlockedLevel: 21 }, { unlockedLevel: 1.5 }, { xp: -1 }, { coins: NaN }, { xp: Number.MAX_SAFE_INTEGER + 1 }, { effectsEnabled: 1 }, { musicVolume: 101 }, { effectsVolume: -1 }, { unknown: 1 }, { xp: 9 }, { coins: 4 }, { unlockedLevel: 1 }, { xp: 20, musicEnabled: 'yes' }]) {
      expect(() => profile.updateAdventureProgress(invalid)).toThrow()
      expect(profile.getProfile()).toEqual(before)
    }
    expect(profile.updateAdventureProgress({ effectsEnabled: false }).adventure.effectsEnabled).toBe(false)
  })

  it('repairs malformed saved adventure fields without discarding the profile', async () => {
    profile.registerProfile('Ada', 'girl')
    const saved = profile.getProfile()
    saved.adventure = { unlockedLevel: 99, xp: 42, coins: -1, musicEnabled: false, effectsEnabled: 'no' }
    storage.setItem('c9-arena-profile', JSON.stringify(saved))
    vi.resetModules()
    expect((await import('./profile.js')).getProfile()).toMatchObject({ id: saved.id, adventure: { unlockedLevel: 1, xp: 42, coins: 0, musicEnabled: false, effectsEnabled: true } })
  })
  it('persists game-tagged results alongside legacy results', async () => {
    profile.registerProfile('Ada', 'girl')
    profile.recordResult(result)
    profile.recordResult({ ...result, gameId: 'cyber-arena' })
    expect(() => profile.recordResult({ ...result, gameId: '../invalid' })).toThrow()
    vi.resetModules()
    const saved = (await import('./profile.js')).getProfile()
    expect(saved.results).toHaveLength(2)
    expect(saved.results[0].gameId).toBeUndefined()
    expect(saved.results[1].gameId).toBe('cyber-arena')
  })
  it('edits identity while preserving the id and results across reloads', async () => {
    const original = profile.registerProfile('Ada', 'girl')
    profile.recordResult(result)
    const updated = profile.updateProfile('  Alex  ', 'boy')
    expect(updated).toMatchObject({ id: original.id, name: 'Alex', gender: 'boy', character: 'boy', results: [result] })
    expect(() => profile.updateProfile('', 'boy')).toThrow()
    expect(() => profile.updateProfile('Alex', 'invalid')).toThrow()
    vi.resetModules()
    expect((await import('./profile.js')).getProfile()).toEqual(updated)
  })
  it('registers a player with a unique id and persists across module reloads', async () => {
    expect(profile.getProfile()).toBeNull()
    const first = profile.registerProfile('  Ada  ', 'girl')
    expect(first).toMatchObject({ name: 'Ada', gender: 'girl', character: 'girl', results: [] })
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/)
    vi.resetModules()
    const reloaded = await import('./profile.js')
    expect(reloaded.getProfile()).toEqual(first)
    expect(reloaded.registerProfile('Bob', 'boy').id).not.toBe(first.id)
  })

  it('records results and does not expose mutable internal state', async () => {
    profile.registerProfile('Ada', 'girl')
    const updated = profile.recordResult(result)
    const saved = { ...result, playedAt: expect.any(String) }
    expect(updated.results).toEqual([saved])
    expect(Number.isFinite(Date.parse(updated.results[0].playedAt))).toBe(true)
    updated.results[0].score = 999
    expect(profile.getProfile().results).toEqual([saved])
    vi.resetModules()
    expect((await import('./profile.js')).getProfile().results).toEqual([saved])
  })

  it('rejects invalid registrations and results without changing the profile', () => {
    expect(() => profile.registerProfile('', 'boy')).toThrow()
    expect(() => profile.registerProfile('Ada', 'other')).toThrow()
    expect(() => profile.recordResult(result)).toThrow()
    const original = profile.registerProfile('Ada', 'girl')
    for (const invalid of [null, { ...result, score: -1 }, { ...result, time: NaN }, { ...result, hits: 6 }, { ...result, shots: 1.5 }, { ...result, level: '2' }]) {
      expect(() => profile.recordResult(invalid)).toThrow()
    }
    expect(profile.getProfile()).toEqual(original)
  })

  it('ignores malformed and structurally corrupt saved data', async () => {
    storage.getItem.mockReturnValueOnce('{bad json')
    expect(profile.getProfile()).toBeNull()
    vi.resetModules()
    storage.getItem.mockReturnValueOnce(JSON.stringify({ id: 'invalid', name: 'Ada', gender: 'girl', character: 'girl', results: [] }))
    expect((await import('./profile.js')).getProfile()).toBeNull()
  })

  it('continues in memory when storage throws, including after reset', () => {
    storage.getItem.mockImplementation(() => { throw new Error('blocked') })
    storage.setItem.mockImplementation(() => { throw new Error('blocked') })
    storage.removeItem.mockImplementation(() => { throw new Error('blocked') })
    expect(profile.getProfile()).toBeNull()
    profile.registerProfile('Ada', 'girl')
    profile.recordResult(result)
    profile.updateAdventureProgress({ xp: 12, musicEnabled: false })
    expect(profile.getProfile().adventure).toMatchObject({ xp: 12, musicEnabled: false })
    expect(profile.isProfilePersistent()).toBe(false)
    expect(profile.getProfile().results).toEqual([{ ...result, playedAt: expect.any(String) }])
    profile.resetProfile()
    expect(profile.getProfile()).toBeNull()
  })

  it('notifies changes and resets persisted data', async () => {
    const dispatchEvent = vi.fn()
    vi.stubGlobal('window', { dispatchEvent, CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail } } })
    profile.registerProfile('Ada', 'girl')
    profile.recordResult(result)
    profile.updateAdventureProgress({ coins: 5 })
    profile.resetProfile()
    expect(dispatchEvent.mock.calls.map(([event]) => event.type)).toEqual(['profilechange', 'profilechange', 'profilechange', 'profilechange'])
    expect(dispatchEvent.mock.calls[2][0].detail.adventure.coins).toBe(5)
    dispatchEvent.mock.calls[2][0].detail.adventure.coins = 99
    expect(dispatchEvent.mock.calls[3][0].detail).toBeNull()
    vi.resetModules()
    expect((await import('./profile.js')).getProfile()).toBeNull()
  })
})