import { describe, expect, it } from 'vitest'
import { createGame, RULES, stepGame } from './engine.js'

const random = () => 0.1
const withObject = (type, options = {}) => ({
  ...createGame(), nextSpawn: 1000,
  objects: [{ id: 1, lane: 1, distance: 1, type, ...options }],
})

describe('Neon Rush engine', () => {
  it('moves within three lanes and leaves its input untouched', () => {
    const initial = createGame()
    const moved = stepGame(initial, 0, ['left', 'left', 'left'])
    expect(moved.lane).toBe(0)
    expect(stepGame(moved, 0, ['right', 'right', 'right']).lane).toBe(2)
    expect(initial.lane).toBe(1)
    expect(initial.objects).toEqual([])
  })

  it('supports double jump, landing, and grounded sliding', () => {
    let game = stepGame(createGame(), 0, ['jump', 'jump', 'jump'])
    expect(game.jumps).toBe(2)
    expect(stepGame(game, 0, ['slide']).slideRemaining).toBe(0)
    game = stepGame(game, 1, [], random)
    expect(game.height).toBe(0)
    expect(game.jumps).toBe(0)
    game = stepGame(game, 0, ['slide', 'jump'])
    expect(game.slideRemaining).toBe(RULES.slideDuration)
    expect(game.jumps).toBe(0)
    expect(stepGame(game, 1, [], random).slideRemaining).toBe(0)
  })

  it('generates reproducible objects from injected random values', () => {
    const first = stepGame(createGame(), 2, [], random)
    const second = stepGame(createGame(), 2, [], random)
    expect(first).toEqual(second)
    expect(first.objects).toEqual([{ id: 1, lane: 0, distance: 80, type: 'coin' }, { id: 2, lane: 0, distance: 100, type: 'coin' }])
    expect(() => stepGame(createGame(), 1, [], () => 1)).toThrow(RangeError)
  })

  it('collects coins once and resolves obstacle types and lanes', () => {
    const coin = stepGame(withObject('coin'), 0.2, [], random)
    expect(coin.score).toBeCloseTo(coin.distance + 25)
    expect(coin.coins).toBe(1)
    expect(stepGame(coin, 0.2, [], random).coins).toBe(1)
    expect(coin.objects).toEqual([])
    expect(stepGame(withObject('wall'), 0.2, [], random).health).toBe(2)
    expect(stepGame(withObject('wall', { lane: 0 }), 0.2, [], random).health).toBe(3)
    expect(stepGame(withObject('low'), 0.2, [], random).health).toBe(2)
    expect(stepGame(withObject('low', { distance: 2 }), 0.3, ['jump'], random).health).toBe(3)
    expect(stepGame(withObject('high'), 0.2, [], random).health).toBe(2)
    expect(stepGame(withObject('high'), 0.2, ['slide'], random).health).toBe(3)
  })

  it('retains passed obstacles without repeated damage, then removes them behind the camera', () => {
    const hit = stepGame(withObject('wall'), 0.2, [], random)
    expect(hit.health).toBe(2)
    expect(hit.objects).toHaveLength(1)
    const passed = stepGame(hit, 0.5, [], random)
    expect(passed.health).toBe(2)
    expect(passed.objects).toHaveLength(1)
    expect(stepGame(passed, 2, [], random).objects).toEqual([])
    expect(withObject('wall').objects[0].resolved).toBeUndefined()
  })

  it('shoots only on command, targets the nearest enemy in lane, and respects cooldown', () => {
    const game = { ...createGame(), nextSpawn: 1000, objects: [
      { id: 1, lane: 1, distance: 20, type: 'drone' },
      { id: 2, lane: 1, distance: 30, type: 'brute' },
      { id: 3, lane: 0, distance: 10, type: 'drone' },
    ] }
    expect(stepGame(game, 0.1, [], random).objects).toEqual(game.objects)
    const shot = stepGame(game, 0, ['shoot', 'shoot'], random)
    expect(shot.shots).toBe(1)
    expect(shot.hits).toBe(1)
    expect(shot.enemiesDefeated).toBe(1)
    expect(shot.objects.map(object => object.id)).toEqual([2, 3])
    expect(game.objects).toHaveLength(3)
    const next = stepGame(stepGame(shot, 1, [], random), 0, ['shoot'], random)
    expect(next.objects.find(object => object.id === 2).health).toBe(1)
  })

  it('collects weapon pickups and advances through seven distance levels', () => {
    const pickup = stepGame(withObject('weapon'), 0.2, [], random)
    expect(pickup.weapon).toBe('blaster')
    expect(pickup.objects).toEqual([])
    const enemy = { ...pickup, objects: [{ id: 2, lane: 1, distance: 10, type: 'brute' }] }
    expect(stepGame(enemy, 0, ['shoot'], random).enemiesDefeated).toBe(1)
    expect(stepGame({ ...createGame(), distance: 2999, nextSpawn: 10000 }, 0.2, [], random).level).toBe(7)
    expect(stepGame({ ...createGame(), distance: 10000, nextSpawn: 20000 }, 0.2, [], random).level).toBe(7)
  })

  it('spawns enemy and weapon types and applies enemy collisions once', () => {
    const spawn = (roll, distance = 0) => {
      const values = [0.4, roll]
      return stepGame({ ...createGame(), distance, nextSpawn: distance + RULES.spawnAhead }, 0.01, [], () => values.shift())
    }
    expect(spawn(0.8).objects[0].type).toBe('weapon')
    expect(spawn(0.9).objects[0].type).toBe('drone')
    expect(spawn(0.99, 1000).objects[0].type).toBe('brute')
    const hit = stepGame(withObject('brute'), 0.2, [], random)
    expect(hit.health).toBe(2)
    expect(stepGame(hit, 0.2, [], random).health).toBe(2)
    expect(stepGame(withObject('weapon', { lane: 0 }), 0.2, [], random).weapon).toBe('pistol')
  })

  it('counts missed shots and ignores enemies outside the lane or range', () => {
    const game = { ...createGame(), objects: [
      { id: 1, lane: 0, distance: 5, type: 'drone' },
      { id: 2, lane: 1, distance: RULES.shotRange + 1, type: 'brute' },
      { id: 3, lane: 1, distance: 3, type: 'wall' },
    ] }
    const shot = stepGame(game, 0, ['shoot'], random)
    expect(shot.shots).toBe(1)
    expect(shot.hits).toBe(0)
    expect(shot.objects).toEqual(game.objects)
    expect(stepGame(shot, 0, ['shoot'], random).shots).toBe(1)
  })

  it('ends on zero health and advances score, speed and timed completion', () => {
    const dead = stepGame({ ...withObject('wall'), health: 1 }, 3, [], random)
    expect(dead.status).toBe('gameover')
    expect(dead.health).toBe(0)
    expect(stepGame(dead, 10, ['jump'], random)).toEqual(dead)
    const timed = stepGame(createGame({ mode: 'timed', duration: 2 }), 10, [], random)
    expect(timed.status).toBe('complete')
    expect(timed.elapsed).toBe(2)
    expect(timed.distance).toBeGreaterThan(20)
    expect(timed.speed).toBeGreaterThan(RULES.initialSpeed)
    expect(timed.score).toBeCloseTo(timed.distance)
  })

  it('rejects invalid configuration and inputs', () => {
    expect(() => createGame({ mode: 'unknown' })).toThrow()
    expect(() => createGame({ duration: 0 })).toThrow()
    expect(() => stepGame(createGame(), -1)).toThrow()
    expect(() => stepGame(createGame(), NaN)).toThrow()
    expect(() => stepGame(createGame(), 0, ['fly'])).toThrow()
  })
})