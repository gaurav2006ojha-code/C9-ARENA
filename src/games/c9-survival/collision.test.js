import { describe, expect, it } from 'vitest'
import { resolvePlayerMovement, SOLID_FOOTPRINTS } from './collision.js'

describe('survival scenery collision', () => {
  it('prevents tunnelling through houses while allowing wall sliding', () => {
    const house = SOLID_FOOTPRINTS[0]
    const startX = house.x - house.halfX - 2
    const result = resolvePlayerMovement(startX, house.y, house.x + house.halfX + 2, house.y + 1)
    expect(result.x).toBeLessThanOrEqual(house.x - house.halfX)
    expect(result.y).toBeGreaterThan(house.y)
  })
  it('allows movement in open ground', () => {
    expect(resolvePlayerMovement(100, 100, 101, 100)).toEqual({ x: 101, y: 100 })
  })
})