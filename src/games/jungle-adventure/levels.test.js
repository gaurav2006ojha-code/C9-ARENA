import { describe, expect, it } from 'vitest'
import { getLevel, nextLevel, WORLD_NAMES } from './levels.js'

describe('jungle level progression', () => {
  it('covers six worlds with a boss every five levels', () => {
    for (let level = 1; level <= 30; level++) {
      const data = getLevel(level)
      expect(data.worldName).toBe(WORLD_NAMES[Math.floor((level - 1) / 5)])
      expect(data.boss).toBe(level % 5 === 0)
      expect(nextLevel(level)).toBe(level === 30 ? null : level + 1)
    }
  })

  it('rejects invalid level numbers', () => {
    for (const value of [0, 31, 1.5, NaN, '1']) {
      expect(() => getLevel(value)).toThrow(RangeError)
    }
  })
})