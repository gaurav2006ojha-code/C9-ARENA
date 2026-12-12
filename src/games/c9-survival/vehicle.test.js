import { describe, expect, it } from 'vitest'
import { SOLID_FOOTPRINTS } from './collision.js'
import { createJeep, enterJeep, exitJeep, JEEP, updateJeep } from './vehicle.js'

describe('jeep simulation', () => {
  it('requires proximity and a valid player for entry and a slow vehicle for exit', () => {
    const jeep = createJeep()
    expect(enterJeep(jeep, { x: 105, y: 100 })).toBe(false)
    expect(enterJeep(jeep, { x: NaN, y: 100 })).toBe(false)
    expect(enterJeep(jeep, { x: 100, y: 104 })).toBe(true)
    expect(enterJeep(jeep, { x: 100, y: 100 })).toBe(false)
    jeep.speed = 2
    expect(exitJeep(jeep)).toBeNull()
    jeep.speed = 0
    expect(exitJeep(jeep)).toEqual({ x: 103, y: 100 })
    expect(jeep.occupied).toBe(false)
    expect(exitJeep(jeep)).toBeNull()
  })

  it('chooses a safe alternate exit at a world edge', () => {
    const jeep = createJeep({ x: 198, y: 100 })
    enterJeep(jeep, { x: 198, y: 100 })
    expect(exitJeep(jeep)).toEqual({ x: 195, y: 100 })
  })

  it('does not enter or exit through scenery, and retains occupancy if all exits are blocked', () => {
    const jeep = createJeep()
    const walls = [
      { x: 102.5, y: 100, halfX: 0.1, halfY: 0.5 },
      { x: 97.5, y: 100, halfX: 0.1, halfY: 0.5 },
      { x: 100, y: 102.5, halfX: 0.5, halfY: 0.1 },
      { x: 100, y: 97.5, halfX: 0.5, halfY: 0.1 },
    ]
    SOLID_FOOTPRINTS.push(...walls)
    try {
      expect(enterJeep(jeep, { x: 103, y: 100 })).toBe(false)
      expect(enterJeep(jeep, { x: 100, y: 100 })).toBe(true)
      expect(exitJeep(jeep)).toBeNull()
      expect(jeep.occupied).toBe(true)
    } finally {
      SOLID_FOOTPRINTS.splice(-walls.length)
    }
  })

  it('steers left and right from the follow-camera view without reversing throttle', () => {
    const right = createJeep(), left = createJeep()
    enterJeep(right, right); enterJeep(left, left)
    updateJeep(right, { throttle: 1, steer: 1 }, 1)
    updateJeep(left, { throttle: 1, steer: -1 }, 1)
    expect(right.speed).toBeCloseTo(12)
    expect(right.x).toBeLessThan(100)
    expect(right.heading).toBeLessThan(0)
    expect(left.x).toBeGreaterThan(100)
    expect(left.heading).toBeGreaterThan(0)

    const forward = createJeep(), reverse = createJeep()
    enterJeep(forward, forward); enterJeep(reverse, reverse)
    updateJeep(forward, { throttle: 1 }, 1)
    updateJeep(reverse, { throttle: -1 }, 1)
    expect(forward.y).toBeGreaterThan(100)
    expect(reverse.y).toBeLessThan(100)
    expect(reverse.speed).toBe(-JEEP.maxReverseSpeed)

    const braking = createJeep()
    enterJeep(braking, braking)
    updateJeep(braking, { throttle: 1 }, 1)
    updateJeep(braking, { brake: true }, 1)
    const heading = braking.heading
    expect(braking.speed).toBe(0)
    updateJeep(braking, { throttle: -1, steer: 1 }, 1)
    expect(braking.heading).toBeGreaterThan(heading)
    updateJeep(braking, { handbrake: true, throttle: -1 }, 1)
    expect(braking.speed).toBe(0)
  })

  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])('steers right relative to the follow camera at heading %s', heading => {
    const jeep = createJeep({ x: 100, y: 100, heading })
    enterJeep(jeep, jeep)
    updateJeep(jeep, { throttle: 1, steer: 1 }, 0.6)
    const dx = jeep.x - 100, dy = jeep.y - 100
    expect(dx * -Math.cos(heading) + dy * Math.sin(heading)).toBeGreaterThan(0)
  })

  it('stops at padded scenery and bounds without tunnelling', () => {
    const box = SOLID_FOOTPRINTS[0]
    const jeep = createJeep({ x: box.x - box.halfX - JEEP.radius - 1, y: box.y, heading: Math.PI / 2 })
    enterJeep(jeep, jeep)
    for (let i = 0; i < 4; i++) updateJeep(jeep, { throttle: 1 }, 1)
    expect(jeep.x).toBeLessThan(box.x - box.halfX - JEEP.radius)
    expect(jeep.speed).toBe(0)
    const edge = createJeep({ x: 100, y: 197 })
    enterJeep(edge, edge)
    updateJeep(edge, { throttle: 1 }, 1)
    expect(edge.y).toBeLessThanOrEqual(198)
    expect(edge.speed).toBe(0)
  })

  it('is deterministic, coasts unoccupied, and rejects invalid placement and time', () => {
    const run = () => {
      const jeep = createJeep()
      enterJeep(jeep, jeep)
      for (let i = 0; i < 20; i++) updateJeep(jeep, { throttle: 1, steer: 0.4 }, 0.1)
      return jeep
    }
    expect(run()).toEqual(run())
    const jeep = run()
    jeep.occupied = false
    const speed = jeep.speed
    updateJeep(jeep, { throttle: 1 }, 0.1)
    expect(jeep.speed).toBeLessThan(speed)
    expect(() => updateJeep(jeep, {}, NaN)).toThrow(RangeError)
    expect(() => updateJeep(jeep, {}, 2)).toThrow(RangeError)
    expect(() => createJeep({ x: 0 })).toThrow(TypeError)
    expect(() => createJeep({ x: SOLID_FOOTPRINTS[0].x, y: SOLID_FOOTPRINTS[0].y })).toThrow(TypeError)
  })
})