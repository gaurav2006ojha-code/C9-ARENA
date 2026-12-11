import { describe, expect, it, vi } from 'vitest'
import { Game } from './engine.js'

const game = options => new Game({ random: () => 0.5, ...options })

describe('Game', () => {
  it('spawns four enemy types with distinct movement and contact damage', () => {
    const g = game()
    expect(g.enemies.map(enemy => enemy.type)).toEqual(['drone', 'swift', 'tank', 'warrior'])
    const positions = {}
    for (const enemy of g.enemies) {
      enemy.x = 550; enemy.y = 300
      g.enemies = [enemy]
      g.update(0.1)
      positions[enemy.type] = { x: enemy.x, y: enemy.y, damage: enemy.damage }
    }
    expect(positions.swift.y).not.toBeCloseTo(300)
    expect(positions.tank.x).toBeGreaterThan(positions.drone.x)
    expect(positions.warrior.x).toBeLessThan(positions.drone.x)
    expect(new Set(Object.values(positions).map(position => position.damage)).size).toBe(4)
  })

  it('counts fired shots, hits and defeats, including misses and nonlethal hits', () => {
    const g = game()
    const enemy = { x: 460, y: 300, radius: 13, health: 50, speed: 0, damage: 10 }
    g.enemies = [enemy]
    expect([g.shots, g.hits, g.enemiesDefeated]).toEqual([0, 0, 0])
    g.update(0.01, { shoot: true, aimX: 400, aimY: 300 })
    expect(g.shots).toBe(0)
    g.update(0.12, { shoot: true, aimX: 800, aimY: 300 })
    expect([g.shots, g.hits, g.enemiesDefeated]).toEqual([1, 1, 0])
    g.update(0.2, { shoot: true, aimX: 800, aimY: 300 })
    expect([g.shots, g.hits, g.enemiesDefeated]).toEqual([2, 2, 1])
    expect(g.continueLevel()).toBe(true)
    g.update(0.25, { shoot: true, aimX: 400, aimY: 0 })
    expect(g.shots).toBeGreaterThan(2)
    expect([g.hits, g.enemiesDefeated]).toEqual([2, 1])
  })

  it('counts boss defeats before completion callbacks without counting duplicate hits', () => {
    const victory = vi.fn()
    const kill = vi.fn()
    const g = game({ startLevel: 20, callbacks: { victory, kill } })
    g.enemies = [{ x: 460, y: 300, radius: 28, health: 25, speed: 0, damage: 25, boss: true }]
    g.bullets = [1, 2].map(() => ({ x: 440, y: 300, vx: 600, vy: 0, radius: 3, damage: 25, life: 1 }))
    g.update(0.1)
    expect([g.hits, g.enemiesDefeated]).toEqual([1, 1])
    expect(kill).toHaveBeenCalledOnce()
    expect(victory).toHaveBeenCalledWith(1000, g)
    g.update(1, { shoot: true, aimX: 800, aimY: 300 })
    expect([g.shots, g.hits, g.enemiesDefeated]).toEqual([0, 1, 1])
  })

  it('moves diagonally at normalized speed and stops at walls and obstacles', () => {
    const g = game({ obstacles: [{ x: 450, y: 250, width: 20, height: 100 }] })
    g.enemies[0].speed = 0
    g.update(0.1, { right: true, down: true })
    expect(g.player.x).toBeCloseTo(400 + 22 / Math.sqrt(2), 4)
    expect(g.player.y).toBeCloseTo(300 + 22 / Math.sqrt(2), 4)
    g.update(1, { right: true })
    expect(g.player.x).toBeLessThanOrEqual(438)
  })

  it('fires toward world coordinates, damages enemies and scores combo kills', () => {
    const g = game()
    g.enemies = [1, 2].map(() => ({ x: 460, y: 300, radius: 13, health: 25, speed: 0, damage: 10 }))
    g.update(0.5, { shoot: true, aimX: 800, aimY: 300 })
    expect(g.score).toBe(300)
    expect(g.combo).toBe(2)
    expect(g.state).toBe('levelComplete')
    expect(g.particles.length).toBeGreaterThan(0)
  })

  it('blocks bullets on obstacles', () => {
    const g = game({ obstacles: [{ x: 430, y: 280, width: 10, height: 40 }] })
    const enemy = { x: 470, y: 300, radius: 13, health: 25, speed: 0, damage: 10 }
    g.enemies = [enemy]
    g.update(0.3, { shoot: true, aimX: 800, aimY: 300 })
    expect(enemy.health).toBe(25)
  })

  it('enemies pursue and deal damage with invulnerability, ending the game', () => {
    const onGameover = vi.fn()
    const g = game({ callbacks: { gameover: onGameover } })
    const enemy = { x: 450, y: 300, radius: 13, health: 100, speed: 100, damage: 60 }
    g.enemies = [enemy]
    g.update(0.4)
    expect(enemy.x).toBeLessThan(450)
    expect(g.player.health).toBe(40)
    g.update(0.8)
    expect(g.state).toBe('gameover')
    expect(onGameover).toHaveBeenCalledOnce()
    const time = g.time
    g.update(1)
    expect(g.time).toBe(time)
  })

  it('collects pickups and expires timed effects and combo', () => {
    const g = game()
    g.player.health = 90
    g.pickups.push({ x: 400, y: 300, radius: 9, type: 'health' }, { x: 400, y: 300, radius: 9, type: 'rapidFire' })
    g.combo = 2
    g.comboTimer = 0.1
    g.update(0.2)
    expect(g.player.health).toBe(100)
    expect(g.player.rapidFire).toBeGreaterThan(7)
    expect(g.pickups).toHaveLength(0)
    expect(g.combo).toBe(0)
  })

  it('collects energy coins and applies a temporary speed boost', () => {
    const g = game()
    g.enemies.forEach(enemy => { enemy.speed = 0 })
    g.pickups.push({ x: 400, y: 300, radius: 9, type: 'coin' }, { x: 400, y: 300, radius: 9, type: 'speed' })
    g.update(0.01)
    expect(g.score).toBe(25)
    expect(g.player.speedBoost).toBeGreaterThan(7)
    const x = g.player.x
    g.update(0.1, { right: true })
    expect(g.player.x - x).toBeCloseTo(33, 3)
  })

  it('completes each of twenty levels and wins only after the final boss', () => {
    const victory = vi.fn()
    const levelComplete = vi.fn()
    const g = game({ difficulty: 2, callbacks: { victory, levelComplete } })
    expect(g.enemies[0].health).toBe(80)
    for (let level = 1; level <= 20; level++) {
      expect(g.level).toBe(level)
      expect(g.enemies.some(enemy => enemy.boss)).toBe(level % 5 === 0)
      if (level % 5 === 0) expect(g.enemies).toHaveLength(1)
      g.enemies = []
      g.update(0.01)
      expect(g.state).toBe(level === 20 ? 'victory' : 'levelComplete')
      expect(levelComplete).toHaveBeenLastCalledWith(level, g)
      g.update(1)
      expect(g.level).toBe(level)
      if (level < 20) expect(g.continueLevel()).toBe(true)
    }
    expect(victory).toHaveBeenCalledOnce()
    expect(levelComplete).toHaveBeenCalledTimes(20)
    expect(g.continueLevel()).toBe(false)
  })

  it('validates starting levels and scales ordinary enemies and bosses', () => {
    for (const startLevel of [0, 21, 1.5, NaN, Infinity, '2']) expect(() => game({ startLevel })).toThrow(RangeError)
    const early = game({ startLevel: 1 }), late = game({ startLevel: 19 })
    expect(late.level).toBe(19)
    expect(late.enemies.length).toBeGreaterThan(early.enemies.length)
    expect(late.enemies[0].health).toBeGreaterThan(early.enemies[0].health)
    expect(late.enemies[0].speed).toBeGreaterThan(early.enemies[0].speed)
    const boss5 = game({ startLevel: 5 }).enemies[0], boss20 = game({ startLevel: 20 }).enemies[0]
    expect(boss20.health).toBeGreaterThan(boss5.health)
    expect(boss20.speed).toBeGreaterThan(boss5.speed)
  })

  it('continues only after completion, preserving player and run statistics', () => {
    const wave = vi.fn()
    const g = game({ startLevel: 7, callbacks: { wave } })
    expect(g.continueLevel()).toBe(false)
    const player = g.player
    player.health = 42; player.xp = 30
    g.score = 123; g.shots = 5; g.hits = 3; g.enemiesDefeated = 2; g.combo = 2; g.comboTimer = 3
    g.enemies = []
    g.update(0.01)
    const time = g.time
    expect(g.continueLevel()).toBe(true)
    expect(g.player).toBe(player)
    expect([player.health, player.xp, g.score, g.shots, g.hits, g.enemiesDefeated, g.combo, g.time]).toEqual([42, 30, 123, 5, 3, 2, 2, time])
    expect([g.level, g.state]).toEqual([8, 'playing'])
    expect(wave).toHaveBeenLastCalledWith(8, g)
    g.state = 'gameover'
    expect(g.continueLevel()).toBe(false)
  })

  it('rejects invalid time and difficulty', () => {
    expect(() => game({ difficulty: 0 })).toThrow(RangeError)
    expect(() => game().update(NaN)).toThrow(RangeError)
    expect(() => game().update(-1)).toThrow(RangeError)
  })

  it('swings only at enemies in range and in front, with a cooldown', () => {
    const g = game()
    const enemy = (x, y) => ({ x, y, radius: 10, health: 100, speed: 0, damage: 0 })
    const front = enemy(450, 300), behind = enemy(370, 300), far = enemy(500, 300)
    g.enemies = [front, behind, far]
    g.update(0.1, { sword: true, aimX: 800, aimY: 300 })
    expect([front.health, behind.health, far.health]).toEqual([60, 100, 100])
    g.update(0.45, { sword: true, aimX: 800, aimY: 300 })
    expect(front.health).toBe(20)
    expect([g.shots, g.hits]).toEqual([0, 0])
  })

  it('casts fire projectiles that respect obstacles and do not count as gunfire', () => {
    const g = game({ obstacles: [{ x: 430, y: 280, width: 10, height: 40 }] })
    const enemy = { x: 470, y: 300, radius: 13, health: 50, speed: 0, damage: 0 }
    g.enemies = [enemy]
    g.update(0.3, { spell: 'fire', aimX: 800, aimY: 300 })
    expect(enemy.health).toBe(50)
    g.obstacles = []
    g.update(1, { spell: 'fire', aimX: 800, aimY: 300 })
    expect(g.enemiesDefeated).toBe(1)
    expect([g.shots, g.hits, g.score, g.player.xp]).toEqual([0, 0, 100, 25])
  })

  it('targets the nearest enemy in the lightning cone and rejects invalid casts', () => {
    const spell = vi.fn()
    const g = game({ callbacks: { spell } })
    const enemy = (x, y) => ({ x, y, radius: 10, health: 100, speed: 0, damage: 0 })
    const near = enemy(480, 300), far = enemy(550, 300), side = enemy(400, 350)
    g.enemies = [far, side, near]
    g.update(0.01, { spell: 'ice', aimX: 800, aimY: 300 })
    g.update(0.01, { spell: 'lightning', aimX: 400, aimY: 300 })
    expect(spell).not.toHaveBeenCalled()
    g.update(0.1, { spell: 'lightning', aimX: 800, aimY: 300 })
    expect([near.health, far.health, side.health]).toEqual([40, 100, 100])
    expect(spell).toHaveBeenCalledOnce()
  })

  it('uses jump and dodge to avoid contact temporarily and respects obstacles', () => {
    const g = game({ obstacles: [{ x: 450, y: 250, width: 20, height: 100 }] })
    const enemy = { x: 400, y: 300, radius: 13, health: 100, speed: 0, damage: 10 }
    g.enemies = [enemy]
    g.update(0.1, { jump: true })
    expect(g.player.health).toBe(100)
    g.update(0.4)
    expect(g.player.health).toBe(90)
    g.player.invulnerability = 0
    enemy.x = g.player.x
    g.update(0.1, { dodge: true, right: true })
    expect(g.player.x).toBeLessThanOrEqual(438)
    expect(g.player.health).toBe(90)
    expect(g.player.dodgeCooldown).toBeGreaterThan(0)
  })

  it('awards XP once per defeat across attacks and levels independently of waves', () => {
    const xpLevel = vi.fn(), kill = vi.fn()
    const g = game({ callbacks: { xpLevel, kill } })
    g.player.xp = 75
    g.enemies = [{ x: 450, y: 300, radius: 10, health: 25, speed: 0, damage: 0 }]
    g.update(0.01, { sword: true, spell: 'lightning', aimX: 800, aimY: 300 })
    expect([g.player.xp, g.player.xpLevel, g.player.xpToNext]).toEqual([0, 2, 200])
    expect([g.enemiesDefeated, g.score, g.level]).toEqual([1, 100, 1])
    expect(xpLevel).toHaveBeenCalledWith(2, g)
    expect(kill).toHaveBeenCalledOnce()
  })
})