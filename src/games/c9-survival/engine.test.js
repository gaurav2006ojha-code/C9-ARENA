import { describe, expect, it, vi } from 'vitest'
import { resolvePlayerMovement, SOLID_FOOTPRINTS } from './collision.js'
import { createGame, MELEE, RULES, stepGame, WEAPONS } from './engine.js'

vi.mock('./collision.js', async importOriginal => ({ ...await importOriginal(), resolvePlayerMovement: vi.fn((x, y, nextX, nextY) => ({ x: nextX, y: nextY })) }))

const isolated = () => {
  const game = createGame()
  game.elapsed = 12
  game.nextBotId = RULES.bots
  game.loot = []
  game.bots.forEach(bot => { bot.health = 0 })
  game.bots[0] = { ...game.bots[0], x: 120, y: 100, health: 100 }
  game.bots.forEach(bot => { bot.ai.facing = Math.PI; bot.ai.patrolUntil = 1000 })
  return game
}

describe('C9 Survival engine', () => {
  it('runs configured wait and shrink stages with contained target circles', () => {
    const zone = { stages: [{ wait: 0.2, shrink: 0.4, x: 110, y: 100, radius: 50 }, { wait: 0.2, shrink: 0.2, x: 110, y: 110, radius: 20 }], damage: 5, damageInterval: 0.2 }
    const game = createGame({ zone })
    expect(game.zone).toMatchObject({ phase: 'wait', stage: 0, x: 100, radius: 100, nextX: 110, nextY: 100, nextRadius: 50, next: { x: 110, y: 100, radius: 50 }, remaining: 0.2, shrinking: false })
    const waiting = stepGame(game, 0.2)
    expect(waiting.zone).toMatchObject({ phase: 'shrink', x: 100, radius: 100, remaining: 0.4, shrinking: true })
    const middle = stepGame(waiting, 0.2)
    expect(middle.zone.x).toBeCloseTo(105)
    expect(middle.zone.radius).toBeCloseTo(75)
    expect(middle.zone.remaining).toBeCloseTo(0.2)
    const next = stepGame(middle, 0.2)
    expect(next.zone).toMatchObject({ phase: 'wait', stage: 1, x: 110, radius: 50, nextY: 110, nextRadius: 20, next: { x: 110, y: 110, radius: 20 }, shrinking: false })
    expect(next.zone.remaining).toBeCloseTo(0.2)
    const complete = stepGame(next, 0.4)
    expect(complete.zone).toMatchObject({ phase: 'complete', x: 110, y: 110, radius: 20, next: { x: 110, y: 110, radius: 20 }, remaining: 0, shrinking: false })
    expect(stepGame(game, 1)).toEqual(complete)
    expect(game.zone.x).toBe(100)
  })

  it('uses four moving default stages and progressively stronger interval damage', () => {
    const game = createGame()
    expect(game.zoneConfig.stages).toHaveLength(4)
    expect(game.zoneConfig.damageInterval).toBe(2)
    expect(game.zone.next).not.toMatchObject({ x: game.zone.x, y: game.zone.y })
    game.bots.forEach(bot => { bot.health = 0 })
    Object.assign(game.bots[0], { x: 100, y: 100, health: 100, cooldown: 10000 })
    Object.assign(game.player, { x: 0, y: 0 })
    let result = stepGame(game, 2)
    expect(result.player.health).toBe(80)
    result.elapsed = game.zoneConfig.stages[0].wait + game.zoneConfig.stages[0].shrink
    result.player.zoneExposure = 0
    result = stepGame(result, 2)
    expect(result.zone.stage).toBe(1)
    expect(result.player.health).toBe(55)
  })

  it('applies interval damage independently to outsiders and resets exposure on re-entry', () => {
    const game = createGame({ zone: { stages: [{ wait: 100, shrink: 1, x: 100, y: 100, radius: 50 }], damage: 7, damageInterval: 0.3 } })
    game.loot = []
    game.bots.forEach(bot => { bot.health = 0 })
    Object.assign(game.player, { x: 0, y: 0 })
    Object.assign(game.bots[0], { x: 0, y: 0, health: 100, cooldown: 100 })
    let result = stepGame(game, 0.2)
    expect(result.player.health).toBe(100)
    expect(result.bots[0].health).toBe(100)
    result = stepGame(result, 0.1)
    expect(result.player.health).toBe(93)
    expect(result.bots[0].health).toBe(93)
    expect(result.player.combatDamageTaken).toBe(0)
    result.player.x = 100; result.player.y = 100
    result = stepGame(result, 0.2)
    result.player.x = 0; result.player.y = 0
    expect(stepGame(result, 0.2).player.health).toBe(93)
    expect(stepGame(result, 0.3).player.health).toBe(86)
  })

  it('rejects invalid zone configuration', () => {
    for (const zone of [null, { damageInterval: 0 }, { damage: -1 }, { stages: [] }, { stages: [{ wait: 0, shrink: 1, x: 200, y: 100, radius: 50 }] }, { stages: [{ wait: 0, shrink: 0, x: 100, y: 100, radius: 50 }] }, { unknown: 1 }]) expect(() => createGame({ zone })).toThrow()
  })
  it('reserves the secondary slot for the pistol and fills only primary slots', () => {
    let game = isolated()
    expect(game.player.slots).toEqual([null, null, 'pistol'])
    game.loot = ['rifle', 'smg', 'shotgun'].map((weapon, id) => ({ id, type: 'weapon', weapon, x: 100, y: 100 }))
    game = stepGame(game, 0.1, { pickup: true })
    game = stepGame(game, 0.1)
    game = stepGame(game, 0.1, { pickup: true })
    expect(game.player.slots).toEqual(['rifle', 'smg', 'pistol'])
    game = stepGame(stepGame(game, 0.1), 0.1, { pickup: true })
    expect(game.loot).toHaveLength(1)
  })

  it('collects only matching owned ammunition up to capacity, including unequipped weapons', () => {
    const game = isolated()
    game.player.inventory.rifle = { ammo: 1, reserve: WEAPONS.rifle.reserve - 2 }
    game.player.slots[0] = 'rifle'
    game.loot = [{ id: 1, type: 'ammo', weapon: 'shotgun', x: 100, y: 100 }, { id: 2, type: 'ammo', weapon: 'rifle', x: 101, y: 100 }]
    const picked = stepGame(game, 0.1, { pickup: true })
    expect(picked.player.inventory.rifle.reserve).toBe(WEAPONS.rifle.reserve)
    expect(picked.player.reserve).toBe(WEAPONS.pistol.reserve)
    expect(picked.loot.map(item => item.id)).toEqual([1])
  })

  it('spawns valid identifiable loot and heals according to its variety', () => {
    for (const seed of [0, 1, 42, 123]) {
      const game = createGame({ seed })
      expect(new Set(game.loot.map(item => item.id)).size).toBe(game.loot.length)
      expect(new Set(game.loot.filter(item => item.type === 'health').map(item => item.amount))).toEqual(new Set([25, 50, 75]))
      for (const item of game.loot) {
        expect(SOLID_FOOTPRINTS.some(box => Math.abs(item.x - box.x) <= box.halfX && Math.abs(item.y - box.y) <= box.halfY)).toBe(false)
        if (item.type === 'ammo') expect(Object.hasOwn(WEAPONS, item.weapon)).toBe(true)
      }
    }
    for (const amount of [25, 50, 75]) {
      const game = isolated()
      game.player.health = 10
      game.bots[0].cooldown = 10
      game.loot = [{ id: 1, type: 'health', amount, x: 100, y: 100 }]
      expect(stepGame(game, 0.1, { pickup: true }).player.health).toBe(10 + amount)
    }
  })

  it('fires semiautomatic weapons once per trigger press and automatic weapons while held', () => {
    for (const name of ['pistol', 'sniper', 'shotgun', 'rifle', 'smg']) {
      const game = isolated()
      game.bots[0].cooldown = 100
      game.player.inventory[name] = { ammo: WEAPONS[name].magazine, reserve: WEAPONS[name].reserve }
      const held = stepGame(game, 2, { weapon: name, shoot: true, aimX: 0, aimY: 0 })
      expect(held.player.shots).toBe(['pistol', 'sniper', 'shotgun'].includes(name) ? 1 : Math.min(WEAPONS[name].magazine, Math.floor((1.9 + 1e-9) / WEAPONS[name].cooldown) + 1))
      const released = stepGame(held, 1)
      if (released.player.ammo > 0) expect(stepGame(released, 0.1, { shoot: true }).player.shots).toBe(released.player.shots + 1)
    }
  })
  it('keeps drop ids unique and applies matching ammo capacity to bots', () => {
    const game = isolated()
    game.loot = [{ id: 100, type: 'ammo', weapon: 'pistol', x: game.bots[0].x, y: game.bots[0].y }]
    game.bots[0].ammo = 1
    game.bots[0].reserve = WEAPONS.pistol.reserve - 1
    game.bots[0].cooldown = 10
    const dropped = stepGame(game, 0.1, { drop: true })
    expect(dropped.player.weapon).toBeNull()
    expect(dropped.loot.find(item => item.type === 'weapon').id).toBeGreaterThan(100)
    expect(dropped.bots[0].reserve).toBe(WEAPONS.pistol.reserve)
  })
  it('configures weapons and validates configuration and new controls', () => {
    const game = createGame({ weapons: { pistol: { magazine: 3, reserve: 1 }, smg: { damage: 22 } } })
    expect(game.player.ammo).toBe(3)
    expect(game.bots[0].ammo).toBe(3)
    expect(game.weapons.smg.damage).toBe(22)
    expect(() => createGame({ weapons: { smg: { magazine: 0 } } })).toThrow()
    expect(() => createGame({ weapons: { other: {} } })).toThrow()
    expect(() => stepGame(game, 0.1, { aimX: 1 })).toThrow()
    expect(() => stepGame(game, 0.1, { slot: 3 })).toThrow()
    expect(() => stepGame(game, 0.1, { pickup: 1 })).toThrow()
  })

  it('picks the nearest eligible item once per press and drops and recovers ammunition', () => {
    const game = isolated()
    game.loot = [{ id: 1, type: 'weapon', weapon: 'rifle', x: 102, y: 100 }, { id: 2, type: 'weapon', weapon: 'smg', x: 101, y: 100 }]
    expect(stepGame(game, 0.1).loot).toHaveLength(2)
    const picked = stepGame(game, 0.3, { pickup: true })
    expect(picked.player.slots).toEqual(['smg', null, 'pistol'])
    expect(picked.loot).toHaveLength(1)
    const selected = stepGame(picked, 0.1, { slot: 0, shoot: true, aimX: 0, aimY: 0 })
    expect(selected.player.ammo).toBe(WEAPONS.smg.magazine - 1)
    const dropped = stepGame(selected, 0.1, { drop: true })
    expect(dropped.player.weapon).toBe('pistol')
    expect(dropped.player.slots).toEqual([null, null, 'pistol'])
    expect(dropped.loot.find(item => item.weapon === 'smg').ammo).toBe(WEAPONS.smg.magazine - 1)
    const recovered = stepGame(dropped, 0.1, { pickup: true })
    expect(recovered.player.inventory.smg.ammo).toBe(WEAPONS.smg.magazine - 1)
    expect(game.player.slots).toEqual([null, null, 'pistol'])
  })

  it('fires along a direction at the nearest hit and respects obstacles', () => {
    const game = isolated()
    Object.assign(game.bots[0], { x: 110, y: 100, cooldown: 10 })
    Object.assign(game.bots[1], { x: 115, y: 100, health: 100, cooldown: 10 })
    const hit = stepGame(game, 0.1, { shoot: true, aimX: 5, aimY: 0, targetId: 1 })
    expect(hit.bots[0].health).toBe(75)
    expect(hit.bots[1].health).toBe(100)
    expect(stepGame(game, 0.1, { shoot: true, aimX: 0, aimY: 0, targetId: 0 }).bots[0].health).toBe(100)
    const box = SOLID_FOOTPRINTS[0]
    Object.assign(game.player, { x: box.x - box.halfX - 2, y: box.y })
    Object.assign(game.bots[0], { x: box.x + box.halfX + 2, y: box.y })
    game.bots[1].health = 0
    expect(stepGame(game, 0.1, { shoot: true, aimX: 1, aimY: 0 }).bots[0].health).toBe(100)
  })

  it('uses authoritative shot hits and reports actual damage independently of fallback geometry', () => {
    const game = isolated()
    const box = SOLID_FOOTPRINTS[0]
    Object.assign(game.player, { x: box.x - box.halfX - 2, y: box.y })
    Object.assign(game.bots[0], { x: box.x + box.halfX + 2, y: box.y, health: 12, cooldown: 100 })
    Object.assign(game.bots[1], { x: 190, y: 190, health: 100, cooldown: 100 })
    const hit = stepGame(game, 0.1, { shoot: true, shotHitId: 0, aimX: 0, aimY: 0 })
    expect(hit.bots[0].health).toBe(0)
    expect(hit.player.kills).toBe(1)
    expect(hit.player.shotResults).toEqual([{ serial: 1, hitId: 0, damage: 12, healthBefore: 12, healthAfter: 0 }])
    expect(game.player.shotResults).toEqual([])
    const miss = stepGame(game, 0.1, { shoot: true, shotHitId: null, targetId: 0 })
    expect(miss.bots[0].health).toBe(12)
    expect(miss.player.shotResults[0]).toEqual({ serial: 1, hitId: null, damage: 0, healthBefore: null, healthAfter: null })
  })

  it('records every automatic shot across ticks and never damages dead or unknown targets', () => {
    const game = isolated()
    game.bots[0].health = 15
    game.bots[0].cooldown = 100
    Object.assign(game.bots[1], { x: 190, y: 190, health: 100, cooldown: 100 })
    game.player.inventory.smg = { ammo: 20, reserve: 40 }
    const input = { weapon: 'smg', shoot: true, shotHitId: 0 }
    const result = stepGame(game, 0.3, input)
    expect(result.player.ammo).toBe(17)
    expect(result.player.shots).toBe(3)
    expect(result.player.hits).toBe(2)
    expect(result.player.kills).toBe(1)
    expect(result.player.shotResults).toEqual([
      { serial: 1, hitId: 0, damage: 10, healthBefore: 15, healthAfter: 5 },
      { serial: 2, hitId: 0, damage: 5, healthBefore: 5, healthAfter: 0 },
      { serial: 3, hitId: null, damage: 0, healthBefore: null, healthAfter: null },
    ])
    let split = game
    for (let i = 0; i < 3; i++) split = stepGame(split, 0.1, input)
    expect(split).toEqual(result)
    const unknown = stepGame(game, 0.1, { shoot: true, shotHitId: 999 })
    expect(unknown.player.shotResults[0].hitId).toBeNull()
    expect(unknown.player.ammo).toBe(5)
  })

  it('records only valid fired shots, validates authoritative ids, and retains fallback', () => {
    const game = isolated()
    game.bots[0].cooldown = 100
    for (const id of [-1, 1.5, '0', NaN]) expect(() => stepGame(game, 0.1, { shotHitId: id })).toThrow()
    for (const changes of [{ ammo: 0 }, { cooldown: 1 }, { reload: 1 }, { weapon: null }]) {
      const state = structuredClone(game)
      Object.assign(state.player, changes)
      const result = stepGame(state, 0.1, { shoot: true, shotHitId: 0 })
      expect(result.player.shotResults).toEqual([])
      expect(result.player.ammo).toBe(state.player.ammo)
    }
    const fallback = stepGame(game, 0.1, { shoot: true, targetId: 0 })
    expect(fallback.player.shotResults[0]).toEqual({ serial: 1, hitId: 0, damage: 25, healthBefore: 100, healthAfter: 75 })
    expect(stepGame(game, 0.05, { shoot: true, shotHitId: 0 }).player.shotResults).toEqual([])
  })
  it('accelerates, decelerates, normalizes diagonals and supports configurable sprint', () => {
    const game = createGame({ movement: { acceleration: 20, deceleration: 10, sprintMultiplier: 2 } })
    const first = stepGame(game, 0.1, { moveX: 1, moveY: 1 })
    expect(Math.hypot(first.player.velocityX, first.player.velocityY)).toBeCloseTo(2)
    expect(first.player.x - 100).toBeCloseTo(first.player.y - 100)
    const stopped = stepGame(first, 0.1)
    expect(Math.hypot(stopped.player.velocityX, stopped.player.velocityY)).toBeCloseTo(1)
    const running = stepGame(game, 1, { moveX: 1, sprint: true })
    expect(running.player.velocityX).toBeCloseTo(20)
    expect(running.player.movementMode).toBe('sprint')
    expect(() => createGame({ movement: { acceleration: -1 } })).toThrow()
    expect(() => stepGame(game, 0.1, { sprint: 1 })).toThrow()
  })

  it('jumps once per press, lands on flat ground, and smooths facing', () => {
    const game = createGame()
    const jumped = stepGame(game, 0.1, { jump: true, moveX: 1 })
    expect(jumped.player.height).toBeGreaterThan(0)
    expect(jumped.player.verticalVelocity).toBeGreaterThan(0)
    expect(jumped.player.movementMode).toBe('jump')
    expect(jumped.player.facing).toBeGreaterThan(0)
    expect(jumped.player.facing).toBeLessThan(Math.PI / 2)
    const landed = stepGame(jumped, 3, { jump: true })
    expect(landed.player.height).toBe(0)
    expect(landed.player.verticalVelocity).toBe(0)
    expect(stepGame(landed, 0.1, { jump: true }).player.height).toBe(0)
    expect(stepGame(stepGame(landed, 0.1), 0.1, { jump: true }).player.height).toBeGreaterThan(0)
  })

  it('passes proposed movement to collision and freezes movement when paused or eliminated', () => {
    const game = createGame()
    resolvePlayerMovement.mockClear()
    resolvePlayerMovement.mockImplementationOnce((x, y) => ({ x, y }))
    const blocked = stepGame(game, 0.1, { moveX: 1 })
    expect(resolvePlayerMovement).toHaveBeenCalledWith(100, 100, 101, 100)
    expect(blocked.player.x).toBe(100)
    const paused = { ...blocked, status: 'paused' }
    expect(stepGame(paused, 1, { jump: true, moveX: 1 })).toEqual(paused)
    const dead = createGame()
    dead.player.health = 0
    expect(stepGame(dead, 0.1, { jump: true, moveX: 1 }).player.x).toBe(100)
  })

  it('keeps airborne sprint physics deterministic across partial ticks and turns the shortest way', () => {
    const game = createGame({ movement: { acceleration: 25, deceleration: 15 } })
    game.player.facing = Math.PI - 0.05
    const input = { moveX: -0.1, moveY: -1, sprint: true, jump: true }
    const whole = stepGame(game, 0.6, input)
    let split = game
    for (let i = 0; i < 12; i++) split = stepGame(split, 0.05, input)
    expect(split).toEqual(whole)
    const turned = stepGame(game, 0.1, input)
    expect(turned.player.facing).toBeGreaterThan(game.player.facing)
    expect(turned.player.facing - game.player.facing).toBeLessThan(0.2)
    expect(game.player.height).toBe(0)
    expect(() => stepGame(game, 0.1, { jump: null })).toThrow()
    expect(() => createGame({ movement: { gravity: 0 } })).toThrow()
  })
  it('survives 60 seconds without attacking in reproducible seeded games', () => {
    for (const seed of [0, 1, 42, 123, 0xffffffff]) {
      const initial = createGame({ seed })
      const result = stepGame(initial, 60)
      expect(result.status).toBe('running')
      expect(result.player.health).toBeGreaterThan(0)
      expect(stepGame(initial, 60)).toEqual(result)
    }
  }, 20000)

  it('starts with twenty bots and declares victory when all are eliminated', () => {
    const game = createGame({ seed: 42 })
    expect(game.bots).toHaveLength(20)
    expect(game.bots.filter(bot => bot.health > 0).length + (game.player.health > 0 ? 1 : 0)).toBe(21)
    game.bots.forEach(bot => { bot.health = 0 })
    expect(stepGame(game, 0.1).status).toBe('victory')
  })

  it('blocks combat damage during spawn and hit protection but not zone damage', () => {
    const game = createGame()
    game.loot = []
    Object.assign(game.bots[0], { x: 102, y: 100 })
    game.bots[1].health = 0
    game.bots.slice(1).forEach(bot => { bot.health = 0 })
    game.bots[0].ai.facing = Math.PI
    const protectedState = stepGame(game, 11.9)
    expect(protectedState.player.health).toBe(100)
    protectedState.bots[0].cooldown = 0
    Object.assign(protectedState.bots[0], { x: 102, y: 100 })
    protectedState.bots[0].ai.facing = Math.PI
    const hit = stepGame(protectedState, 0.1)
    expect(hit.player.health).toBeLessThan(100)
    expect(hit.player.lastHitAt).toBeGreaterThanOrEqual(12)
    const health = hit.player.health
    const protectedAgain = stepGame(hit, 0.5)
    expect(protectedAgain.player.health).toBe(health)
    const outside = createGame()
    outside.player.x = 0
    outside.player.y = 0
    expect(stepGame(outside, 2).player.health).toBe(80)
  })

  it('applies hit protection until its boundary and exposes actual damage feedback', () => {
    const game = isolated()
    const first = stepGame(game, 0.1)
    expect(first.player.lastHitAt).toBe(first.elapsed)
    expect(first.player.combatDamageTaken).toBe(WEAPONS.pistol.damage * RULES.botDamageScale)
    first.bots[0].cooldown = 0
    const blocked = stepGame(first, 1.4)
    expect(blocked.player.health).toBe(first.player.health)
    expect(blocked.player.combatDamageTaken).toBe(first.player.combatDamageTaken)
    blocked.bots[0].cooldown = 0
    const second = stepGame(blocked, 0.1)
    expect(second.player.health).toBeLessThan(blocked.player.health)
    expect(second.player.lastHitAt).toBe(second.elapsed)
  })

  it('allows victory after the last elimination and resets everything on restart', () => {
    const game = createGame({ seed: 42 })
    game.bots.forEach(bot => { bot.health = 0 })
    game.bots[0].health = 100
    const remaining = stepGame(game, RULES.tick)
    expect(remaining.status).toBe('running')
    remaining.bots[0].health = 0
    expect(stepGame(remaining, RULES.tick).status).toBe('victory')
    expect(createGame({ seed: 42 })).toEqual(createGame({ seed: 42 }))
    expect(createGame({ seed: 42 }).player.lastHitAt).toBeNull()
    expect(createGame({ seed: 42 }).nextBotId).toBe(RULES.initialBots)
  })

  it('retains health pickups at full health and caps healing without resetting hit protection', () => {
    const game = isolated()
    game.bots[0].cooldown = 10
    game.player.invulnerableUntil = 20
    game.loot = [{ id: 1, x: 100, y: 100, type: 'health' }]
    const full = stepGame(game, 0.1)
    expect(full.loot).toHaveLength(1)
    full.player.health = 90
    const healed = stepGame(full, 0.1, { pickup: true })
    expect(healed.player.health).toBe(100)
    expect(healed.loot).toHaveLength(0)
    expect(healed.player.invulnerableUntil).toBe(20)
  })
  it('creates twenty bots and reproducible seeded worlds', () => {
    expect(createGame({ seed: 42 })).toEqual(createGame({ seed: 42 }))
    expect(createGame({ seed: 42 }).bots).toHaveLength(RULES.initialBots)
    expect(createGame({ seed: 42 }).bots).not.toEqual(createGame({ seed: 43 }).bots)
    expect(createGame().loot).toHaveLength(30)
  })

  it('spawns bots safely inside the zone and away from the player', () => {
    for (const seed of [0, 1, 42, 123, 0xffffffff]) {
      const game = createGame({ seed })
      for (const bot of game.bots) {
        expect(Math.hypot(bot.x - game.player.x, bot.y - game.player.y)).toBeGreaterThanOrEqual(2)
        expect(Math.hypot(bot.x - game.zone.x, bot.y - game.zone.y)).toBeLessThanOrEqual(game.zone.radius)
      }
    }
  })

  it('separates seeded bot spawns and keeps every bot alive through the first tick', () => {
    for (let seed = 0; seed < 100; seed++) {
      const game = createGame({ seed })
      for (let i = 0; i < game.bots.length; i++) {
        for (let j = i + 1; j < game.bots.length; j++) {
          expect(Math.hypot(game.bots[i].x - game.bots[j].x, game.bots[i].y - game.bots[j].y)).toBeGreaterThanOrEqual(2)
        }
      }
      expect(stepGame(game, RULES.tick).bots.filter(bot => bot.health > 0)).toHaveLength(RULES.initialBots)
    }
  })

  it('protects the player from bot attacks without stopping other combat', () => {
    const game = isolated()
    game.elapsed = 0
    Object.assign(game.bots[0], { x: 102, y: 100 })
    Object.assign(game.bots[1], { x: 103, y: 100, health: 100, cooldown: 10 })
    game.bots[0].ai.facing = 0
    const opening = stepGame(game, 0.1, { shoot: true, targetId: 0 })
    expect(opening.player.health).toBe(RULES.health)
    expect(opening.bots[0].health).toBe(RULES.health - WEAPONS.pistol.damage)
    expect(opening.bots[1].health).toBeLessThan(RULES.health)

    const boundary = isolated()
    boundary.elapsed = 11.8
    Object.assign(boundary.bots[0], { x: 102, y: 100 })
    const protectedTick = stepGame(boundary, 0.1)
    expect(protectedTick.player.health).toBe(RULES.health)
    protectedTick.bots[0].cooldown = 0
    const unprotectedTick = stepGame(protectedTick, 0.1)
    expect(unprotectedTick.player.health).toBeLessThan(RULES.health)
  })

  it('does not detect the player before the twelve-second grace boundary', () => {
    const game = isolated()
    game.elapsed = 11.8
    Object.assign(game.bots[0], { x: 102, y: 100 })
    game.bots[0].ai.facing = Math.PI
    const before = stepGame(game, 0.1)
    expect(before.bots[0].ai.targetId).toBeNull()
    expect(before.bots[0].shots).toBe(0)
    Object.assign(before.bots[0], { x: 102, y: 100 })
    before.bots[0].ai.facing = Math.PI
    const boundary = stepGame(before, 0.1)
    expect(boundary.bots[0].ai.targetId).toBe('player')
    expect(boundary.player.health).toBeLessThan(100)
  })

  it('lets an ammunition-starved bot approach and melee', () => {
    const game = isolated()
    Object.assign(game.bots[0], { x: 120, ammo: 0, reserve: 0 })
    const result = stepGame(game, 2)
    expect(result.player.health).toBeLessThan(RULES.health)
  })

  it('switches an empty bot weapon to a usable pickup', () => {
    const game = isolated()
    Object.assign(game.bots[0], { ammo: 0, reserve: 0 })
    game.bots[0].inventory.rifle = { ammo: 2, reserve: 0 }
    const result = stepGame(game, 0.1)
    expect(result.bots[0].weapon).toBe('rifle')
    expect(result.player.health).toBe(RULES.health - WEAPONS.rifle.damage * RULES.botDamageScale)
    expect(result.bots[0].inventory.pistol.ammo).toBe(0)
  })

  it('spawns, collects and fires the sniper at long range', () => {
    expect(createGame().loot.some(item => item.weapon === 'sniper')).toBe(true)
    const game = isolated()
    Object.assign(game.bots[0], { x: 170, cooldown: 10 })
    game.loot = [{ id: 1, x: 100, y: 100, type: 'weapon', weapon: 'sniper' }]
    const picked = stepGame(game, 0.1, { pickup: true })
    const fired = stepGame(picked, 0.1, { weapon: 'sniper', shoot: true, targetId: 0 })
    expect(fired.player.ammo).toBe(WEAPONS.sniper.magazine - 1)
    expect(fired.bots[0].health).toBe(RULES.health - WEAPONS.sniper.damage)
  })

  it('does not collect health after being eliminated', () => {
    const game = isolated()
    game.player.health = 0
    game.loot = [{ id: 1, x: 100, y: 100, type: 'health' }]
    const result = stepGame(game, 0.1)
    expect(result.status).toBe('defeat')
    expect(result.player.health).toBe(0)
    expect(result.loot).toHaveLength(1)
  })

  it('runs fixed ticks deterministically without mutating its input', () => {
    const initial = createGame({ seed: 123 })
    const snapshot = structuredClone(initial)
    const input = { moveX: 1, moveY: 1 }
    const whole = stepGame(initial, 1, input)
    let split = initial
    for (let i = 0; i < 10; i++) split = stepGame(split, 0.1, input)
    expect(split.player).toEqual(whole.player)
    expect(split.bots).toEqual(whole.bots)
    expect(initial).toEqual(snapshot)
    expect(Math.hypot(whole.player.x - 100, whole.player.y - 100)).toBeCloseTo(10)
    expect(stepGame(initial, 0.05, input).elapsed).toBe(0)
    expect(stepGame(stepGame(initial, 0.05, input), 0.05, input).elapsed).toBe(0.1)
  })

  it('clamps movement to the map', () => {
    const game = isolated()
    game.player.x = 199.9
    game.player.y = 0.1
    const result = stepGame(game, 0.1, { moveX: 1, moveY: -1 })
    expect(result.player.x).toBe(200)
    expect(result.player.y).toBe(0)
  })

  it('shoots in range, respects cooldown and awards kills', () => {
    const game = isolated()
    game.bots[0].health = 25
    const result = stepGame(game, 0.1, { shoot: true, targetId: 0 })
    expect(result.bots[0].health).toBe(0)
    expect(result.player.kills).toBe(1)
    expect(result.status).toBe('victory')
    expect(stepGame(result, 10)).toEqual(result)
    const miss = isolated()
    miss.bots[0].x = 180
    const fired = stepGame(miss, 0.2, { shoot: true, targetId: 0 })
    expect(fired.player.ammo).toBe(RULES.magazine - 1)
    expect(fired.bots[0].health).toBe(100)
  })

  it('reloads from reserve, prevents firing while reloading and collects loot once', () => {
    const game = isolated()
    game.bots[0].x = 190
    game.player.ammo = 0
    game.player.reserve = 2
    game.player.health = 80
    game.loot = [{ id: 1, x: 100, y: 100, type: 'health' }, { id: 2, x: 100, y: 100, type: 'ammo', weapon: 'pistol' }]
    const healthPicked = stepGame(game, 0.1, { pickup: true })
    const released = stepGame(healthPicked, 0.1)
    const started = stepGame(released, 0.1, { reload: true, shoot: true, pickup: true })
    expect(started.player.ammo).toBe(0)
    expect(started.player.health).toBe(100)
    expect(started.player.reserve).toBe(8)
    expect(started.loot).toEqual([])
    const loaded = stepGame(started, 2)
    expect(loaded.player.ammo).toBe(6)
    expect(loaded.player.reserve).toBe(2)
  })

  it('shrinks the zone, damages outsiders and reports defeat', () => {
    const game = isolated()
    game.elapsed = game.zoneConfig.stages.reduce((time, stage) => time + stage.wait + stage.shrink, 0)
    game.player.x = 0
    game.player.y = 0
    game.player.health = 1
    const result = stepGame(game, 2)
    expect(result.zone.radius).toBe(RULES.zoneEnd)
    expect(result.player.health).toBe(0)
    expect(result.status).toBe('defeat')
  })

  it('lets bots move, fight and reload', () => {
    const game = isolated()
    game.bots[0].x = 150
    const moved = stepGame(game, 1)
    expect(moved.bots[0].x).toBeLessThan(150)
    const fighting = isolated()
    fighting.bots[0].ammo = 0
    const reloading = stepGame(fighting, 0.1)
    expect(reloading.bots[0].reload).toBe(RULES.reloadTime)
    const shot = stepGame(reloading, 2.1)
    expect(shot.player.health).toBeLessThan(100)
  })

  it('collects weapons once, switches without losing ammunition and cancels reload', () => {
    const game = isolated()
    game.bots[0].x = 190
    game.player.ammo = 2
    game.loot = [{ id: 1, x: 100, y: 100, type: 'weapon', weapon: 'rifle' }, { id: 2, x: 100, y: 100, type: 'weapon', weapon: 'rifle' }]
    const picked = stepGame(game, 0.1, { reload: true, pickup: true })
    expect(picked.loot).toHaveLength(1)
    expect(picked.player.reload).toBe(RULES.reloadTime)
    const switched = stepGame(picked, 0.1, { weapon: 'rifle', shoot: true })
    expect(switched.player.reload).toBe(0)
    expect(switched.player.ammo).toBe(WEAPONS.rifle.magazine - 1)
    const back = stepGame(switched, 0.1, { weapon: 'pistol' })
    expect(back.player.ammo).toBe(2)
    expect(back.player.inventory.rifle.ammo).toBe(WEAPONS.rifle.magazine - 1)
    expect(game.player.inventory).toEqual({ pistol: { ammo: 6, reserve: 18 } })
    expect(stepGame(game, 0.1, { weapon: 'shotgun' }).player.weapon).toBe('pistol')
  })

  it('uses weapon-specific range, damage and reload capacity', () => {
    const game = isolated()
    game.bots[0].x = 145
    game.bots[0].cooldown = 10
    game.player.inventory.rifle = { ammo: 1, reserve: 3 }
    const fired = stepGame(game, 0.1, { weapon: 'rifle', shoot: true, targetId: 0 })
    expect(fired.bots[0].health).toBe(100 - WEAPONS.rifle.damage)
    const loaded = stepGame(stepGame(fired, 0.1, { reload: true }), WEAPONS.rifle.reloadTime)
    expect(loaded.player.ammo).toBe(3)
    expect(loaded.player.reserve).toBe(0)
  })

  it('melees at close range, shares cooldown, and awards a kill only once', () => {
    const game = isolated()
    game.bots[0].x = 102
    game.bots[0].health = MELEE.damage
    const result = stepGame(game, 0.1, { melee: true, shoot: true, targetId: 0 })
    expect(result.bots[0].health).toBe(0)
    expect(result.player.ammo).toBe(RULES.magazine)
    expect(result.player.kills).toBe(1)
    const miss = isolated()
    const missed = stepGame(miss, 0.1, { melee: true, targetId: 0 })
    expect(missed.bots[0].health).toBe(100)
    expect(stepGame(missed, 0.1, { shoot: true, targetId: 0 }).player.ammo).toBe(RULES.magazine)
  })

  it('counts only the player’s own shots and hits, including misses', () => {
    const game = isolated()
    game.bots[0].x = 110
    game.bots[0].cooldown = 10
    const hit = stepGame(game, 0.1, { shoot: true, targetId: 0 })
    expect(hit.player.shots).toBe(1)
    expect(hit.player.hits).toBe(1)
    const miss = stepGame(stepGame(hit, 0.5), 0.1, { shoot: true })
    expect(miss.player.shots).toBe(2)
    expect(miss.player.hits).toBe(1)
    expect(game.player.shots).toBe(0)
  })

  it('uses distinct bot tactics and prioritizes the zone', () => {
    const game = isolated()
    game.bots[0].health = 0
    for (const id of [1, 2]) Object.assign(game.bots[id], { x: id === 1 ? 110 : 90, y: 100, health: 100, cooldown: 10 })
    const result = stepGame(game, 0.1)
    expect(result.bots[1].y).not.toBe(100)
    expect(result.bots[2].x).toBeLessThan(90)
    const outside = isolated()
    outside.elapsed = RULES.zoneDelay + RULES.zoneDuration
    outside.bots[0].x = 150
    const returned = stepGame(outside, 0.1)
    expect(returned.bots[0].x).toBeLessThan(150)
  })

  it('keeps combat deterministic across tick partitions and copies inventories', () => {
    const game = isolated()
    game.player.inventory.shotgun = { ammo: 4, reserve: 12 }
    const snapshot = structuredClone(game)
    const input = { weapon: 'shotgun', shoot: true, targetId: 0 }
    const whole = stepGame(game, 1, input)
    let split = game
    for (let i = 0; i < 10; i++) split = stepGame(split, 0.1, input)
    expect(split).toEqual(whole)
    expect(game).toEqual(snapshot)
    expect(() => stepGame(game, 0.1, { weapon: 'unknown' })).toThrow()
    expect(() => stepGame(game, 0.1, { melee: 1 })).toThrow()
  })

  it('rejects invalid seeds, time and controls', () => {
    expect(() => createGame({ seed: -1 })).toThrow()
    expect(() => createGame({ seed: 1.5 })).toThrow()
    expect(() => stepGame(createGame(), -1)).toThrow()
    expect(() => stepGame(createGame(), Infinity)).toThrow()
    expect(() => stepGame(createGame(), 1, { moveX: 2 })).toThrow()
    expect(() => stepGame(createGame(), 1, { shoot: 1 })).toThrow()
    expect(() => stepGame(createGame(), 1, { targetId: 20 })).toThrow()
  })

  it('creates twenty distinct valid separated initial spawns across seeds', () => {
    for (let seed = 0; seed < 100; seed++) {
      const game = createGame({ seed })
      for (const bot of game.bots) {
        expect(bot.x).toBeGreaterThanOrEqual(0)
        expect(bot.x).toBeLessThanOrEqual(RULES.size)
        expect(bot.y).toBeGreaterThanOrEqual(0)
        expect(bot.y).toBeLessThanOrEqual(RULES.size)
        expect(Math.hypot(bot.x - game.zone.x, bot.y - game.zone.y)).toBeLessThanOrEqual(game.zone.radius)
        expect(SOLID_FOOTPRINTS.some(box => Math.abs(bot.x - box.x) < box.halfX && Math.abs(bot.y - box.y) < box.halfY)).toBe(false)
        for (const other of game.bots.filter(other => other.id < bot.id)) expect(Math.hypot(bot.x - other.x, bot.y - other.y)).toBeGreaterThanOrEqual(2)
      }
      expect(game.nextBotId).toBe(20)
      expect(new Set(game.bots.map(bot => bot.id)).size).toBe(20)
    }
  })

  it('detects only in view and line of sight, searches last sighting, then patrols', () => {
    const game = isolated()
    const bot = game.bots[0]
    bot.ai.facing = 0
    expect(stepGame(game, 0.1).bots[0].ai.mode).toBe('patrol')
    bot.ai.facing = Math.PI
    const seen = stepGame(game, 0.1)
    expect(seen.bots[0].ai.mode).toBe('attack')
    expect(seen.bots[0].ai.targetId).toBe('player')
    expect(game.bots[0].ai.lastSeen).toBeNull()
    seen.player.x = 190
    const lost = stepGame(seen, 0.1)
    expect(lost.bots[0].ai.mode).toBe('search')
    expect(lost.bots[0].ai.lastSeen).toEqual({ x: 100, y: 100 })
    expect(stepGame(lost, 4).bots[0].ai.mode).toBe('patrol')

    const box = SOLID_FOOTPRINTS[0]
    const hidden = isolated()
    Object.assign(hidden.bots[0], { x: box.x - box.halfX - 2, y: box.y })
    hidden.bots[0].ai.facing = 0
    Object.assign(hidden.player, { x: box.x + box.halfX + 2, y: box.y })
    const result = stepGame(hidden, 0.1)
    expect(result.bots[0].ai.mode).toBe('patrol')
    expect(result.player.health).toBe(100)
    expect(result.bots[0].shots).toBe(0)
  })

  it('blocks player shots and melee through footprints', () => {
    const box = SOLID_FOOTPRINTS[0]
    const game = isolated()
    Object.assign(game.player, { x: box.x - box.halfX - 0.1, y: box.y })
    Object.assign(game.bots[0], { x: box.x + box.halfX + 0.1, y: box.y, cooldown: 10 })
    const fired = stepGame(game, 0.1, { shoot: true, targetId: 0 })
    expect(fired.bots[0].health).toBe(100)
    expect(fired.player.shots).toBe(1)
    expect(fired.player.hits).toBe(0)
    const tree = SOLID_FOOTPRINTS[3]
    Object.assign(game.player, { x: tree.x - tree.halfX - 0.1, y: tree.y })
    Object.assign(game.bots[0], { x: tree.x + tree.halfX + 0.1, y: tree.y })
    expect(stepGame(game, 0.1, { melee: true, targetId: 0 }).bots[0].health).toBe(100)
  })

  it('reports chase, retreat, and dead states for their corresponding behavior', () => {
    const game = isolated()
    Object.assign(game.bots[0], { x: 150, y: 100, cooldown: 10 })
    game.bots[0].ai.facing = Math.PI
    expect(stepGame(game, 0.1).bots[0].ai.mode).toBe('chase')
    Object.assign(game.bots[0], { x: 110, y: 100 })
    game.bots[0].ai.personality = 2
    const retreat = stepGame(game, 0.1)
    expect(retreat.bots[0].ai.mode).toBe('retreat')
    expect(retreat.bots[0].x).toBeGreaterThan(110)
    game.bots[0].health = 0
    expect(stepGame(game, 0.1).bots[0].ai.mode).toBe('dead')
  })

  it('uses the real collision resolver to avoid entering a landmark', async () => {
    const collision = await vi.importActual('./collision.js')
    resolvePlayerMovement.mockImplementation(collision.resolvePlayerMovement)
    try {
      const box = SOLID_FOOTPRINTS[0]
      const game = isolated()
      Object.assign(game.bots[0], { x: box.x - box.halfX - 2, y: box.y })
      game.bots[0].ai.facing = 0
      game.player.x = 190; game.player.y = 190
      let state = game
      for (let i = 0; i < 30; i++) {
        state = stepGame(state, 0.1)
        const bot = state.bots[0]
        expect(SOLID_FOOTPRINTS.some(obstacle => Math.abs(bot.x - obstacle.x) < obstacle.halfX && Math.abs(bot.y - obstacle.y) < obstacle.halfY)).toBe(false)
      }
      expect(state.bots[0].y).not.toBe(box.y)
    } finally {
      resolvePlayerMovement.mockImplementation((x, y, nextX, nextY) => ({ x: nextX, y: nextY }))
    }
  })

  it('keeps bot state independent and awards bot combat eliminations once', () => {
    const game = isolated()
    Object.assign(game.bots[0], { x: 120, y: 100 })
    Object.assign(game.bots[1], { x: 125, y: 100, health: 2, cooldown: 10 })
    game.bots[0].ai.facing = 0
    game.bots[1].ai.facing = 0
    const snapshot = structuredClone(game)
    const result = stepGame(game, 0.1)
    expect(result.bots[1].health).toBe(0)
    expect(result.bots[0].kills).toBe(1)
    expect(result.bots[0].cooldown).toBe(RULES.botCooldown)
    expect(result.bots[1].shots).toBe(0)
    expect(result.bots[0].ai).not.toBe(result.bots[1].ai)
    expect(game).toEqual(snapshot)
    expect(stepGame(result, 0.1).bots[0].kills).toBe(1)
  })
})