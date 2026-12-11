import { beforeEach, describe, expect, it, vi } from 'vitest'

const profile = vi.hoisted(() => ({ getProfile: vi.fn(), recordResult: vi.fn() }))
vi.mock('../profile.js', () => profile)
import { getBestScore, getLeaderboard, getResults, saveResult } from './scores.js'

describe('shared scores', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    profile.getProfile.mockReturnValue({ results: [
      { score: 30 }, { score: 20, gameId: 'cyber-arena' }, { score: 100, gameId: 'jungle-adventure' },
    ] })
  })

  it('includes legacy results in Cyber Arena only and ranks per game', () => {
    expect(getResults('cyber-arena')).toHaveLength(2)
    expect(getLeaderboard('cyber-arena', 1)).toEqual([{ score: 30 }])
    expect(getBestScore('jungle-adventure')).toBe(100)
    expect(getBestScore('puzzle-kingdom')).toBe(0)
    expect(getResults()).toHaveLength(3)
  })

  it('records a game ID and rejects invalid IDs and limits', () => {
    saveResult('cyber-arena', { score: 5 })
    expect(profile.recordResult).toHaveBeenCalledWith({ score: 5, gameId: 'cyber-arena' })
    expect(() => saveResult('../invalid', {})).toThrow()
    expect(() => getLeaderboard('cyber-arena', -1)).toThrow()
  })
})