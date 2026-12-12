import { describe, expect, it } from 'vitest'
import { createGame, RULES, stepGame } from './engine.js'
import { createRenderMotion } from './render-motion.js'

const frame = 1 / 60

function simulate(controls, seconds) {
  let state = createGame({ seed: 17, waves: true })
  const motion = createRenderMotion()
  motion.reset(state)
  const playerPositions = [], heights = []
  const frames = Math.round(seconds / frame)
  for (let i = 0; i < frames; i++) {
    const previous = state
    state = stepGame(state, frame, typeof controls === 'function' ? controls(i * frame) : controls)
    if (state.elapsed !== previous.elapsed) motion.advance(previous)
    const visual = motion.interpolate(state, state.accumulator / RULES.tick).player
    playerPositions.push({ x: visual.x, y: visual.y })
    heights.push(visual.height)
  }
  return { state, playerPositions, heights }
}

describe('fixed-step render motion', () => {
  it.each([
    [{ moveX: 1 }, 'x', 1],
    [{ moveX: -1 }, 'x', -1],
    [{ moveY: 1 }, 'y', 1],
    [{ moveY: -1 }, 'y', -1],
  ])('interpolates movement %o without per-tick render jumps', (controls, axis, direction) => {
    const { playerPositions } = simulate(controls, 0.6)
    const start = playerPositions[0]
    const end = playerPositions.at(-1)
    expect((end[axis] - start[axis]) * direction).toBeGreaterThan(1)
    expect(Math.max(...playerPositions.slice(1).map((position, index) => Math.hypot(position.x - playerPositions[index].x, position.y - playerPositions[index].y)))).toBeLessThan(0.2)
  })

  it('keeps sprint frame-rate independent and renders jump height through landing', () => {
    const walking = simulate({ moveY: 1 }, 0.8)
    const sprinting = simulate({ moveY: 1, sprint: true }, 0.8)
    expect(sprinting.state.player.y - 100).toBeGreaterThan(walking.state.player.y - 100)

    const jumping = simulate(time => ({ jump: time < 0.15 }), 1.2)
    expect(Math.max(...jumping.heights)).toBeGreaterThan(0.8)
    expect(jumping.heights.at(-1)).toBe(0)
    expect(jumping.heights.every(height => height >= 0)).toBe(true)
  })

  it('keeps a stopped player fixed and interpolates bots by ID without stale spawns', () => {
    const stopped = simulate({}, 0.5)
    expect(stopped.playerPositions.at(-1)).toEqual({ x: 100, y: 100 })

    const motion = createRenderMotion()
    const initial = { player: { x: 10, y: 20, height: 0 }, bots: [{ id: 3, x: 2, y: 4 }] }
    motion.reset(initial)
    const next = { player: { x: 10, y: 20, height: 0 }, bots: [{ id: 3, x: 4, y: 8 }, { id: 7, x: 50, y: 60 }] }
    motion.advance(initial)
    expect(motion.interpolate(next, 0.5).player).toMatchObject({ x: 10, y: 20, height: 0 })
    expect(motion.interpolate(next, 0.5).bots).toEqual([{ id: 3, x: 3, y: 6 }, { id: 7, x: 50, y: 60 }])
    expect(motion.interpolate({ ...next, bots: [{ id: 7, x: 51, y: 62 }] }, 0.5).bots).toEqual([{ id: 7, x: 51, y: 62 }])
  })

  it('resets after a match or vehicle teleport without mutating authoritative state', () => {
    const motion = createRenderMotion()
    const previous = { player: { x: 10, y: 20, height: 0 }, bots: [{ id: 1, x: 2, y: 3 }] }
    motion.reset(previous)
    const moved = { player: { x: 12, y: 24, height: 2 }, bots: [{ id: 1, x: 4, y: 5 }] }
    motion.advance(previous)
    expect(motion.interpolate(moved, 0.5).player).toMatchObject({ x: 11, y: 22, height: 1 })

    const teleported = { player: { x: 100, y: 100, height: 0 }, bots: [] }
    const authoritative = structuredClone(teleported)
    motion.reset(teleported)
    expect(motion.interpolate(teleported, 0.2).player).toMatchObject({ x: 100, y: 100, height: 0 })
    expect(teleported).toEqual(authoritative)
  })
})